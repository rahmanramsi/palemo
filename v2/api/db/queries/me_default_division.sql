-- name: ResolveActiveDivision :one
SELECT x.division_id::uuid AS division_id
FROM (
    SELECT d.id AS division_id, 0 AS preference, d.name, d.id
    FROM users u
    JOIN divisions d ON d.tenant_id = u.tenant_id AND d.id = u.active_division_id
        AND d.deleted_at IS NULL AND d.archived_at IS NULL
    WHERE u.tenant_id = @tenant_id AND u.id = @user_id AND @sees_all_divisions::boolean
    UNION ALL
    SELECT d.id, 0, d.name, d.id
    FROM users u
    JOIN divisions d ON d.tenant_id = u.tenant_id AND d.id = u.active_division_id
        AND d.deleted_at IS NULL AND d.archived_at IS NULL
    JOIN division_members dm ON dm.tenant_id = u.tenant_id AND dm.division_id = d.id AND dm.user_id = u.id
    WHERE u.tenant_id = @tenant_id AND u.id = @user_id
    UNION ALL
    SELECT d.id, 1, d.name, d.id
    FROM division_members dm
    JOIN divisions d ON d.tenant_id = dm.tenant_id AND d.id = dm.division_id
        AND d.deleted_at IS NULL AND d.archived_at IS NULL
    WHERE dm.tenant_id = @tenant_id AND dm.user_id = @user_id
    UNION ALL
    (SELECT d.id, 2, d.name, d.id
     FROM divisions d
     WHERE d.tenant_id = @tenant_id AND d.deleted_at IS NULL AND d.archived_at IS NULL
       AND @sees_all_divisions::boolean
     ORDER BY d.name, d.id
     LIMIT 1)
) x
ORDER BY x.preference, x.name, x.id
LIMIT 1;

-- name: DivisionSelectable :one
SELECT EXISTS (
    SELECT 1 FROM divisions
    WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL AND archived_at IS NULL
)::boolean AS ok;
