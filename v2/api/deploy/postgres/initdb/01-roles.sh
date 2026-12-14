#!/bin/sh
# Creates the two Palemo v2 roles (runs once, on first container start).
#   palemo_owner — owns the database/schema; runs migrations; CREATEDB for test template DBs.
#   palemo_app   — runtime role: not owner, NOSUPERUSER, NOBYPASSRLS, so RLS always applies.
set -eu
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v owner_pw="$PALEMO_OWNER_PASSWORD" -v app_pw="$PALEMO_APP_PASSWORD" <<'SQL'
CREATE ROLE palemo_owner LOGIN NOSUPERUSER NOBYPASSRLS CREATEDB NOCREATEROLE PASSWORD :'owner_pw';
CREATE ROLE palemo_app   LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE PASSWORD :'app_pw';
-- Server-side safety limits for the runtime role (PLAN §2c). Role-level (not per database) so they
-- also apply to cloned test databases. The app pool sets the same values as a second layer.
-- ALTER ROLE needs superuser/CREATEROLE, which is why this lives here and not in a migration.
ALTER ROLE palemo_app SET statement_timeout = '5s';
ALTER ROLE palemo_app SET lock_timeout = '2s';
ALTER ROLE palemo_app SET transaction_timeout = '15s';
ALTER ROLE palemo_app SET idle_in_transaction_session_timeout = '30s';
ALTER DATABASE palemo_v2 OWNER TO palemo_owner;
REVOKE ALL ON DATABASE palemo_v2 FROM PUBLIC;
GRANT CONNECT, TEMPORARY ON DATABASE palemo_v2 TO palemo_app;
\connect palemo_v2
ALTER SCHEMA public OWNER TO palemo_owner;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO palemo_app;
SQL
