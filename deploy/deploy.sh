#!/usr/bin/env bash
# Rolls out one football-manager environment on the VPS (decision 241, after lawyer-crm's ADR
# 0066). Run ON the VPS, from the app
# directory, by CI over SSH (ci.yml → dev, release.yml → prod); also by hand for a rollback:
#
#   cd /opt/apps/football-manager-dev  && ./deploy.sh dev  dev-<sha>
#   cd /opt/apps/football-manager-prod && ./deploy.sh prod v1.2.3
#
# Expects, next to it: compose.yml and .env (both copied by CI). Idempotent: rerunning with the
# same tag pulls nothing new, the migrations are already applied, and `up -d` keeps the container.
# Rollback = rerun with the previous tag (migrations are forward-only: the previous code must
# accept the current schema, which every migration here is written to allow).
#
#   1. docker compose pull                       (app + migrate images of that tag)
#   2. docker compose --profile migrate run --rm migrate   (db/migrate.ts as the owner role)
#   3. docker compose up -d app                  (replaces the container)
#   4. wait for the healthcheck (120 s), else print the last logs and exit 1
#   5. local clean-up: this app's three newest tags of the environment are kept, older ones and
#      dangling layers removed
#
# The GHCR login is done by the caller (CI pipes a token into `docker login` for this run only).
set -euo pipefail

if [ $# -ne 2 ]; then
  echo "usage: $0 prod|dev <image tag>" >&2
  exit 2
fi

env_name=$1
tag=$2
case "$env_name" in
  prod) port=3002 ;;
  dev) port=3003 ;;
  *)
    echo "deploy: environment must be prod or dev, got '$env_name'" >&2
    exit 2
    ;;
esac
if ! [[ "$tag" =~ ^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$ ]]; then
  echo "deploy: invalid image tag '$tag'" >&2
  exit 2
fi

cd "$(dirname "$0")"
[ -f compose.yml ] || { echo "deploy: compose.yml is missing in $PWD" >&2; exit 1; }
[ -f .env ] || { echo "deploy: .env is missing in $PWD" >&2; exit 1; }

# REGISTRY, HOST_PORT, INFRA_NETWORK and DEPLOY_SKIP_PULL=1 exist for a local smoke test with
# locally built images (docs/DEPLOY.md); CI sets none of them.
registry=${REGISTRY:-ghcr.io/avznog}
port=${HOST_PORT:-$port}
export APP_ENV_NAME=$env_name
export HOST_PORT=$port
export APP_IMAGE="$registry/football-manager:$tag"
export MIGRATE_IMAGE="$registry/football-manager-migrate:$tag"

# The owner role's URL goes to migrate.env only, renamed DATABASE_URL: the app container never
# sees the owner role's password. A .env without it (a rerun) keeps the last migrate.env.
umask 077
if grep -q '^MIGRATE_DATABASE_URL=' .env; then
  grep '^MIGRATE_DATABASE_URL=' .env | sed 's/^MIGRATE_DATABASE_URL=/DATABASE_URL=/' >migrate.env.tmp
  grep -v '^MIGRATE_DATABASE_URL=' .env >.env.tmp || true
  mv migrate.env.tmp migrate.env
  mv .env.tmp .env
fi
chmod 600 .env
[ -s migrate.env ] || {
  echo "deploy: MIGRATE_DATABASE_URL is not set (the owner role URL) — docs/DEPLOY.md" >&2
  exit 1
}

compose() { docker compose -f compose.yml "$@"; }

echo "deploy: $env_name → $tag"
if [ "${DEPLOY_SKIP_PULL:-}" != 1 ]; then
  compose --profile migrate pull --quiet app migrate
fi
compose --profile migrate run --rm migrate
compose up -d --remove-orphans app

container="football-manager-$env_name-app"
deadline=$((SECONDS + 120))
status=
while [ $SECONDS -lt $deadline ]; do
  status=$(docker inspect --format '{{.State.Health.Status}}' "$container" 2>/dev/null || echo missing)
  [ "$status" = healthy ] && break
  sleep 3
done

if [ "$status" != healthy ]; then
  echo "deploy: $container is '$status' after 120 s — last logs:" >&2
  compose logs --tail 100 app >&2 || true
  exit 1
fi

# Local disk: keep this environment's three newest tags (the current one and two to roll back
# to), remove older ones of this app only, then dangling layers. Images of other projects are
# never touched (no `prune -a`).
case "$env_name" in prod) pattern='^v[0-9]' ;; dev) pattern='^dev-' ;; esac
for repo in "$registry/football-manager" "$registry/football-manager-migrate"; do
  docker image ls "$repo" --format '{{.Tag}}' | grep -E "$pattern" | grep -vxF "$tag" |
    tail -n +3 | while read -r old; do
      docker image rm "$repo:$old" >/dev/null 2>&1 || true
    done || true # grep finds nothing on the first deploys
done
docker image prune -f >/dev/null
echo "deploy: $env_name is healthy on 127.0.0.1:$port with $tag"
