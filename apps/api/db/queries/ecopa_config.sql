-- name: GlobalListEcopaConfig :many
SELECT name, value
FROM ecopa_config_integration
ORDER BY name
LIMIT 64;

-- name: GlobalUpsertEcopaConfig :exec
INSERT INTO ecopa_config_integration (name, value)
VALUES (@name, sqlc.narg(value)::text)
ON CONFLICT (name) DO UPDATE SET value = EXCLUDED.value;

-- name: GlobalGetEcopaRegistrationMessageCode :one
SELECT registration_message_code
FROM ecopa_integration_state
WHERE id;

-- name: GlobalSetEcopaRegistrationMessageCode :exec
INSERT INTO ecopa_integration_state (id, registration_message_code, updated_at)
VALUES (true, sqlc.narg(code)::text, now())
ON CONFLICT (id) DO UPDATE SET registration_message_code = EXCLUDED.registration_message_code, updated_at = now();
