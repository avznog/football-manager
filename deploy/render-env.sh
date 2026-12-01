#!/usr/bin/env bash
# Renders the VPS `.env` of one environment from GitHub's repository secrets and variables
# (decision 241, docs/DEPLOY.md « On the VPS »).
#
#   SECRETS_JSON='${{ toJSON(secrets) }}' VARS_JSON='${{ toJSON(vars) }}' \
#     deploy/render-env.sh DEV out/.env [deploy/env.keys]
#
# First line: APP_ENV, from the prefix (DEV → preview, PROD → production), never from a secret.
# Then, for every key K listed in env.keys (APP_ENV refused there), writes `K="value"` taken
# from `<PREFIX>_K` (a secret or a variable, never both). Keys set nowhere are left out. Nothing else from the JSON reaches the
# file, so a PROD_ value can never land in the dev `.env` and VPS_* / GITHUB_TOKEN never land at
# all. The JSON is read from the environment, not argv (argv is visible in `ps`), and nothing is
# ever printed but key names: the file is created with umask 077 (mode 600).
#
# Quoting: Docker Compose env_file rules (compose-go dotenv, checked against Compose v5). Every
# value is double-quoted, where `#` is no comment, and `\`, `"` and `$` are escaped as `\\`, `\"`
# and `\$` (no interpolation); everything else is literal. Single quotes are not used: Compose
# reads `\\'` inside them as the closing quote. Refused (exit 1, the key named, never the value):
# a newline, a carriage return or a NUL.
set -euo pipefail

if [ $# -lt 2 ] || [ $# -gt 3 ]; then
  echo "usage: $0 DEV|PROD <output file> [env.keys]" >&2
  exit 2
fi

prefix=$1
out=$2
keys=${3:-"$(dirname "$0")/env.keys"}

case "$prefix" in
  DEV) app_env=preview ;;
  PROD) app_env=production ;;
  *)
    echo "render-env: prefix must be DEV or PROD, got '$prefix'" >&2
    exit 2
    ;;
esac
[ -r "$keys" ] || { echo "render-env: cannot read $keys" >&2; exit 2; }
command -v jq >/dev/null || { echo "render-env: jq is required" >&2; exit 2; }

umask 077
tmp=$(mktemp "${out}.XXXXXX")
trap 'rm -f "$tmp"' EXIT

# One jq program: errors name the key, never the value.
printf 'APP_ENV="%s"\n' "$app_env" >"$tmp"
SECRETS_JSON=${SECRETS_JSON:-"{}"} VARS_JSON=${VARS_JSON:-"{}"} jq -nr \
  --arg prefix "$prefix" --rawfile keys "$keys" '
  (env.SECRETS_JSON | fromjson) as $secrets
  | (env.VARS_JSON | fromjson) as $vars
  | [ $keys | split("\n")[] | sub("#.*$"; "") | gsub("^\\s+|\\s+$"; "") | select(length > 0) ]
  | (map(select(test("^[A-Z][A-Z0-9_]*$") | not))) as $bad
  | if ($bad | length) > 0 then error("invalid key name in env.keys: \($bad | join(", "))") else . end
  | if index("APP_ENV") then error("APP_ENV comes from the prefix, not env.keys") else . end
  | unique[]
  | . as $key
  | ($prefix + "_" + $key) as $name
  | if ($secrets | has($name)) and ($vars | has($name)) then
      error("\($name) is both a secret and a variable: keep one")
    else . end
  | (if ($secrets | has($name)) then $secrets[$name] elif ($vars | has($name)) then $vars[$name] else null end) as $value
  | select($value != null)
  | ($value | tostring) as $v
  | if ($v | test("[\n\r\u0000]")) then error("\($name) contains a newline or a NUL: refused")
    else "\($key)=\"\($v | gsub("\\\\"; "\\\\") | gsub("\""; "\\\"") | gsub("\\$"; "\\$"))\""
    end
' >>"$tmp"

mv "$tmp" "$out"
trap - EXIT
chmod 600 "$out"
echo "render-env: wrote $(wc -l <"$out" | tr -d ' ') keys for $prefix to $out:" \
  "$(cut -d= -f1 "$out" | tr '\n' ' ')"
