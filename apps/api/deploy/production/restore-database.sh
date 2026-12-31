#!/bin/sh
set -eu

DATABASE=palemo_v2

die() { echo "palemo-restore-database: $*" >&2; exit 1; }
query() { psql -XAtq -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$DATABASE" -c "$1"; }

[ "${1:-}" = "--replace-all-data" ] ||
	die "replaces every row in $DATABASE with the backup read from stdin; pass --replace-all-data to continue"

umask 077
work=$(mktemp -d /var/lib/postgresql/palemo-restore.XXXXXX)
trap 'rm -rf "$work"' EXIT INT TERM
cat >"$work/backup"
[ -s "$work/backup" ] || die "the backup on stdin is empty"

pg_restore --data-only --table=schema_migrations --file="$work/version.sql" "$work/backup" ||
	die "stdin is not an uncompressed pg_dump custom archive"
backup_version=$(awk '/^COPY /{getline; print $1; exit}' "$work/version.sql")
schema_version=$(query "SELECT version FROM public.schema_migrations WHERE NOT dirty")
[ -n "$backup_version" ] || die "the backup has no migration version"
[ "$backup_version" = "$schema_version" ] ||
	die "the backup is at migration $backup_version but the database is at ${schema_version:-none}; deploy the version that made the backup first"

[ "$(query "SELECT count(*) FROM pg_stat_activity WHERE usename = 'palemo_app'")" = 0 ] ||
	die "Palemo is still connected; stop the palemo container first"

pg_restore --data-only --no-owner --no-privileges --file="$work/data.sql" "$work/backup"
cat >"$work/clear.sql" <<'SQL'
SET session_replication_role = replica;
SELECT format('TRUNCATE %s', string_agg(oid::regclass::text, ', '))
FROM pg_catalog.pg_class
WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'p')
\gexec
SQL
echo "TRUNCATE public.sessions, public.oidc_login_states, public.oidc_pending_onboardings;" >"$work/sign-out.sql"

psql -Xq -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$DATABASE" --single-transaction \
	-f "$work/clear.sql" -f "$work/data.sql" -f "$work/sign-out.sql" >/dev/null
query "ANALYZE"
echo "palemo-restore-database: restored migration $backup_version; everyone must sign in again"
