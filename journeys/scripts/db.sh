#!/usr/bin/env bash
JOURNEYS_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
JOURNEYS_PG_CONTAINER="${JOURNEYS_PG_CONTAINER:-palemo_v2_postgres}"
JOURNEYS_ENV_FILE="${JOURNEYS_ENV_FILE:-$JOURNEYS_ROOT/apps/api/.env}"
JOURNEYS_DB_PATTERN='^palemo_journeys(_[a-z0-9]+)?$'

require_journey_db() {
  [[ "$1" =~ $JOURNEYS_DB_PATTERN ]] || { echo "refusing: $1 is not palemo_journeys or palemo_journeys_SUFFIX" >&2; exit 1; }
}

psql_pg() { docker exec -e PGOPTIONS=--client-min-messages=warning "$JOURNEYS_PG_CONTAINER" psql -XU postgres -v ON_ERROR_STOP=1 -q "$@"; }

db_exists() { [[ "$(psql_pg -Atc "SELECT 1 FROM pg_database WHERE datname='$1'")" == 1 ]]; }

disconnect_db() {
  require_journey_db "$1"
  psql_pg -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='$1' AND pid<>pg_backend_pid()" >/dev/null
}

drop_db() {
  disconnect_db "$1"
  psql_pg -c "DROP DATABASE IF EXISTS $1"
}

url_with_db() {
  local out
  out="$(printf '%s' "$1" | sed -E 's#^(postgres(ql)?://[^/?]+)/[A-Za-z0-9_-]+([?].*)?$#\1/'"$2"'\3#')"
  case "$out" in postgres*://*/"$2"|postgres*://*/"$2"\?*) printf '%s' "$out" ;; *) echo "refusing: database URL not switched to $2" >&2; return 1 ;; esac
}

use_journey_db() {
  require_journey_db "$1"
  set -a; source "$JOURNEYS_ENV_FILE"; set +a
  DATABASE_URL="$(url_with_db "$DATABASE_URL" "$1")"
  MIGRATE_DATABASE_URL="$(url_with_db "$MIGRATE_DATABASE_URL" "$1")"
  export DATABASE_URL MIGRATE_DATABASE_URL
}

hide_credentials() { sed -E 's#://[^@]*@#://***@#g'; }
