-- Re-apply the runtime-role timeouts to an existing dev volume (initdb scripts run only on first start).
-- Run as superuser:  docker exec -i palemo_v2_postgres psql -U postgres -d palemo_v2 < deploy/postgres/admin/app-role-timeouts.sql
ALTER ROLE palemo_app SET statement_timeout = '5s';
ALTER ROLE palemo_app SET lock_timeout = '2s';
ALTER ROLE palemo_app SET transaction_timeout = '15s';
ALTER ROLE palemo_app SET idle_in_transaction_session_timeout = '30s';
