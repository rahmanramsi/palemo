-- ecopa_config_integration (instance-level, no tenant, no RLS; ECOPA.md §10.1). Owner: ecopa-core.
-- Global*: reviewed instance queries. Values of secret keys are secretbox ciphertexts; the
-- allowlist of the 15 standard keys is enforced in internal/ecopa/config.

-- At most the 15 standard keys exist; the LIMIT is a safety bound.
-- name: GlobalListEcopaConfig :many
SELECT name, value
FROM ecopa_config_integration
ORDER BY name
LIMIT 64;

-- name: GlobalUpsertEcopaConfig :exec
INSERT INTO ecopa_config_integration (name, value)
VALUES (@name, sqlc.narg(value)::text)
ON CONFLICT (name) DO UPDATE SET value = EXCLUDED.value;

-- No DELETE query: palemo_app has only SELECT/INSERT/UPDATE on this table
-- (000015); a secret is cleared by writing NULL (Store.ClearSecret).

-- ecopa_integration_state (000028): Palemo-owned single-row instance table next to the
-- standard key table. registration_message_code is written in the same transaction as
-- registration_message (config.Store.SetRegistrationMessage).

-- name: GlobalGetEcopaRegistrationMessageCode :one
SELECT registration_message_code
FROM ecopa_integration_state
WHERE id;

-- name: GlobalSetEcopaRegistrationMessageCode :exec
INSERT INTO ecopa_integration_state (id, registration_message_code, updated_at)
VALUES (true, sqlc.narg(code)::text, now())
ON CONFLICT (id) DO UPDATE SET registration_message_code = EXCLUDED.registration_message_code, updated_at = now();
