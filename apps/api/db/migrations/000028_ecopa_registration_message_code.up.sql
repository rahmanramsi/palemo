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
