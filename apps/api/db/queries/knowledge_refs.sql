-- name: KnowledgeReadableRef :one
SELECT k.id, k.title
FROM knowledge_items k
WHERE k.tenant_id = @tenant_id
  AND k.id = @id
  AND k.deleted_at IS NULL
  AND NOT (k.status = 'draft' AND k.author_id <> @user_id::uuid)
  AND NOT (@restricted::boolean
      AND NOT EXISTS (SELECT 1 FROM division_members rm WHERE rm.tenant_id = @tenant_id AND rm.division_id = k.division_id AND rm.user_id = @user_id::uuid)
      AND k.author_id <> @user_id::uuid
      AND NOT EXISTS (SELECT 1 FROM knowledge_shares s
          JOIN divisions sd ON sd.tenant_id = s.tenant_id AND sd.id = s.division_id
          WHERE s.tenant_id = k.tenant_id AND s.item_id = k.id AND sd.deleted_at IS NULL
            AND EXISTS (SELECT 1 FROM division_members sm WHERE sm.tenant_id = s.tenant_id AND sm.division_id = s.division_id AND sm.user_id = @user_id::uuid))
      AND NOT EXISTS (SELECT 1 FROM knowledge_shares s
          JOIN teams st ON st.tenant_id = s.tenant_id AND st.id = s.team_id
          JOIN team_members tm ON tm.tenant_id = s.tenant_id AND tm.team_id = s.team_id
          WHERE s.tenant_id = k.tenant_id AND s.item_id = k.id AND st.deleted_at IS NULL
            AND tm.user_id = @user_id::uuid));

-- name: KnowledgeReadableIDs :many
SELECT k.id
FROM knowledge_items k
WHERE k.tenant_id = @tenant_id
  AND k.id = ANY(@ids::uuid[])
  AND k.deleted_at IS NULL
  AND NOT (k.status = 'draft' AND k.author_id <> @user_id::uuid)
  AND NOT (@restricted::boolean
      AND NOT EXISTS (SELECT 1 FROM division_members rm WHERE rm.tenant_id = @tenant_id AND rm.division_id = k.division_id AND rm.user_id = @user_id::uuid)
      AND k.author_id <> @user_id::uuid
      AND NOT EXISTS (SELECT 1 FROM knowledge_shares s
          JOIN divisions sd ON sd.tenant_id = s.tenant_id AND sd.id = s.division_id
          WHERE s.tenant_id = k.tenant_id AND s.item_id = k.id AND sd.deleted_at IS NULL
            AND EXISTS (SELECT 1 FROM division_members sm WHERE sm.tenant_id = s.tenant_id AND sm.division_id = s.division_id AND sm.user_id = @user_id::uuid))
      AND NOT EXISTS (SELECT 1 FROM knowledge_shares s
          JOIN teams st ON st.tenant_id = s.tenant_id AND st.id = s.team_id
          JOIN team_members tm ON tm.tenant_id = s.tenant_id AND tm.team_id = s.team_id
          WHERE s.tenant_id = k.tenant_id AND s.item_id = k.id AND st.deleted_at IS NULL
            AND tm.user_id = @user_id::uuid));
