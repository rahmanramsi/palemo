#!/usr/bin/env bash
set -euo pipefail
C=palemo_v2_postgres
DB="${JOURNEYS_DB:-palemo_v2_journeys}"
[[ "$DB" =~ ^palemo_v2_journeys(_[a-z0-9]+)?$ ]] || { echo "refusing: JOURNEYS_DB must be palemo_v2_journeys or palemo_v2_journeys_SUFFIX" >&2; exit 1; }
if [[ "${1:-}" == "--fresh" ]] || ! docker exec $C test -f /tmp/palemo_v2.dump; then
  docker exec $C pg_dump -U postgres -Fc palemo_v2 -f /tmp/palemo_v2.dump
fi
docker exec $C psql -U postgres -v ON_ERROR_STOP=1 -q \
  -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='$DB' AND pid<>pg_backend_pid()" >/dev/null
docker exec $C psql -U postgres -v ON_ERROR_STOP=1 -q -c "DROP DATABASE IF EXISTS $DB" -c "CREATE DATABASE $DB OWNER palemo_owner"
docker exec $C psql -U postgres -v ON_ERROR_STOP=1 -q -c "REVOKE ALL ON DATABASE $DB FROM PUBLIC" -c "GRANT CONNECT, TEMPORARY ON DATABASE $DB TO palemo_app"
docker exec $C pg_restore -U postgres -d $DB --no-owner --role=palemo_owner --exit-on-error /tmp/palemo_v2.dump
docker exec $C psql -U postgres -d $DB -v ON_ERROR_STOP=1 -q -c "SET session_replication_role = replica" \
  -c "UPDATE kpis k SET created_at = make_timestamptz(o.year, 1, 1, 0, 0, 0, t.timezone) FROM objectives o, tenants t WHERE o.id = k.objective_id AND t.id = k.tenant_id AND k.created_at > make_timestamptz(o.year, 1, 1, 0, 0, 0, t.timezone) AND make_timestamptz(o.year, 1, 1, 0, 0, 0, t.timezone) < now()"
( set -a; source "$(dirname "$0")/../../apps/api/.env"; set +a
  url="$(printf '%s' "$MIGRATE_DATABASE_URL" | sed -E 's#^(postgres(ql)?://[^/]+/)palemo_v2([?].*)?$#\1'"$DB"'\3#')"
  case "$url" in */"$DB"|*/"$DB"\?*) ;; *) echo "refusing: migrate URL not swapped" >&2; exit 1;; esac
  cd "$(dirname "$0")/../../apps/api"
  ./.bin/migrate -path db/migrations -database "$url" up 2>&1 | sed -E 's#://[^@]*@#://***@#g'
  MIGRATE_DATABASE_URL="$url" go run ./internal/auth/devseed 2>&1 | sed -E 's#://[^@]*@#://***@#g' )
docker exec $C psql -U postgres -d $DB -v ON_ERROR_STOP=1 -q \
  -c "UPDATE users SET active_division_id = '0193f0d2-7a3c-7000-8000-00000000d101' WHERE tenant_id = '0193f0d2-7a3c-7000-8000-00000000d000' AND email IN ('staff@palemo.test','supervisor@palemo.test','manager@palemo.test','admin@palemo.test')"
docker exec $C psql -U postgres -d $DB -v ON_ERROR_STOP=1 -q -c "ANALYZE"
[[ -n "${JOURNEYS_SKIP_OBJECTS:-}" ]] || ( set -a; source "$(dirname "$0")/../../apps/api/.env"; set +a; JOURNEYS_DB="$DB" bun "$(dirname "$0")/seed-objects.ts" )
echo "reset $DB ok ($(docker exec $C psql -U postgres -d $DB -Atc 'select count(*) from users') users)"
