#!/usr/bin/env bash
set -euo pipefail

[[ "${1:-}" =~ ^[a-z0-9_]{1,50}$ ]] || { echo "usage: PG_CONTAINER=name db-schema-compare-red.sh MIGRATED_DATABASE" >&2; exit 2; }
BASE="$1"
export PG_CONTAINER="${PG_CONTAINER:-palemo_v2_postgres}"
HERE="$(cd "$(dirname "$0")" && pwd)"
WORK="$(mktemp -d)"
RUN="schema_red_$$"
PARALLEL="${PARALLEL:-4}"
psql_as_superuser() { docker exec -i "$PG_CONTAINER" psql -XqAtU postgres -v ON_ERROR_STOP=1 "$@"; }
trap 'rm -rf "$WORK"' EXIT

defect() {
  local number="$1" expected="$2" name="$3" sql="$4" database="${RUN}_$1" status=0
  psql_as_superuser -c "CREATE DATABASE $database TEMPLATE $BASE" >/dev/null
  if ! psql_as_superuser -d "$database" -c "$sql" >/dev/null 2>"$WORK/$number.err"; then status=setup-failed; else
    "$HERE/db-schema-compare.sh" "$BASE" "$database" >/dev/null 2>&1 || status=$?
  fi
  psql_as_superuser -c "DROP DATABASE $database WITH (FORCE)" >/dev/null
  if [[ "$status" == "$expected" ]]; then echo "ok   $name (exit $status)"; else echo "FAIL $name: exit $status, expected $expected $(tr '\n' ' ' <"$WORK/$number.err")"; fi
}

number=0
while IFS='|' read -r expected name sql; do
  [[ -n "$expected" ]] || continue
  while (( $(jobs -rp | wc -l) >= PARALLEL )); do sleep 0.1; done
  number=$((number + 1))
  defect "$number" "$expected" "$name" "$sql" >"$WORK/$number.out" 2>&1 </dev/null &
done <<'DEFECTS'
0|control without a change|SELECT 1
1|column default|ALTER TABLE users ALTER COLUMN locale SET DEFAULT 'id'
1|column grant|GRANT UPDATE (id) ON tenants TO palemo_app
1|comment|COMMENT ON TABLE tasks IS 'changed'
1|constraint not validated|ALTER TABLE tasks DROP CONSTRAINT tasks_version_check, ADD CONSTRAINT tasks_version_check CHECK (version >= 1) NOT VALID
1|default privileges|ALTER DEFAULT PRIVILEGES FOR ROLE palemo_owner GRANT SELECT ON TABLES TO palemo_app
1|definer function made invoker|ALTER FUNCTION task_search_ids(text, integer) SECURITY INVOKER
1|extension|CREATE EXTENSION pg_trgm
1|extra table grant|GRANT DELETE ON audit_events TO palemo_app
1|dropped index|DROP INDEX tasks_due_idx
1|row security not forced|ALTER TABLE tasks NO FORCE ROW LEVEL SECURITY
1|owner|ALTER TABLE tasks OWNER TO postgres
1|policy open to every tenant|ALTER POLICY tenant_isolation ON tasks USING (true)
1|public execute|GRANT EXECUTE ON FUNCTION task_search_ids(text, integer) TO PUBLIC
1|reference row|INSERT INTO ecopa_integration_state DEFAULT VALUES
1|column option|ALTER TABLE tasks ALTER COLUMN title SET (n_distinct = 5)
1|function search_path|ALTER FUNCTION task_search_ids(text, integer) SET search_path = public
1|sequence|ALTER SEQUENCE river_job_id_seq INCREMENT BY 2
1|disabled trigger|ALTER TABLE audit_events DISABLE TRIGGER audit_events_append_only
DEFECTS
wait
for ((i = 1; i <= number; i++)); do cat "$WORK/$i.out"; done
if [[ -n "$(grep -L '^ok' "$WORK"/*.out)" ]]; then echo "db-schema-compare-red: a difference went unnoticed" >&2; exit 1; fi
echo "db-schema-compare-red: $((number - 1)) defects caught, control clean"
