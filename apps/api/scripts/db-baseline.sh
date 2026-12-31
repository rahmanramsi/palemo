#!/usr/bin/env bash
set -euo pipefail

[[ $# -eq 2 ]] || { echo "usage: PG_CONTAINER=name db-baseline.sh MIGRATED_DATABASE OUTPUT_FILE" >&2; exit 2; }
CONTAINER="${PG_CONTAINER:-palemo_v2_postgres}"
HERE="$(cd "$(dirname "$0")" && pwd)"
SOURCE="palemo_baseline_source_$$"
psql_as_superuser() { docker exec "$CONTAINER" psql -XqU postgres -v ON_ERROR_STOP=1 "$@"; }

psql_as_superuser -c "CREATE DATABASE $SOURCE TEMPLATE $1 OWNER palemo_owner"
trap 'psql_as_superuser -c "DROP DATABASE IF EXISTS $SOURCE WITH (FORCE)"' EXIT
psql_as_superuser -d "$SOURCE" -c "SET client_min_messages = warning" -c "DROP FUNCTION IF EXISTS public.auth_dev_login_lookup(text)"

ONLY_FOR_DUMP_SESSION='^(--|\\(un)?restrict |SET [a-z_]+ = |SELECT pg_catalog\.set_config\()'
SCHEMA_OWNER_FROM_DATABASE_SETUP='^(REVOKE .* ON SCHEMA public |GRANT (ALL|USAGE) ON SCHEMA public TO (PUBLIC|postgres|palemo_owner|pg_database_owner))'
{
  printf "SET LOCAL lock_timeout = '5s';\nSET LOCAL check_function_bodies = false;\n\n"
  docker exec "$CONTAINER" pg_dump -U postgres --schema-only --no-owner --exclude-table=schema_migrations "$SOURCE" \
    | grep -vE "$ONLY_FOR_DUMP_SESSION|$SCHEMA_OWNER_FROM_DATABASE_SETUP" \
    | perl "$HERE/db-baseline-expressions.pl" \
    | cat -s | sed '1{/^$/d;}'
} >"$2.tmp"
mv "$2.tmp" "$2"
echo "db-baseline: wrote $(wc -l <"$2" | tr -d ' ') lines to $2"
