#!/usr/bin/env bash
# Copies the VPS's dev database into a local one, read-only on the VPS, so a branch can be shown to
# the owner on real data before it is merged (backlog 7: « avant de pousser sur la dev, lance une
# version locale avec les datas de la DB de dev, et demande-moi de valider »).
#
#   scripts/pull-dev-db.sh [local database name, default football_devcopy]
#
# Then:
#   DATABASE_URL=postgres://football:…@localhost:5432/football_devcopy npm run db:migrate
#   DATABASE_URL=… npx next dev -p 3720
#
# How: SSH to the VPS as `deploy` with this repository's CI key (from the owner's
# ~/.claude/personal.env), run `pg_dump` inside `pg-shared` as `football_dev_owner` in a read-only
# session, stream it here, and restore it with `--no-owner --no-privileges` into a freshly created
# local database (with `pg_restore` 18.7 in a container: the local client is older than the dump).
# Dev only: the production database is never read by this script. No dump is
# written to disk; nothing is printed but sizes and counts. Login sessions are left out.
set -euo pipefail
umask 077

target=${1:-football_devcopy}
[[ "$target" =~ ^[a-z_][a-z0-9_]*$ ]] || { echo "pull-dev-db: invalid database name '$target'" >&2; exit 2; }
[[ "$target" != "football_prod" ]] || { echo "pull-dev-db: refusing to overwrite a database named football_prod" >&2; exit 2; }

local_url=$(grep '^DATABASE_URL=' .env.local | cut -d= -f2-)
admin_url=${local_url%/*}/postgres
target_url=${local_url%/*}/$target

work=$(mktemp -d)
trap 'shred -u "$work/key" 2>/dev/null || true; rm -rf "$work"' EXIT
python3 -I - "$work" <<'PY'
import base64, sys, urllib.parse, pathlib
work = pathlib.Path(sys.argv[1]); env = {}
for line in (pathlib.Path.home() / ".claude" / "personal.env").read_text().splitlines():
    if "=" in line and not line.lstrip().startswith("#"):
        key, value = line.split("=", 1); value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'": value = value[1:-1]
        env[key.strip()] = value
(work / "key").write_text(base64.b64decode(env["FOOTBALL_MANAGER_VPS_CI_SSH_KEY_B64"]).decode())
(work / "known_hosts").write_text(base64.b64decode(env["VPS_KNOWN_HOSTS_B64"]).decode() + "\n")
(work / "host").write_text(env["VPS_HOST"])
password = urllib.parse.quote(env["VPS_INFRA_FOOTBALL_DEV_OWNER_PASSWORD"], safe="")
(work / "url").write_text(f"postgres://football_dev_owner:{password}@localhost:5432/football_dev")
PY
chmod 600 "$work/key"

echo "pull-dev-db: (re)creating the local database $target"
psql -q "$admin_url" -c "drop database if exists $target with (force)" -c "create database $target"

echo "pull-dev-db: dumping football_dev on the VPS (read-only) and restoring it here"
ssh -i "$work/key" -o IdentitiesOnly=yes -o UserKnownHostsFile="$work/known_hosts" \
  -o StrictHostKeyChecking=yes -o BatchMode=yes -o ConnectTimeout=15 "deploy@$(cat "$work/host")" \
  "docker exec -i -e PGOPTIONS='-c default_transaction_read_only=on' pg-shared pg_dump --format=custom --no-owner --no-privileges --exclude-table-data=public.sessions '$(cat "$work/url")'" \
  | docker run --rm -i --network host postgres:18.7 pg_restore --no-owner --no-privileges --dbname="$target_url" 2>&1 \
  | grep -v "already exists" || true

psql -At "$target_url" -c "select 'teams ' || count(*) from teams" -c "select 'matches ' || count(*) from matches" \
  -c "select 'migrations ' || count(*) from drizzle.__drizzle_migrations"
echo "pull-dev-db: done. Point DATABASE_URL at the local database « $target », run db:migrate, then start the app."
