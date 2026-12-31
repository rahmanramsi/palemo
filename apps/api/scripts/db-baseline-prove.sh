#!/usr/bin/env bash
set -euo pipefail

usage() {
  echo "usage: PG_CONTAINER=name OWNER_URL=postgres://palemo_owner:...@host:port/ db-baseline-prove.sh COMMIT_WITH_OLD_CHAIN" >&2
  exit 2
}
[[ $# -eq 1 && -n "${PG_CONTAINER:-}" && -n "${OWNER_URL:-}" ]] || usage
API="$(cd "$(dirname "$0")/.." && pwd)"
MIGRATE="$API/.bin/migrate"
[[ -x "$MIGRATE" ]] || { echo "db-baseline-prove: run 'make tools' first" >&2; exit 2; }
CHAIN="palemo_prove_chain_$$"
BASELINE="palemo_prove_baseline_$$"
WORK="$(mktemp -d)"
base="${OWNER_URL%%\?*}"
query=""
[[ "$OWNER_URL" == *\?* ]] && query="?${OWNER_URL#*\?}"
server="$(printf '%s' "$base" | sed -E 's#^(postgres(ql)?://[^/]+).*#\1#')"

psql_as_superuser() { docker exec "$PG_CONTAINER" psql -XqAtU postgres -v ON_ERROR_STOP=1 "$@"; }
without_password() { sed -E 's#://[^@]*@#://***@#g'; }
migrate_up() { "$MIGRATE" -path "$1" -database "$server/$2$query" up 2>&1 | without_password; }
version_of() { psql_as_superuser -d "$1" -c "SELECT version || CASE WHEN dirty THEN ' dirty' ELSE '' END FROM schema_migrations"; }
cleanup() {
  psql_as_superuser -c "DROP DATABASE IF EXISTS $CHAIN WITH (FORCE)" -c "DROP DATABASE IF EXISTS $BASELINE WITH (FORCE)"
  rm -rf "$WORK"
}
trap cleanup EXIT

git -C "$API" archive "$1" db/migrations | tar -x -C "$WORK"
baseline_file="$(ls "$API"/db/migrations/*_baseline.up.sql)"
number="$(basename "$baseline_file" | cut -d_ -f1)"
last_old="$(ls "$WORK"/db/migrations/*.up.sql | tail -1 | xargs basename | cut -d_ -f1)"
[[ "$number" == "$last_old" ]] || { echo "db-baseline-prove: baseline is $number but the old chain ends at $last_old" >&2; exit 1; }
mkdir "$WORK/baseline"
cp "$API"/db/migrations/"$number"_baseline.*.sql "$WORK/baseline/"

for database in "$CHAIN" "$BASELINE"; do
  psql_as_superuser -c "CREATE DATABASE $database OWNER palemo_owner" \
    -c "REVOKE ALL ON DATABASE $database FROM PUBLIC" -c "GRANT CONNECT, TEMPORARY ON DATABASE $database TO palemo_app"
done
migrate_up "$WORK/db/migrations" "$CHAIN" | tail -1
migrate_up "$WORK/baseline" "$BASELINE"
[[ "$(version_of "$CHAIN")" == "$((10#$number))" && "$(version_of "$BASELINE")" == "$((10#$number))" ]] \
  || { echo "db-baseline-prove: unexpected versions: $(version_of "$CHAIN"), $(version_of "$BASELINE")" >&2; exit 1; }

echo "database at $number from the old chain, migrated with the baseline:"
migrate_up "$WORK/baseline" "$CHAIN"
[[ "$(version_of "$CHAIN")" == "$((10#$number))" ]] || { echo "db-baseline-prove: the baseline changed an up-to-date database" >&2; exit 1; }
psql_as_superuser -d "$CHAIN" -c "SET client_min_messages = warning" -c "DROP FUNCTION IF EXISTS public.auth_dev_login_lookup(text)"
echo "schema from the old chain without the dev login function, against the baseline:"
"$API/scripts/db-schema-compare.sh" "$CHAIN" "$BASELINE"
