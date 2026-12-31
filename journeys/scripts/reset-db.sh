#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
source "$HERE/db.sh"
DB="${JOURNEYS_DB:-palemo_journeys}"
require_journey_db "$DB"
use_journey_db "$DB"
drop_db "$DB"
cd "$JOURNEYS_ROOT/apps/api"
PG_CONTAINER="$JOURNEYS_PG_CONTAINER" ./scripts/db-create.sh "$DB"
PGOPTIONS='-c lock_timeout=30s -c statement_timeout=15min' ./.bin/migrate -path db/migrations -database "$MIGRATE_DATABASE_URL" up 2>&1 | hide_credentials
go run ./internal/auth/devseed 2>&1 | hide_credentials
go run ./internal/auth/journeyseed 2>&1 | hide_credentials
if [[ -n "${PALEMO_SECRET_KEYS:-}" ]]; then
  printf 'journeys-only-client-secret' | go run ./cmd/api ecopa dev-configure --ecopa-url http://localhost:8180/realms/palemo-dev --client-id journeys-only 2>&1 | hide_credentials
else
  echo "PALEMO_SECRET_KEYS is empty: the Ecopa integration stays unconfigured and J-A8 cannot run"
fi
psql_pg -d "$DB" -c "ANALYZE"
[[ -n "${JOURNEYS_SKIP_OBJECTS:-}" ]] || bun "$HERE/clear-objects.ts"
echo "reset $DB ok ($(psql_pg -d "$DB" -Atc 'select count(*) from users') users)"
