#!/usr/bin/env bash
# Compares the schemas of two Postgres databases and exits 1 on any difference.
#
# Usage: scripts/compare-schemas.sh <database-url-a> <database-url-b>
#   e.g. scripts/compare-schemas.sh \
#          postgres://postgres:test@127.0.0.1:5432/football_a \
#          postgres://postgres:test@127.0.0.1:5432/football_b
#
# Copied from lawyer-crm, where it proved a squashed migration baseline; here the backup restore
# test (decision 238) uses it. pg_dump and psql run INSIDE the Postgres container
# (PG_CONTAINER, required) so the client version matches the server. A URL whose host is
# localhost / 127.0.0.1 is rewritten to the container's own port (PG_CONTAINER_PORT, default 5432),
# so the same URLs work from the host and from inside the container.
#
# Compared, each normalised for ordering only:
#   1. pg_dump --schema-only --no-owner --no-privileges (tables with column order, constraints
#      including ON DELETE SET NULL (col), indexes, functions with their bodies, triggers, RLS
#      ENABLE/FORCE, policies, types, extensions, sequences);
#   2. privileges: the GRANT/REVOKE lines of a pg_dump with privileges, table grants from
#      information_schema.role_table_grants, pg_default_acl, function ACLs and attributes
#      (SECURITY DEFINER, volatility, pinned search_path);
#   3. pg_policies;
#   4. pg_trigger (non-internal, with their definition and enabled state);
#   5. enum values in sort order.
# The contents of drizzle.__drizzle_migrations are never compared (schema-only).
#
# COMPARE_PRIVILEGES=0 skips every privilege comparison (2., table_grants, default_acl, schema_acl
# and the function ACLs). The backup restore test (decision 238) needs it: a dump restored with
# --no-owner --no-privileges has no grants by construction, and production's grants include
# Neon's own roles, which a throwaway server does not have.
set -euo pipefail

if [[ $# -ne 2 ]]; then
  echo "usage: $0 <database-url-a> <database-url-b>" >&2
  exit 2
fi

CONTAINER="${PG_CONTAINER:?PG_CONTAINER is not set}"
INNER_PORT="${PG_CONTAINER_PORT:-5432}"
PRIVILEGES="${COMPARE_PRIVILEGES:-1}"

in_container() { # url -> url as seen from inside the container
  sed -E "s#@(localhost|127\.0\.0\.1)(:[0-9]+)?/#@localhost:${INNER_PORT}/#" <<<"$1"
}

A="$(in_container "$1")"
B="$(in_container "$2")"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

# pg_dump 17.6+ writes \restrict / \unrestrict lines with a random key; drop them, and comments.
dump_ddl() {
  docker exec "$CONTAINER" pg_dump --schema-only --no-owner --no-privileges "$1" |
    grep -v -E '^\\(un)?restrict ' | grep -v -E '^--' | grep -v -E '^SET ' | grep -v -E '^SELECT pg_catalog.set_config' |
    cat -s
}

dump_privileges() {
  docker exec "$CONTAINER" pg_dump --schema-only --no-owner "$1" |
    grep -E '^(GRANT|REVOKE|ALTER DEFAULT PRIVILEGES)' | sort
}

query() { # url sql
  docker exec "$CONTAINER" psql "$1" -X -q -A -t -v ON_ERROR_STOP=1 -c "$2"
}

QUERIES=(
  "table_grants|select grantee, table_schema, table_name, privilege_type, is_grantable
     from information_schema.role_table_grants
     where table_schema not in ('pg_catalog', 'information_schema')
     order by 1, 2, 3, 4"
  "default_acl|select pg_get_userbyid(defaclrole), coalesce(defaclnamespace::regnamespace::text, '-'),
     defaclobjtype, (select string_agg(a::text, ',' order by a::text) from unnest(defaclacl) a)
     from pg_default_acl order by 1, 2, 3"
  "functions|select p.oid::regprocedure::text, p.prosecdef, p.provolatile, p.proleakproof,
     coalesce(array_to_string(p.proconfig, ','), ''),
     coalesce((select string_agg(a::text, ',' order by a::text) from unnest(p.proacl) a), '<default>')
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname not in ('pg_catalog', 'information_schema')
       and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
     order by 1"
  "schema_acl|select nspname, coalesce((select string_agg(a::text, ',' order by a::text)
     from unnest(nspacl) a), '<default>')
     from pg_namespace where nspname not like 'pg_%' and nspname <> 'information_schema' order by 1"
  "policies|select schemaname, tablename, policyname, permissive, roles::text, cmd, qual, with_check
     from pg_policies order by 1, 2, 3"
  "rls|select c.oid::regclass::text, c.relrowsecurity, c.relforcerowsecurity
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where c.relkind in ('r', 'p') and n.nspname not in ('pg_catalog', 'information_schema')
     order by 1"
  "triggers|select t.tgrelid::regclass::text, t.tgname, t.tgenabled, pg_get_triggerdef(t.oid)
     from pg_trigger t where not t.tgisinternal order by 1, 2"
  "enums|select t.typname, string_agg(e.enumlabel, ',' order by e.enumsortorder)
     from pg_type t join pg_enum e on e.enumtypid = t.oid group by t.typname order by 1"
  "extensions|select extname, extversion from pg_extension order by 1"
)

if [[ "$PRIVILEGES" == "0" ]]; then
  kept=()
  for entry in "${QUERIES[@]}"; do
    case "${entry%%|*}" in
      table_grants | default_acl | schema_acl) ;;
      functions) kept+=("functions|select p.oid::regprocedure::text, p.prosecdef, p.provolatile,
         p.proleakproof, coalesce(array_to_string(p.proconfig, ','), '')
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname not in ('pg_catalog', 'information_schema')
           and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
         order by 1") ;;
      *) kept+=("$entry") ;;
    esac
  done
  QUERIES=("${kept[@]}")
fi

status=0
compare() { # name file-a file-b
  if ! diff -u --label "a/$1" --label "b/$1" "$2" "$3" >"$WORK/$1.diff"; then
    echo "DIFF in $1:"
    cat "$WORK/$1.diff"
    status=1
  else
    echo "same: $1 ($(wc -l <"$2") lines)"
  fi
}

dump_ddl "$A" >"$WORK/a.ddl"
dump_ddl "$B" >"$WORK/b.ddl"
compare ddl "$WORK/a.ddl" "$WORK/b.ddl"

if [[ "$PRIVILEGES" == "0" ]]; then
  echo "skipped: privileges (COMPARE_PRIVILEGES=0)"
else
  dump_privileges "$A" >"$WORK/a.priv"
  dump_privileges "$B" >"$WORK/b.priv"
  compare privileges "$WORK/a.priv" "$WORK/b.priv"
fi

for entry in "${QUERIES[@]}"; do
  name="${entry%%|*}"
  sql="${entry#*|}"
  query "$A" "$sql" >"$WORK/a.$name"
  query "$B" "$sql" >"$WORK/b.$name"
  compare "$name" "$WORK/a.$name" "$WORK/b.$name"
done

if [[ $status -eq 0 ]]; then
  echo "schemas are identical"
else
  echo "schemas differ" >&2
fi
exit $status
