#!/usr/bin/env bash
# Nightly encrypted backup of the production database to Google Drive (decision 238).
# Mirrored from lawyer-crm's scripts/backup.sh (its ADR 0048), adapted to this schema.
#
#   pg_dump --format=custom  →  age (one or two recipients)  →  rclone  →  <remote>/daily/
#   + a copy in <remote>/monthly/ for the first successful run of each month
#   + retention: daily copies older than 30 days, monthly copies older than ~12 months.
#
# Run by .github/workflows/backup.yml. Runnable locally against a throwaway database for testing,
# with any rclone remote (a `local` one included); never point it at a real database from a laptop.
#
# The plaintext dump never touches disk: pg_dump's stdout is piped straight into age, and only the
# ciphertext is written. pg_dump's --verbose log (object names only, never row data) goes to a file
# so the number of tables dumped can be checked.
#
# The rows of `sessions` are left out (the table's schema is kept): a live session has no recovery
# value, and a leaked backup should not hand anyone a signed-in session. Restoring signs everyone
# out. Password hashes (`users.password_hash`) are kept: without them nobody could sign in after a
# restore. That, and the ratings, is why the dump is encrypted before it leaves the runner.
#
# The repository is public, so its Actions logs are: nothing here prints a row, a URL or a key.
#
# Environment:
#   BACKUP_DATABASE_URL         required. In CI the production `DATABASE_URL` secret (the pooled Neon
#                               string), or a dedicated `BACKUP_DATABASE_URL` secret if one is set.
#                               A `-pooler` host is rewritten to Neon's direct host, which is the
#                               same name without `-pooler`: pg_dump needs a real session, not a
#                               transaction-pooled one. The session is read-only. No RLS here.
#   AGE_RECIPIENT               required. The owner's age public key (age1…); private key offline.
#   AGE_RESTORE_TEST_RECIPIENT  optional. A second recipient whose private key is the CI secret
#                               AGE_RESTORE_TEST_KEY; set it only to enable the restore test.
#   BACKUP_REMOTE               required. rclone path of the backup folder, e.g. gdrive:football-manager-backups/prod
#                               (the `gdrive` remote is configured through RCLONE_CONFIG_GDRIVE_* env vars).
#   BACKUP_MIN_BYTES            optional, default 65000. Smaller ciphertext fails the run: an empty
#                               but migrated database dumps to 58.5 KB, the demo season to 78 KB.
#   BACKUP_MIN_TABLES           optional, default 18 (20 are dumped). Fewer fails the run.
#   BACKUP_NAME_PREFIX          optional, default fm-prod.
#   PG_IMAGE                    optional, default postgres:18 (Neon runs PostgreSQL 18). pg_dump runs
#                               in this image so its version matches the server.
#   BACKUP_NOW                  optional, for tests only: the run's instant (`date -d` syntax).
set -euo pipefail
umask 077

fail() {
  echo "::error::$*" >&2
  exit 1
}

: "${BACKUP_DATABASE_URL:?BACKUP_DATABASE_URL is not set — docs/DEPLOY.md, « Backups »}"
: "${AGE_RECIPIENT:?AGE_RECIPIENT is not set — docs/DEPLOY.md, « Backups »}"
: "${BACKUP_REMOTE:?BACKUP_REMOTE is not set}"
MIN_BYTES="${BACKUP_MIN_BYTES:-65000}"
MIN_TABLES="${BACKUP_MIN_TABLES:-18}"
PREFIX="${BACKUP_NAME_PREFIX:-fm-prod}"
PG_IMAGE="${PG_IMAGE:-postgres:18}"
NOW="${BACKUP_NOW:-now}"

# An empty RCLONE_* variable (an optional secret or variable left unset in GitHub) must mean
# "rclone's default", not "the empty string".
for v in $(compgen -e | grep '^RCLONE_' || true); do
  [[ -n "${!v}" ]] || unset "$v"
done

# Neon's pooled host is the direct one with `-pooler` appended to the endpoint name.
BACKUP_DATABASE_URL="${BACKUP_DATABASE_URL/-pooler./.}"
export BACKUP_DATABASE_URL

recipients=(-r "$AGE_RECIPIENT")
[[ "$AGE_RECIPIENT" == age1* ]] || fail "AGE_RECIPIENT is not an age public key (age1…)."
if [[ -n "${AGE_RESTORE_TEST_RECIPIENT:-}" ]]; then
  [[ "$AGE_RESTORE_TEST_RECIPIENT" == age1* ]] ||
    fail "AGE_RESTORE_TEST_RECIPIENT is not an age public key (age1…)."
  recipients+=(-r "$AGE_RESTORE_TEST_RECIPIENT")
fi

stamp="$(date -u -d "$NOW" +%Y-%m-%dT%H%MZ)"
month="$(date -u -d "$NOW" +%Y-%m)"
name="$PREFIX-$stamp.dump.age"
work="$(mktemp -d "${RUNNER_TEMP:-/tmp}/backup.XXXXXX")"
trap 'rm -rf "$work"' EXIT

echo "pg_dump: $(docker run --rm "$PG_IMAGE" pg_dump --version)"

# --network host: the same command reaches Neon from CI and a 127.0.0.1 test server locally.
# The URL is passed by name (-e VAR), so it never appears in a process list or in the log.
# PGOPTIONS makes the whole session read-only: the owner role can write, the dump never does.
if ! docker run --rm --network host -e BACKUP_DATABASE_URL \
  -e PGOPTIONS="-c default_transaction_read_only=on" "$PG_IMAGE" \
  sh -c 'exec pg_dump --format=custom --verbose --no-password \
    --exclude-table-data=public.sessions --dbname="$BACKUP_DATABASE_URL"' \
  2>"$work/pg_dump.log" |
  age "${recipients[@]}" -o "$work/$name"; then
  echo "pg_dump log (last 20 lines):" >&2
  tail -n 20 "$work/pg_dump.log" >&2
  fail "The dump or its encryption failed; nothing was uploaded."
fi

# Sanity checks on the ciphertext and on what pg_dump says it dumped.
header="$(head -c 21 "$work/$name")"
[[ "$header" == "age-encryption.org/v1" ]] || fail "The output is not an age file; nothing was uploaded."
bytes="$(stat -c %s "$work/$name")"
tables="$(grep -c 'dumping contents of table' "$work/pg_dump.log" || true)"
echo "encrypted dump: $name, $bytes bytes, $tables tables, $((${#recipients[@]} / 2)) age recipient(s)"
((bytes >= MIN_BYTES)) || fail "The encrypted dump is $bytes bytes, under BACKUP_MIN_BYTES=$MIN_BYTES; nothing was uploaded."
((tables >= MIN_TABLES)) || fail "pg_dump dumped $tables tables, under BACKUP_MIN_TABLES=$MIN_TABLES; nothing was uploaded."

# Upload. copyto checks the size and, where the backend has one (Drive: MD5), the hash.
rclone mkdir "$BACKUP_REMOTE/daily"
rclone mkdir "$BACKUP_REMOTE/monthly"
rclone copyto "$work/$name" "$BACKUP_REMOTE/daily/$name"
remote_bytes="$(rclone lsf --files-only --format s "$BACKUP_REMOTE/daily" --include "$name")"
[[ "$remote_bytes" == "$bytes" ]] ||
  fail "The uploaded copy is '$remote_bytes' bytes, not $bytes; retention was not applied."
echo "uploaded to daily/"

# One monthly copy per calendar month: the first successful run of the month, so a failed run on
# the 1st does not cost the month its copy. Server-side copy, no second upload.
if [[ -z "$(rclone lsf --files-only "$BACKUP_REMOTE/monthly" --include "$PREFIX-$month-*.dump.age")" ]]; then
  rclone copyto "$BACKUP_REMOTE/daily/$name" "$BACKUP_REMOTE/monthly/$name"
  echo "copied to monthly/ (first backup of $month)"
fi

# Retention, only once today's copy is verified. --min-age compares the modification time, which
# copyto sets to the upload time. 350 days keeps the last 12 monthly copies.
rclone delete --min-age 30d --include "$PREFIX-*.dump.age" "$BACKUP_REMOTE/daily"
rclone delete --min-age 350d --include "$PREFIX-*.dump.age" "$BACKUP_REMOTE/monthly"

daily_count="$(rclone lsf --files-only --include "$PREFIX-*.dump.age" "$BACKUP_REMOTE/daily" | wc -l)"
monthly_count="$(rclone lsf --files-only --include "$PREFIX-*.dump.age" "$BACKUP_REMOTE/monthly" | wc -l)"
echo "kept: $daily_count daily, $monthly_count monthly"

if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
  {
    echo "### Backup $name"
    echo
    echo "| | |"
    echo "| --- | --- |"
    echo "| Encrypted size | $bytes bytes |"
    echo "| Tables dumped | $tables |"
    echo "| Restore-test recipient | $([[ -n "${AGE_RESTORE_TEST_RECIPIENT:-}" ]] && echo yes || echo no) |"
    echo "| Copies kept | $daily_count daily, $monthly_count monthly |"
  } >>"$GITHUB_STEP_SUMMARY"
fi
