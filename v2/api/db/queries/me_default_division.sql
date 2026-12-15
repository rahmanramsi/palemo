-- name: UserDefaultDivision :one
SELECT x.division_id::uuid AS division_id
FROM (
    SELECT ds.division_id, 0 AS preference, ds.created_at
    FROM division_supervisors ds
    JOIN users u ON u.tenant_id = ds.tenant_id AND u.id = ds.user_id AND u.role = 'supervisor'
    JOIN divisions d ON d.tenant_id = ds.tenant_id AND d.id = ds.division_id
        AND d.deleted_at IS NULL AND d.archived_at IS NULL
    WHERE ds.tenant_id = @tenant_id AND ds.user_id = @user_id
    UNION ALL
    SELECT t.division_id, 1 AS preference, tm.created_at
    FROM team_members tm
    JOIN teams t ON t.tenant_id = tm.tenant_id AND t.id = tm.team_id AND t.deleted_at IS NULL
    JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id
        AND d.deleted_at IS NULL AND d.archived_at IS NULL
    WHERE tm.tenant_id = @tenant_id AND tm.user_id = @user_id
) x
ORDER BY x.preference, x.created_at, x.division_id
LIMIT 1;
