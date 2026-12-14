-- users (RLS: tenant_id = app.tenant_id). Status is derived: deactivated_at
-- IS NULL = 'active', else 'disabled'. Optional filters use coalesce instead of
-- "x IS NULL OR ..." because OR is banned in tenant queries (sqlc.yaml).
--
-- Keyset pagination for lists: ORDER BY (display_name, id), the order the
-- contract documents ("Ordered by name, then id"); index users_tenant_name_idx.
-- First page: after_name = '' and after_id = uuid.Nil (names are never empty).
-- *Before variants page backwards (prev_cursor) and return rows in DESCENDING
-- order; the caller reverses them. row_limit is bounded by the caller
-- (max page size + 1).
-- Search q: case-insensitive prefix; pass it already lower-cased and trimmed,
-- or NULL for no filter. division_id (optional): users who are team members
-- (non-deleted team) or supervisors of that division (User.division_ids rule).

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

-- Email must already be normalized (lower(btrim())); unique among local
-- accounts per tenant (users_local_email_uq -> 23505 -> 409).
-- name: CreateUser :one
INSERT INTO users (tenant_id, email, display_name, role, locale)
VALUES (@tenant_id, @email, @display_name, @role, @locale)
RETURNING id, email, display_name, role, locale, theme, deactivated_at, created_at, updated_at, version, ecopa_sub, platform_admin;

-- Admin update with If-Match. NULL arguments leave the field unchanged;
-- active: true -> reactivate, false -> deactivate (keeps the first
-- deactivation time), NULL -> unchanged. Zero rows = not found or stale
-- version (caller checks GetUser to tell 404 from 412). Deactivation must
-- revoke the user's sessions in the same transaction (RevokeUserSessions).
-- ecopa_sub is NOT assigned here (UpdateUserEcopaLink): assigning a column of
-- the unique key users_tenant_id_ecopa_sub_key, even to itself, makes
-- Postgres take a key-strength row lock (FOR UPDATE) that blocks concurrent
-- inserts with an FK to this user (FOR KEY SHARE, e.g. audit_events actor)
-- and can deadlock two admins editing each other. Without it a plain
-- name/role/status update takes FOR NO KEY UPDATE.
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

-- Explicit admin link/unlink (ecopa_sub sent in updateUser), run right after
-- UpdateUser in the same transaction (UpdateUser checked If-Match and bumped
-- the version; this statement does not bump it again). NULL unlinks; unique
-- per tenant users_tenant_id_ecopa_sub_key -> 409 ecopa_sub_taken.
-- Re-linking to another subject drops the previous subject's Ecopa state
-- (event clocks, statuses, platform_admin) so the new subject's events are
-- neither treated as stale nor inherit the old flags.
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

-- "A tenant always keeps an active admin": every update that may demote or
-- deactivate a user first locks the tenant's active admin rows, in id order
-- (no lock-order deadlock between concurrent demotions), then re-reads the
-- target and checks another active admin remains. FOR NO KEY UPDATE
-- serializes concurrent demotions without blocking FK inserts that
-- reference the admins (FOR KEY SHARE, e.g. their audit events). Bounded:
-- the caller only needs to know whether another admin remains.
-- name: LockActiveAdmins :many
SELECT id
FROM users
WHERE tenant_id = @tenant_id AND role = 'admin' AND deactivated_at IS NULL
ORDER BY id
LIMIT 1000
FOR NO KEY UPDATE;

-- Own preferences (PATCH /me). Not versioned: preferences are not edited with
-- If-Match, and bumping version would make a concurrent admin edit fail 412.
-- follow_browser: true clears the explicit locale (Me.locale_preference null; users.locale
-- keeps the last choice); false with a locale sets an explicit choice; NULL = unchanged.
-- name: UpdateUserPreferences :one
UPDATE users
SET locale = coalesce(sqlc.narg(locale)::text, locale),
    locale_follow_browser = coalesce(sqlc.narg(follow_browser)::boolean, locale_follow_browser),
    theme = coalesce(sqlc.narg(theme)::text, theme)
WHERE tenant_id = @tenant_id AND id = @id
RETURNING locale, locale_follow_browser, theme;

-- Principal for every authenticated request (PLAN §2c: role and status are
-- read from the DB per request). Run inside the tenant transaction.
-- name: GetPrincipal :one
SELECT id, tenant_id, email, display_name, role, locale, theme, deactivated_at
FROM users
WHERE tenant_id = @tenant_id AND id = @id;

-- Divisions the user supervises (non-deleted divisions only).
-- name: ListSupervisedDivisionIDs :many
SELECT ds.division_id
FROM division_supervisors ds
JOIN divisions d ON d.tenant_id = ds.tenant_id AND d.id = ds.division_id AND d.deleted_at IS NULL
WHERE ds.tenant_id = @tenant_id AND ds.user_id = @user_id
ORDER BY ds.division_id
LIMIT 1000;

-- Divisions the user belongs to through team membership (non-deleted teams
-- and divisions only).
-- name: ListMemberDivisionIDs :many
SELECT DISTINCT t.division_id
FROM team_members tm
JOIN teams t ON t.tenant_id = tm.tenant_id AND t.id = tm.team_id AND t.deleted_at IS NULL
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
WHERE tm.tenant_id = @tenant_id AND tm.user_id = @user_id
ORDER BY t.division_id
LIMIT 1000;

-- Dev login only (APP_ENV=development, enforced by the app). Runs before the
-- tenant is known, through the reviewed SECURITY DEFINER function
-- auth_dev_login_lookup (migration 000006; EXECUTE revoked from palemo_app by
-- 000007 and re-granted only by `make seed-dev`): at most 2 rows; the caller must
-- reject 0 rows, 2 rows (email in several tenants) and status 'disabled'.
-- name: GlobalFindActiveUserByEmailForDevLogin :many
SELECT r.user_id::uuid AS user_id, r.tenant_id::uuid AS tenant_id, r.status::text AS status
FROM auth_dev_login_lookup(@email::text) AS r;
