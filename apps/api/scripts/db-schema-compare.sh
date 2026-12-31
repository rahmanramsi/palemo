#!/usr/bin/env bash
set -euo pipefail

usage() { echo "usage: PG_CONTAINER=name db-schema-compare.sh DATABASE_A DATABASE_B" >&2; exit 2; }
[[ $# -eq 2 ]] || usage
CONTAINER="${PG_CONTAINER:-palemo_v2_postgres}"
SHOWN_LINES="${SHOWN_LINES:-40}"
HERE="$(cd "$(dirname "$0")" && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
trap 'echo "db-schema-compare: could not read the databases" >&2; exit 2' ERR

without_dump_headers() { { grep -vE '^(--|\\(un)?restrict )' || [[ $? -eq 1 ]]; } | cat -s; }

side=a
for database in "$1" "$2"; do
  docker exec "$CONTAINER" pg_dump -U postgres --schema-only --exclude-table=schema_migrations "$database" \
    | without_dump_headers >"$WORK/dump.$side"
  docker exec -i "$CONTAINER" psql -XqU postgres -v ON_ERROR_STOP=1 -d "$database" \
    <"$HERE/db-schema-fingerprint.sql" >"$WORK/catalog.$side"
  [[ -s "$WORK/dump.$side" && -s "$WORK/catalog.$side" ]] || { echo "db-schema-compare: $database gave no schema" >&2; exit 2; }
  side=b
done

different=0
for kind in dump catalog; do
  if diff -u --label "$1" --label "$2" "$WORK/$kind.a" "$WORK/$kind.b" >"$WORK/$kind.diff"; then
    echo "$kind: identical ($(wc -l <"$WORK/$kind.a" | tr -d ' ') lines)"
  else
    different=1
    echo "$kind: DIFFERENT ($(grep -cE '^[-+]([^-+]|$)' "$WORK/$kind.diff") lines)"
    sed -n "1,${SHOWN_LINES}p" "$WORK/$kind.diff"
  fi
done
exit $different
