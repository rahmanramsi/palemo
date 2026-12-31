#!/usr/bin/env bash
set -euo pipefail
CONTAINER="${PG_CONTAINER:-palemo_v2_postgres}"
[[ "${1:-}" =~ ^palemo_[a-z0-9_]{1,50}$ ]] || { echo "db-create: the name must match palemo_[a-z0-9_]" >&2; exit 2; }
psql_as_superuser() { docker exec -i "$CONTAINER" psql -XqAtU postgres -v ON_ERROR_STOP=1 "$@"; }
[[ -z "$(psql_as_superuser -c "SELECT 1 FROM pg_database WHERE datname = '$1'")" ]] || { echo "db-create: $1 already exists" >&2; exit 1; }
psql_as_superuser -c "CREATE DATABASE $1 TEMPLATE template0 OWNER palemo_owner" \
  -c "REVOKE ALL ON DATABASE $1 FROM PUBLIC" -c "GRANT CONNECT, TEMPORARY ON DATABASE $1 TO palemo_app"
psql_as_superuser -d "$1" -c "ALTER SCHEMA public OWNER TO palemo_owner" \
  -c "REVOKE CREATE ON SCHEMA public FROM PUBLIC" -c "GRANT USAGE ON SCHEMA public TO palemo_app"
echo "db-create: $1 is ready for make migrate-up"
