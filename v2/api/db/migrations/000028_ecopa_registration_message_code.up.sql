-- 000028 Ecopa registration message code (F-before-047).
--
-- ecopa_config_integration has the exact schema of the Ecopa standard (contract #01) and may
-- hold only the 15 standard keys, so the stable, localizable code of registration_message lives
-- in this Palemo-owned, instance-level, single-row table (no tenant_id, no tenant data; same
-- exception class as ecopa_config_integration in 000015). The app writes the code in the same
-- transaction as registration_message (config.Store.SetRegistrationMessage). NULL = no message,
-- or a message recorded before this migration that the backfill below could not classify.
--
-- Backfill (best effort, from the fixed texts the app wrote before this migration):
--   'Dikonfigurasi manual (dev-configure, hanya development).'        -> configured_manually_dev
--   'Permintaan registrasi disiapkan; menunggu respons Ecopa.'        -> registration_prepared
--   'Menunggu persetujuan admin Ecopa.'                               -> awaiting_approval
--   any other non-empty message while registration_status = rejected -> registration_rejected
--   any other non-empty message while registration_status is empty   -> registration_failed
SET LOCAL lock_timeout = '5s';

CREATE TABLE ecopa_integration_state (
    id                        boolean     NOT NULL DEFAULT true PRIMARY KEY CHECK (id),
    registration_message_code text
        CONSTRAINT ecopa_integration_state_message_code_check CHECK (registration_message_code IN (
            'registration_prepared', 'registration_failed', 'awaiting_approval',
            'registration_rejected', 'configured_manually_dev')),
    updated_at                timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON ecopa_integration_state TO palemo_app;

INSERT INTO ecopa_integration_state (id, registration_message_code)
SELECT true,
       CASE
           WHEN m.value = 'Dikonfigurasi manual (dev-configure, hanya development).' THEN 'configured_manually_dev'
           WHEN m.value = 'Permintaan registrasi disiapkan; menunggu respons Ecopa.' THEN 'registration_prepared'
           WHEN m.value = 'Menunggu persetujuan admin Ecopa.' THEN 'awaiting_approval'
           WHEN coalesce(s.value, '') = 'rejected' THEN 'registration_rejected'
           WHEN coalesce(s.value, '') = '' THEN 'registration_failed'
       END
FROM ecopa_config_integration m
LEFT JOIN ecopa_config_integration s ON s.name = 'registration_status'
WHERE m.name = 'registration_message'
  AND coalesce(m.value, '') <> '';
