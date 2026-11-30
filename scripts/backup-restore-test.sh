#!/usr/bin/env bash
# Restore test of the latest nightly backup (decision 238). Run monthly by
# .github/workflows/backup-restore-test.yml; runnable locally against throwaway databases.
#
#   1. take the newest <remote>/daily/*.dump.age and fail if it is older than MAX_AGE_HOURS;
#   2. decrypt it with the CI restore-test key and pipe it into pg_restore (one transaction);
#   3. compare the migration journal and, if FRESH_DATABASE_URL is set, the whole schema
#      (scripts/compare-schemas.sh, privileges excluded) with a database freshly migrated at the
#      release production runs;
#   4. print the row count of every table: counts only, never a row.
#
# The key is handed to age through a file descriptor (never written to disk). The decrypted dump
# exists only in the pipe and in the throwaway server's data directory.
#
# Environment:
#   AGE_RESTORE_TEST_KEY        required. The CI restore-test private key (AGE-SECRET-KEY-1…).
#   AGE_RESTORE_TEST_RECIPIENT  required. Its public key: checked against the private key, so a
#                               rotated half is caught here rather than on the day of a disaster.
#   BACKUP_REMOTE               required. Same rclone path as scripts/backup.sh.
#   RESTORE_DATABASE_URL        required. An EMPTY database on a throwaway server, as a superuser.
#   FRESH_DATABASE_URL          optional. A database on the same server migrated at production's
#                               release; without it only the counts are checked.
#   PG_CONTAINER                required. The throwaway server's container (pg_restore, psql and
#                               compare-schemas.sh run inside it, so versions match the server).
#   PG_CONTAINER_PORT           optional, default 5432: the server's port inside the container.
#   MAX_AGE_HOURS               optional, default 36.
#   BACKUP_NAME_PREFIX          optional, default fm-prod.
#   BACKUP_FILE                 optional, for tests only: restore this file name instead of the newest.
set -euo pipefail
umask 077

fail() {
  echo "::error::$*" >&2
  exit 1
}

: "${AGE_RESTORE_TEST_KEY:?AGE_RESTORE_TEST_KEY is not set — docs/DEPLOY.md, « Backups »}"
: "${AGE_RESTORE_TEST_RECIPIENT:?AGE_RESTORE_TEST_RECIPIENT is not set}"
: "${BACKUP_REMOTE:?BACKUP_REMOTE is not set}"
: "${RESTORE_DATABASE_URL:?RESTORE_DATABASE_URL is not set}"
: "${PG_CONTAINER:?PG_CONTAINER is not set}"
INNER_PORT="${PG_CONTAINER_PORT:-5432}"
MAX_AGE_HOURS="${MAX_AGE_HOURS:-36}"
PREFIX="${BACKUP_NAME_PREFIX:-fm-prod}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# An empty RCLONE_* variable (an optional secret or variable left unset in GitHub) must mean
# "rclone's default", not "the empty string".
for v in $(compgen -e | grep '^RCLONE_' || true); do
  [[ -n "${!v}" ]] || unset "$v"
done

in_container() { # same rewrite as compare-schemas.sh
  sed -E "s#@(localhost|127\.0\.0\.1)(:[0-9]+)?/#@localhost:${INNER_PORT}/#" <<<"$1"
}
psql_in() { # url sql
  docker exec -i "$PG_CONTAINER" psql "$(in_container "$1")" -X -q -A -t -v ON_ERROR_STOP=1 -c "$2"
}

# 0. The two halves of the restore-test key pair must match.
derived="$(age-keygen -y <(printf '%s\n' "$AGE_RESTORE_TEST_KEY"))"
[[ "$derived" == "$AGE_RESTORE_TEST_RECIPIENT" ]] ||
  fail "AGE_RESTORE_TEST_KEY is not the private key of AGE_RESTORE_TEST_RECIPIENT."

# 1. The newest daily backup, and how old it is (the name carries its UTC time).
name="${BACKUP_FILE:-$(rclone lsf --files-only --include "$PREFIX-*.dump.age" "$BACKUP_REMOTE/daily" | sort | tail -n 1)}"
[[ -n "$name" ]] || fail "No backup found in $BACKUP_REMOTE/daily."
stamp="${name#"$PREFIX"-}"
stamp="${stamp%.dump.age}" # YYYY-MM-DDTHHMMZ
taken="$(date -u -d "${stamp:0:10} ${stamp:11:2}:${stamp:13:2} UTC" +%s)" ||
  fail "Cannot read the date in '$name'."
age_hours=$((($(date -u +%s) - taken) / 3600))
echo "latest backup: $name ($age_hours h old)"
if [[ -z "${BACKUP_FILE:-}" ]] && ((age_hours > MAX_AGE_HOURS)); then
  fail "The newest backup is $age_hours hours old (limit $MAX_AGE_HOURS): the nightly backup is not running."
fi

work="$(mktemp -d "${RUNNER_TEMP:-/tmp}/restore.XXXXXX")"
trap 'rm -rf "$work"' EXIT
rclone copyto "$BACKUP_REMOTE/daily/$name" "$work/$name" # ciphertext only
echo "downloaded: $(stat -c %s "$work/$name") bytes"

# 2. Decrypt into pg_restore. --single-transaction: any error rolls everything back and exits
# non-zero. --no-owner --no-privileges: production's owners and grants name Neon roles that do not
# exist here.
[[ "$(psql_in "$RESTORE_DATABASE_URL" "select count(*) from pg_class c join pg_namespace n
  on n.oid = c.relnamespace where n.nspname = 'public'")" == "0" ]] ||
  fail "RESTORE_DATABASE_URL is not empty."
age -d -i <(printf '%s\n' "$AGE_RESTORE_TEST_KEY") "$work/$name" |
  docker exec -i "$PG_CONTAINER" pg_restore --single-transaction --no-owner --no-privileges \
    --dbname="$(in_container "$RESTORE_DATABASE_URL")"
echo "restored into a throwaway database"

# 3. The migration journal, then the schema, against a fresh migrate of the same release.
journal_sql="select hash || ' ' || created_at from drizzle.__drizzle_migrations order by id"
restored_journal="$(psql_in "$RESTORE_DATABASE_URL" "$journal_sql")"
echo "restored migration journal: $(wc -l <<<"$restored_journal") entries"
status=0
if [[ -n "${FRESH_DATABASE_URL:-}" ]]; then
  fresh_journal="$(psql_in "$FRESH_DATABASE_URL" "$journal_sql")"
  if [[ "$restored_journal" != "$fresh_journal" ]]; then
    echo "::error::The restored migration journal differs from a fresh migrate of the release:"
    diff <(echo "$fresh_journal") <(echo "$restored_journal") || true
    status=1
  else
    echo "same: migration journal"
  fi
  PG_CONTAINER="$PG_CONTAINER" PG_CONTAINER_PORT="$INNER_PORT" COMPARE_PRIVILEGES=0 \
    "$HERE/compare-schemas.sh" "$FRESH_DATABASE_URL" "$RESTORE_DATABASE_URL" || status=1
else
  echo "FRESH_DATABASE_URL not set: schema not compared"
fi

# 4. Row counts, per table. Counts only: no row is ever printed (the repository is public).
counts="$(psql_in "$RESTORE_DATABASE_URL" "
  select format('%s.%s', table_schema, table_name),
         (xpath('/row/c/text()', query_to_xml(
           format('select count(*) as c from %I.%I', table_schema, table_name),
           false, true, '')))[1]::text
  from information_schema.tables
  where table_type = 'BASE TABLE' and table_schema not in ('pg_catalog', 'information_schema')
  order by 1")"
tables="$(wc -l <<<"$counts")"
total="$(awk -F'|' '{ s += $2 } END { print s + 0 }' <<<"$counts")"
echo "row counts ($tables tables, $total rows):"
column -t -s'|' <<<"$counts"
teams="$(awk -F'|' '$1 == "public.teams" { print $2 }' <<<"$counts")"
[[ "${teams:-0}" != "0" ]] || echo "::warning::The restored backup holds no team."

if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
  {
    echo "### Restore test of $name"
    echo
    echo "Backup age: $age_hours h. Tables: $tables. Rows: $total. Schema check: $([[ $status -eq 0 ]] && echo passed || echo FAILED)."
    echo
    echo "| Table | Rows |"
    echo "| --- | ---: |"
    awk -F'|' '{ printf "| %s | %s |\n", $1, $2 }' <<<"$counts"
  } >>"$GITHUB_STEP_SUMMARY"
fi

((status == 0)) || fail "The restored backup does not match the release's schema."
echo "restore test passed"
