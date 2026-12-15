-- name: ListUsers :many
SELECT u.id, u.email, u.display_name, u.role, u.locale, u.theme, u.deactivated_at, u.created_at, u.updated_at, u.version, u.ecopa_sub, u.platform_admin
FROM users u
WHERE u.tenant_id = @tenant_id
  AND u.role = coalesce(sqlc.narg(role)::text, u.role)
  AND (u.deactivated_at IS NULL) = coalesce(sqlc.narg(active)::boolean, u.deactivated_at IS NULL)
  AND (u.ecopa_sub IS NOT NULL) = coalesce(sqlc.narg(ecopa_linked)::boolean, u.ecopa_sub IS NOT NULL)
  AND greatest(starts_with(lower(u.display_name), coalesce(sqlc.narg(q)::text, '')),
               starts_with(u.email, coalesce(sqlc.narg(q)::text, '')))
  AND greatest(sqlc.narg(division_id)::uuid IS NULL,
               EXISTS (SELECT 1
                       FROM team_members tm
                       JOIN teams t ON t.tenant_id = tm.tenant_id AND t.id = tm.team_id AND t.deleted_at IS NULL
                       WHERE tm.tenant_id = u.tenant_id AND tm.user_id = u.id
                         AND t.division_id = sqlc.narg(division_id)::uuid),
               EXISTS (SELECT 1
                       FROM division_supervisors ds
                       WHERE ds.tenant_id = u.tenant_id AND ds.user_id = u.id
                         AND ds.division_id = sqlc.narg(division_id)::uuid))
  AND (u.display_name, u.id) > (@after_name::text, @after_id::uuid)
ORDER BY u.display_name, u.id
LIMIT @row_limit;

-- name: ListUsersBefore :many
SELECT u.id, u.email, u.display_name, u.role, u.locale, u.theme, u.deactivated_at, u.created_at, u.updated_at, u.version, u.ecopa_sub, u.platform_admin
FROM users u
WHERE u.tenant_id = @tenant_id
  AND u.role = coalesce(sqlc.narg(role)::text, u.role)
  AND (u.deactivated_at IS NULL) = coalesce(sqlc.narg(active)::boolean, u.deactivated_at IS NULL)
  AND (u.ecopa_sub IS NOT NULL) = coalesce(sqlc.narg(ecopa_linked)::boolean, u.ecopa_sub IS NOT NULL)
  AND greatest(starts_with(lower(u.display_name), coalesce(sqlc.narg(q)::text, '')),
               starts_with(u.email, coalesce(sqlc.narg(q)::text, '')))
  AND greatest(sqlc.narg(division_id)::uuid IS NULL,
               EXISTS (SELECT 1
                       FROM team_members tm
                       JOIN teams t ON t.tenant_id = tm.tenant_id AND t.id = tm.team_id AND t.deleted_at IS NULL
                       WHERE tm.tenant_id = u.tenant_id AND tm.user_id = u.id
                         AND t.division_id = sqlc.narg(division_id)::uuid),
               EXISTS (SELECT 1
                       FROM division_supervisors ds
                       WHERE ds.tenant_id = u.tenant_id AND ds.user_id = u.id
                         AND ds.division_id = sqlc.narg(division_id)::uuid))
  AND (u.display_name, u.id) < (@before_name::text, @before_id::uuid)
ORDER BY u.display_name DESC, u.id DESC
LIMIT @row_limit;

-- name: GetUser :one
SELECT id, email, display_name, role, locale, theme, deactivated_at, created_at, updated_at, version, ecopa_sub, platform_admin
FROM users
WHERE tenant_id = @tenant_id AND id = @id;

-- name: CreateUser :one
INSERT INTO users (tenant_id, email, display_name, role, locale)
VALUES (@tenant_id, @email, @display_name, @role, @locale)
RETURNING id, email, display_name, role, locale, theme, deactivated_at, created_at, updated_at, version, ecopa_sub, platform_admin;

-- name: UpdateUser :one
UPDATE users
SET display_name = coalesce(sqlc.narg(display_name)::text, display_name),
    role = coalesce(sqlc.narg(role)::text, role),
    deactivated_at = CASE
        WHEN sqlc.narg(active)::boolean IS NULL THEN deactivated_at
        WHEN sqlc.narg(active)::boolean THEN NULL
        ELSE coalesce(deactivated_at, now())
    END,
    version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND version = @version
RETURNING id, email, display_name, role, locale, theme, deactivated_at, created_at, updated_at, version, ecopa_sub, platform_admin;

-- name: UpdateUserEcopaLink :one
UPDATE users
SET ecopa_sub = sqlc.narg(ecopa_sub)::text,
    identity_status = CASE WHEN sqlc.narg(ecopa_sub)::text IS DISTINCT FROM ecopa_sub
        THEN 'active' ELSE identity_status END,
    app_access_status = CASE WHEN sqlc.narg(ecopa_sub)::text IS DISTINCT FROM ecopa_sub
        THEN 'active' ELSE app_access_status END,
    platform_admin = CASE WHEN sqlc.narg(ecopa_sub)::text IS DISTINCT FROM ecopa_sub
        THEN false ELSE platform_admin END,
    ecopa_identity_event_at = CASE WHEN sqlc.narg(ecopa_sub)::text IS DISTINCT FROM ecopa_sub
        THEN NULL ELSE ecopa_identity_event_at END,
    ecopa_access_event_at = CASE WHEN sqlc.narg(ecopa_sub)::text IS DISTINCT FROM ecopa_sub
        THEN NULL ELSE ecopa_access_event_at END,
    ecopa_synced_at = CASE WHEN sqlc.narg(ecopa_sub)::text IS DISTINCT FROM ecopa_sub
        THEN NULL ELSE ecopa_synced_at END
WHERE tenant_id = @tenant_id AND id = @id
RETURNING id, email, display_name, role, locale, theme, deactivated_at, created_at, updated_at, version, ecopa_sub, platform_admin;

-- name: LockActiveAdmins :many
SELECT id
FROM users
WHERE tenant_id = @tenant_id AND role = 'admin' AND deactivated_at IS NULL
ORDER BY id
LIMIT 1000
FOR NO KEY UPDATE;

-- name: UpdateUserPreferences :one
UPDATE users
SET locale = coalesce(sqlc.narg(locale)::text, locale),
    locale_follow_browser = coalesce(sqlc.narg(follow_browser)::boolean, locale_follow_browser),
    theme = coalesce(sqlc.narg(theme)::text, theme),
    workspace_tabs = coalesce(sqlc.narg(workspace_tabs)::boolean, workspace_tabs)
WHERE tenant_id = @tenant_id AND id = @id
RETURNING locale, locale_follow_browser, theme, workspace_tabs;

-- name: GetPrincipal :one
SELECT id, tenant_id, email, display_name, role, locale, theme, deactivated_at
FROM users
WHERE tenant_id = @tenant_id AND id = @id;

-- name: ListSupervisedDivisionIDs :many
SELECT ds.division_id
FROM division_supervisors ds
JOIN divisions d ON d.tenant_id = ds.tenant_id AND d.id = ds.division_id AND d.deleted_at IS NULL
WHERE ds.tenant_id = @tenant_id AND ds.user_id = @user_id
ORDER BY ds.division_id
LIMIT 1000;

-- name: ListMemberDivisionIDs :many
SELECT DISTINCT t.division_id
FROM team_members tm
JOIN teams t ON t.tenant_id = tm.tenant_id AND t.id = tm.team_id AND t.deleted_at IS NULL
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
WHERE tm.tenant_id = @tenant_id AND tm.user_id = @user_id
ORDER BY t.division_id
LIMIT 1000;

-- name: GlobalFindActiveUserByEmailForDevLogin :many
SELECT r.user_id::uuid AS user_id, r.tenant_id::uuid AS tenant_id, r.status::text AS status
FROM auth_dev_login_lookup(@email::text) AS r;
