#!/bin/sh
set -eu
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v database="$POSTGRES_DB" -v owner_pw="$PALEMO_OWNER_PASSWORD" -v app_pw="$PALEMO_APP_PASSWORD" <<'SQL'
CREATE ROLE palemo_owner LOGIN NOSUPERUSER NOBYPASSRLS CREATEDB NOCREATEROLE PASSWORD :'owner_pw';
CREATE ROLE palemo_app   LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE PASSWORD :'app_pw';
ALTER ROLE palemo_app SET statement_timeout = '5s';
ALTER ROLE palemo_app SET lock_timeout = '2s';
ALTER ROLE palemo_app SET transaction_timeout = '15s';
ALTER ROLE palemo_app SET idle_in_transaction_session_timeout = '30s';
ALTER DATABASE :"database" OWNER TO palemo_owner;
REVOKE ALL ON DATABASE :"database" FROM PUBLIC;
GRANT CONNECT, TEMPORARY ON DATABASE :"database" TO palemo_app;
ALTER SCHEMA public OWNER TO palemo_owner;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO palemo_app;
SQL
