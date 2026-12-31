-- name: ListDivisionKnowledge :many
SELECT k.id, k.division_id, d.name AS division_name, k.author_id, u.display_name AS author_name,
       k.kind, k.title, k.version, k.version_offset, k.created_at, k.updated_at, k.status,
       k.open_comment_count, e.id AS editor_id, e.display_name AS editor_name, ''::text AS sort_value
FROM knowledge_items k
JOIN divisions d ON d.tenant_id = k.tenant_id AND d.id = k.division_id
JOIN users u ON u.tenant_id = k.tenant_id AND u.id = k.author_id
LEFT JOIN knowledge_documents kd ON kd.tenant_id = k.tenant_id AND kd.item_id = k.id
LEFT JOIN knowledge_document_working w ON w.tenant_id = k.tenant_id AND w.item_id = k.id
JOIN users e ON e.tenant_id = k.tenant_id AND e.id = coalesce(w.updated_by, kd.updated_by, k.author_id)
WHERE k.tenant_id = @tenant_id
  AND k.division_id = @division_id
  AND k.deleted_at IS NULL
  AND k.kind = ANY(@kinds::text[])
  AND k.open_comment_count >= @min_open_comments::integer
  AND k.status = ANY(@statuses::text[])
  AND NOT (k.status = 'draft' AND k.author_id <> @caller_id::uuid)
  AND (CASE @search_mode::text WHEN 'ids' THEN k.id = ANY(@match_ids::uuid[])
            WHEN 'fts' THEN k.search_vector @@ websearch_to_tsquery('simple', @q::text)
            ELSE true END)
  AND (k.updated_at, k.id) < (@after_at::timestamptz, @after_id::uuid)
ORDER BY k.updated_at DESC, k.id DESC
LIMIT @row_limit;

-- name: ListDivisionKnowledgeBefore :many
SELECT k.id, k.division_id, d.name AS division_name, k.author_id, u.display_name AS author_name,
       k.kind, k.title, k.version, k.version_offset, k.created_at, k.updated_at, k.status,
       k.open_comment_count, e.id AS editor_id, e.display_name AS editor_name, ''::text AS sort_value
FROM knowledge_items k
JOIN divisions d ON d.tenant_id = k.tenant_id AND d.id = k.division_id
JOIN users u ON u.tenant_id = k.tenant_id AND u.id = k.author_id
LEFT JOIN knowledge_documents kd ON kd.tenant_id = k.tenant_id AND kd.item_id = k.id
LEFT JOIN knowledge_document_working w ON w.tenant_id = k.tenant_id AND w.item_id = k.id
JOIN users e ON e.tenant_id = k.tenant_id AND e.id = coalesce(w.updated_by, kd.updated_by, k.author_id)
WHERE k.tenant_id = @tenant_id
  AND k.division_id = @division_id
  AND k.deleted_at IS NULL
  AND k.kind = ANY(@kinds::text[])
  AND k.open_comment_count >= @min_open_comments::integer
  AND k.status = ANY(@statuses::text[])
  AND NOT (k.status = 'draft' AND k.author_id <> @caller_id::uuid)
  AND (CASE @search_mode::text WHEN 'ids' THEN k.id = ANY(@match_ids::uuid[])
            WHEN 'fts' THEN k.search_vector @@ websearch_to_tsquery('simple', @q::text)
            ELSE true END)
  AND (k.updated_at, k.id) > (@before_at::timestamptz, @before_id::uuid)
ORDER BY k.updated_at, k.id
LIMIT @row_limit;

-- name: GetKnowledge :one
SELECT k.id, k.division_id, d.name AS division_name, k.author_id, u.display_name AS author_name,
       k.kind, k.title, k.version, k.version_offset, k.created_at, k.updated_at,
       v.size_bytes AS doc_size_bytes, v.sha256 AS doc_sha256,
       v.created_by AS doc_updated_by, v.created_at AS doc_updated_at,
       v.id AS doc_version_id, v.number AS doc_version_number, k.status, k.published_at,
       w.size_bytes AS work_size_bytes, w.sha256 AS work_sha256,
       w.updated_by AS work_updated_by, w.updated_at AS work_updated_at, w.started_at AS work_started_at,
       e.id AS editor_id, e.display_name AS editor_name, k.open_comment_count,
       v.original_version_id AS doc_original_version_id, v.original_media_type AS doc_original_media_type,
       v.original_size_bytes AS doc_original_size_bytes, v.original_sha256 AS doc_original_sha256,
       v.conversion_losses AS doc_conversion_losses
FROM knowledge_items k
JOIN divisions d ON d.tenant_id = k.tenant_id AND d.id = k.division_id
JOIN users u ON u.tenant_id = k.tenant_id AND u.id = k.author_id
LEFT JOIN knowledge_documents kd ON kd.tenant_id = k.tenant_id AND kd.item_id = k.id
LEFT JOIN knowledge_document_versions v ON v.tenant_id = kd.tenant_id AND v.id = kd.current_version_id
LEFT JOIN knowledge_document_working w ON w.tenant_id = k.tenant_id AND w.item_id = k.id
JOIN users e ON e.tenant_id = k.tenant_id AND e.id = coalesce(w.updated_by, v.created_by, k.author_id)
WHERE k.tenant_id = @tenant_id AND k.id = @id AND k.deleted_at IS NULL;

-- name: LockKnowledge :one
SELECT id, division_id, author_id, kind, title, version, status
FROM knowledge_items
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL
FOR UPDATE;

-- name: ListKnowledgeShares :many
SELECT s.division_id, s.team_id, coalesce(d.name, t.name, '')::text AS name
FROM knowledge_shares s
LEFT JOIN divisions d ON d.tenant_id = s.tenant_id AND d.id = s.division_id
LEFT JOIN teams t ON t.tenant_id = s.tenant_id AND t.id = s.team_id
WHERE s.tenant_id = @tenant_id AND s.item_id = @item_id
  AND coalesce(d.deleted_at, t.deleted_at) IS NULL
ORDER BY s.created_at, s.id
LIMIT 100;

-- name: KnowledgeShareCounts :many
SELECT s.item_id, count(*)::integer AS shares_count
FROM knowledge_shares s
LEFT JOIN divisions d ON d.tenant_id = s.tenant_id AND d.id = s.division_id
LEFT JOIN teams t ON t.tenant_id = s.tenant_id AND t.id = s.team_id
WHERE s.tenant_id = @tenant_id AND s.item_id = ANY(@item_ids::uuid[])
  AND coalesce(d.deleted_at, t.deleted_at) IS NULL
GROUP BY s.item_id;

-- name: KnowledgeCallerTeams :many
SELECT tm.team_id
FROM team_members tm
JOIN teams t ON t.tenant_id = tm.tenant_id AND t.id = tm.team_id
WHERE tm.tenant_id = @tenant_id AND tm.user_id = @user_id AND t.deleted_at IS NULL
ORDER BY tm.team_id
LIMIT 1000;

-- name: KnowledgeExistingDivisions :many
SELECT id FROM divisions
WHERE tenant_id = @tenant_id AND id = ANY(@ids::uuid[]) AND deleted_at IS NULL;

-- name: KnowledgeExistingTeams :many
SELECT id FROM teams
WHERE tenant_id = @tenant_id AND id = ANY(@ids::uuid[]) AND deleted_at IS NULL;

-- name: CreateKnowledge :exec
INSERT INTO knowledge_items (tenant_id, id, division_id, author_id, kind, title, status, published_at)
VALUES (@tenant_id, @id, @division_id, @author_id, @kind, @title, @status,
        CASE WHEN @status::text = 'published' THEN now() END);

-- name: UpdateKnowledge :one
UPDATE knowledge_items
SET kind = coalesce(sqlc.narg(kind)::text, kind),
    title = coalesce(sqlc.narg(title)::text, title),
    status = CASE WHEN @publish::boolean THEN 'published' ELSE status END,
    published_at = CASE WHEN @publish::boolean AND status = 'draft' THEN now() ELSE published_at END,
    version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND version = @version AND deleted_at IS NULL
RETURNING version;

-- name: SoftDeleteKnowledge :one
UPDATE knowledge_items
SET deleted_at = now(), version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND version = @version AND deleted_at IS NULL
RETURNING id;

-- name: DeleteKnowledgeShares :exec
DELETE FROM knowledge_shares
WHERE tenant_id = @tenant_id AND item_id = @item_id;

-- name: InsertKnowledgeDivisionShares :exec
INSERT INTO knowledge_shares (tenant_id, item_id, division_id)
SELECT @tenant_id, @item_id, unnest(@division_ids::uuid[]);

-- name: InsertKnowledgeTeamShares :exec
INSERT INTO knowledge_shares (tenant_id, item_id, team_id)
SELECT @tenant_id, @item_id, unnest(@team_ids::uuid[]);

-- name: KnowledgeSearchIDs :one
SELECT knowledge_search_ids(@q::text, @cap::integer)::uuid[] AS ids
FROM tenants
WHERE id = @tenant_id;

-- name: GetKnowledgeAccess :one
SELECT id, division_id, author_id, status
FROM knowledge_items
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL;

-- name: GetKnowledgeDocumentHead :one
SELECT k.title, k.version, coalesce(v.number, 0)::integer AS version_number,
       coalesce(w.size_bytes, v.size_bytes)::bigint AS size_bytes,
       coalesce(w.object_key, v.object_key)::text AS object_key,
       (w.id IS NOT NULL)::boolean AS from_working, v.id AS version_id
FROM knowledge_items k
LEFT JOIN knowledge_documents kd ON kd.tenant_id = k.tenant_id AND kd.item_id = k.id
LEFT JOIN knowledge_document_versions v ON v.tenant_id = kd.tenant_id AND v.id = kd.current_version_id
LEFT JOIN knowledge_document_working w ON w.tenant_id = k.tenant_id AND w.item_id = k.id
WHERE k.tenant_id = @tenant_id AND k.id = @item_id AND k.deleted_at IS NULL
  AND coalesce(w.id, v.id) IS NOT NULL;

-- name: GetKnowledgeDocumentMeta :one
SELECT v.id AS version_id, v.number AS version_number, v.size_bytes,
       encode(v.sha256, 'hex')::text AS sha256_hex
FROM knowledge_documents kd
JOIN knowledge_document_versions v ON v.tenant_id = kd.tenant_id AND v.id = kd.current_version_id
WHERE kd.tenant_id = @tenant_id AND kd.item_id = @item_id;

-- name: InsertKnowledgeDocumentVersion :one
INSERT INTO knowledge_document_versions (tenant_id, id, item_id, number, object_key, size_bytes, sha256,
                                         document_text, restored_from_version_id,
                                         created_by, name, comment_group_ids, original_version_id, original_media_type,
                                         original_size_bytes, original_sha256, conversion_losses, handover_since)
VALUES (@tenant_id, @id, @item_id,
        (SELECT coalesce(max(e.number), 0) + 1 FROM knowledge_document_versions e
         WHERE e.tenant_id = @tenant_id AND e.item_id = @item_id),
        @object_key, @size_bytes, @sha256,
        @document_text, sqlc.narg(restored_from_version_id)::uuid, @created_by, sqlc.narg(name)::text,
        @comment_group_ids::text[], sqlc.narg(original_version_id)::uuid, sqlc.narg(original_media_type)::text,
        sqlc.narg(original_size_bytes)::bigint, sqlc.narg(original_sha256)::bytea, sqlc.narg(conversion_losses)::jsonb,
        sqlc.narg(handover_since)::timestamptz)
RETURNING number, created_at;

-- name: GetKnowledgeHandover :one
SELECT w.id AS working_id, w.object_key AS working_key, w.size_bytes AS working_size,
       v.id AS version_id, v.object_key AS version_key, v.size_bytes AS version_size,
       v.number AS version_number, v.handover_since, encode(v.sha256, 'hex')::text AS version_sha256_hex
FROM knowledge_document_working w
JOIN knowledge_documents kd ON kd.tenant_id = w.tenant_id AND kd.item_id = w.item_id
JOIN knowledge_document_versions v ON v.tenant_id = kd.tenant_id AND v.id = kd.current_version_id
WHERE w.tenant_id = @tenant_id AND w.item_id = @item_id AND w.updated_by <> @writer_id::uuid
  AND v.handover_since > @since_at::timestamptz AND v.name IS NULL AND v.original_version_id IS NULL
  AND NOT EXISTS (SELECT 1 FROM knowledge_document_versions r
                  WHERE r.tenant_id = v.tenant_id AND r.item_id = v.item_id
                    AND v.id IN (r.restored_from_version_id, r.original_version_id));

-- name: DeleteKnowledgeDocumentVersion :execrows
DELETE FROM knowledge_document_versions
WHERE tenant_id = @tenant_id AND item_id = @item_id AND id = @id;

-- name: SetKnowledgeDocumentVersionNumber :execrows
UPDATE knowledge_document_versions
SET number = @number
WHERE tenant_id = @tenant_id AND item_id = @item_id AND id = @id;

-- name: SetKnowledgeDocumentCurrentVersion :exec
INSERT INTO knowledge_documents (tenant_id, item_id, current_version_id, updated_by)
VALUES (@tenant_id, @item_id, @version_id, @updated_by)
ON CONFLICT (tenant_id, item_id) DO UPDATE
SET current_version_id = EXCLUDED.current_version_id, updated_by = EXCLUDED.updated_by;

-- name: ListKnowledgeDocumentVersions :many
SELECT v.id, v.number, v.created_at, v.created_by, u.display_name AS created_by_name, v.size_bytes,
       v.sha256, r.number AS restored_from_number,
       (v.id = kd.current_version_id)::boolean AS is_current, v.name, v.original_version_id,
       v.original_media_type, v.original_size_bytes, v.original_sha256, v.conversion_losses
FROM knowledge_document_versions v
JOIN users u ON u.tenant_id = v.tenant_id AND u.id = v.created_by
LEFT JOIN knowledge_document_versions r ON r.tenant_id = v.tenant_id AND r.id = v.restored_from_version_id
LEFT JOIN knowledge_documents kd ON kd.tenant_id = v.tenant_id AND kd.item_id = v.item_id
WHERE v.tenant_id = @tenant_id AND v.item_id = @item_id AND v.number < @before_number::integer
  AND (v.name IS NOT NULL) >= @named_only::boolean
ORDER BY v.number DESC
LIMIT @row_limit;

-- name: ListKnowledgeDocumentVersionsAfter :many
SELECT v.id, v.number, v.created_at, v.created_by, u.display_name AS created_by_name, v.size_bytes,
       v.sha256, r.number AS restored_from_number,
       (v.id = kd.current_version_id)::boolean AS is_current, v.name, v.original_version_id,
       v.original_media_type, v.original_size_bytes, v.original_sha256, v.conversion_losses
FROM knowledge_document_versions v
JOIN users u ON u.tenant_id = v.tenant_id AND u.id = v.created_by
LEFT JOIN knowledge_document_versions r ON r.tenant_id = v.tenant_id AND r.id = v.restored_from_version_id
LEFT JOIN knowledge_documents kd ON kd.tenant_id = v.tenant_id AND kd.item_id = v.item_id
WHERE v.tenant_id = @tenant_id AND v.item_id = @item_id AND v.number > @after_number::integer
  AND (v.name IS NOT NULL) >= @named_only::boolean
ORDER BY v.number
LIMIT @row_limit;

-- name: GetKnowledgeDocumentVersion :one
SELECT v.id, v.number, v.created_at, v.created_by, u.display_name AS created_by_name, v.size_bytes,
       v.sha256, r.number AS restored_from_number,
       (v.id = kd.current_version_id)::boolean AS is_current, v.object_key, v.name,
       v.original_version_id, v.original_media_type, v.original_size_bytes, v.original_sha256, v.conversion_losses
FROM knowledge_document_versions v
JOIN users u ON u.tenant_id = v.tenant_id AND u.id = v.created_by
LEFT JOIN knowledge_document_versions r ON r.tenant_id = v.tenant_id AND r.id = v.restored_from_version_id
LEFT JOIN knowledge_documents kd ON kd.tenant_id = v.tenant_id AND kd.item_id = v.item_id
WHERE v.tenant_id = @tenant_id AND v.item_id = @item_id AND v.id = @id;

-- name: GetKnowledgeDocumentVersionSource :one
SELECT id, number, object_key, size_bytes, sha256, document_text, comment_group_ids,
       original_version_id, original_media_type, original_size_bytes, original_sha256, conversion_losses
FROM knowledge_document_versions
WHERE tenant_id = @tenant_id AND item_id = @item_id AND id = @id;

-- name: ExistingKnowledgeDocumentVersionIDs :many
SELECT id
FROM knowledge_document_versions
WHERE tenant_id = @tenant_id AND id = ANY(@ids::uuid[]);

-- name: ExistingKnowledgeWorkingIDs :many
SELECT id
FROM knowledge_document_working
WHERE tenant_id = @tenant_id AND id = ANY(@ids::uuid[]);

-- name: GetKnowledgeWorking :one
SELECT id, object_key, size_bytes, sha256, document_text,
       started_at, updated_by, updated_at, encode(sha256, 'hex')::text AS sha256_hex, comment_group_ids
FROM knowledge_document_working
WHERE tenant_id = @tenant_id AND item_id = @item_id
FOR UPDATE;

-- name: UpsertKnowledgeWorking :exec
INSERT INTO knowledge_document_working (tenant_id, item_id, id, object_key, size_bytes, sha256,
                                        document_text, updated_by, comment_group_ids)
VALUES (@tenant_id, @item_id, @id, @object_key, @size_bytes, @sha256,
        @document_text, @updated_by, @comment_group_ids::text[])
ON CONFLICT (tenant_id, item_id) DO UPDATE
SET id = EXCLUDED.id, object_key = EXCLUDED.object_key, size_bytes = EXCLUDED.size_bytes, sha256 = EXCLUDED.sha256,
    document_text = EXCLUDED.document_text,
    updated_by = EXCLUDED.updated_by, comment_group_ids = EXCLUDED.comment_group_ids, updated_at = now();

-- name: DeleteKnowledgeWorking :exec
DELETE FROM knowledge_document_working
WHERE tenant_id = @tenant_id AND item_id = @item_id;

-- name: TouchKnowledgeVersion :one
UPDATE knowledge_items
SET version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND version = @version AND deleted_at IS NULL
RETURNING version;

-- name: DiscardEmptyDraft :one
UPDATE knowledge_items k
SET deleted_at = now(), version = k.version + 1
WHERE k.tenant_id = @tenant_id AND k.id = @id AND k.status = 'draft' AND k.author_id = @author_id
  AND k.deleted_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM knowledge_documents kd WHERE kd.tenant_id = k.tenant_id AND kd.item_id = k.id)
  AND NOT EXISTS (SELECT 1 FROM knowledge_document_working w WHERE w.tenant_id = k.tenant_id AND w.item_id = k.id)
  AND NOT EXISTS (SELECT 1 FROM kpi_checkin_evidence e WHERE e.tenant_id = k.tenant_id AND e.knowledge_id = k.id)
RETURNING k.id;

-- name: UpsertKnowledgeRecentOpen :exec
INSERT INTO knowledge_recent_opens (tenant_id, user_id, item_id)
VALUES (@tenant_id, @user_id, @item_id)
ON CONFLICT (tenant_id, user_id, item_id) DO UPDATE SET opened_at = now();

-- name: TrimKnowledgeRecentOpens :exec
DELETE FROM knowledge_recent_opens r
WHERE r.tenant_id = @tenant_id AND r.user_id = @user_id
  AND r.item_id NOT IN (
    SELECT x.item_id FROM knowledge_recent_opens x
    WHERE x.tenant_id = @tenant_id AND x.user_id = @user_id
    ORDER BY x.opened_at DESC, x.item_id
    LIMIT @keep::integer);

-- name: ListKnowledgeRecentOpenIDs :many
SELECT r.item_id
FROM knowledge_recent_opens r
JOIN knowledge_items k ON k.tenant_id = r.tenant_id AND k.id = r.item_id AND k.deleted_at IS NULL
WHERE r.tenant_id = @tenant_id AND r.user_id = @user_id
ORDER BY r.opened_at DESC, r.item_id
LIMIT @row_limit;

-- name: ListKnowledgeItemsByIDs :many
SELECT k.id, k.division_id, d.name AS division_name, k.author_id, u.display_name AS author_name,
       k.kind, k.title, k.version, k.version_offset, k.created_at, k.updated_at, k.status,
       k.open_comment_count, e.id AS editor_id, e.display_name AS editor_name
FROM knowledge_items k
JOIN divisions d ON d.tenant_id = k.tenant_id AND d.id = k.division_id
JOIN users u ON u.tenant_id = k.tenant_id AND u.id = k.author_id
LEFT JOIN knowledge_documents kd ON kd.tenant_id = k.tenant_id AND kd.item_id = k.id
LEFT JOIN knowledge_document_working w ON w.tenant_id = k.tenant_id AND w.item_id = k.id
JOIN users e ON e.tenant_id = k.tenant_id AND e.id = coalesce(w.updated_by, kd.updated_by, k.author_id)
WHERE k.tenant_id = @tenant_id AND k.id = ANY(@ids::uuid[]) AND k.deleted_at IS NULL;

-- name: KnowledgeCallerLocale :one
SELECT locale, locale_follow_browser
FROM users
WHERE tenant_id = @tenant_id AND id = @id;

-- name: ListSharedKnowledge :many
SELECT k.id, k.division_id, d.name AS division_name, k.author_id, u.display_name AS author_name,
       k.kind, k.title, k.version, k.version_offset, k.created_at, k.updated_at, k.status,
       k.open_comment_count, e.id AS editor_id, e.display_name AS editor_name, ''::text AS sort_value
FROM knowledge_items k
JOIN divisions d ON d.tenant_id = k.tenant_id AND d.id = k.division_id AND d.deleted_at IS NULL AND d.archived_at IS NULL
JOIN users u ON u.tenant_id = k.tenant_id AND u.id = k.author_id
LEFT JOIN knowledge_documents kd ON kd.tenant_id = k.tenant_id AND kd.item_id = k.id
LEFT JOIN knowledge_document_working w ON w.tenant_id = k.tenant_id AND w.item_id = k.id
JOIN users e ON e.tenant_id = k.tenant_id AND e.id = coalesce(w.updated_by, kd.updated_by, k.author_id)
WHERE k.tenant_id = @tenant_id
  AND k.deleted_at IS NULL
  AND k.status = 'published'
  AND NOT EXISTS (SELECT 1 FROM division_members om
                  WHERE om.tenant_id = k.tenant_id AND om.division_id = k.division_id AND om.user_id = @viewer_id::uuid)
  AND k.id IN (
      SELECT s.item_id
      FROM knowledge_shares s
      JOIN division_members vm ON vm.tenant_id = s.tenant_id AND vm.division_id = s.division_id AND vm.user_id = @viewer_id::uuid
      JOIN divisions sd ON sd.tenant_id = s.tenant_id AND sd.id = s.division_id AND sd.deleted_at IS NULL
      WHERE s.tenant_id = @tenant_id
      UNION
      SELECT s.item_id
      FROM knowledge_shares s
      JOIN team_members tm ON tm.tenant_id = s.tenant_id AND tm.team_id = s.team_id AND tm.user_id = @viewer_id::uuid
      JOIN teams st ON st.tenant_id = s.tenant_id AND st.id = s.team_id AND st.deleted_at IS NULL
      WHERE s.tenant_id = @tenant_id)
  AND (CASE @search_mode::text WHEN 'ids' THEN k.id = ANY(@match_ids::uuid[])
            WHEN 'fts' THEN k.search_vector @@ websearch_to_tsquery('simple', @q::text)
            ELSE true END)
  AND (k.updated_at, k.id) < (@after_at::timestamptz, @after_id::uuid)
ORDER BY k.updated_at DESC, k.id DESC
LIMIT @row_limit;

-- name: ListSharedKnowledgeBefore :many
SELECT k.id, k.division_id, d.name AS division_name, k.author_id, u.display_name AS author_name,
       k.kind, k.title, k.version, k.version_offset, k.created_at, k.updated_at, k.status,
       k.open_comment_count, e.id AS editor_id, e.display_name AS editor_name, ''::text AS sort_value
FROM knowledge_items k
JOIN divisions d ON d.tenant_id = k.tenant_id AND d.id = k.division_id AND d.deleted_at IS NULL AND d.archived_at IS NULL
JOIN users u ON u.tenant_id = k.tenant_id AND u.id = k.author_id
LEFT JOIN knowledge_documents kd ON kd.tenant_id = k.tenant_id AND kd.item_id = k.id
LEFT JOIN knowledge_document_working w ON w.tenant_id = k.tenant_id AND w.item_id = k.id
JOIN users e ON e.tenant_id = k.tenant_id AND e.id = coalesce(w.updated_by, kd.updated_by, k.author_id)
WHERE k.tenant_id = @tenant_id
  AND k.deleted_at IS NULL
  AND k.status = 'published'
  AND NOT EXISTS (SELECT 1 FROM division_members om
                  WHERE om.tenant_id = k.tenant_id AND om.division_id = k.division_id AND om.user_id = @viewer_id::uuid)
  AND k.id IN (
      SELECT s.item_id
      FROM knowledge_shares s
      JOIN division_members vm ON vm.tenant_id = s.tenant_id AND vm.division_id = s.division_id AND vm.user_id = @viewer_id::uuid
      JOIN divisions sd ON sd.tenant_id = s.tenant_id AND sd.id = s.division_id AND sd.deleted_at IS NULL
      WHERE s.tenant_id = @tenant_id
      UNION
      SELECT s.item_id
      FROM knowledge_shares s
      JOIN team_members tm ON tm.tenant_id = s.tenant_id AND tm.team_id = s.team_id AND tm.user_id = @viewer_id::uuid
      JOIN teams st ON st.tenant_id = s.tenant_id AND st.id = s.team_id AND st.deleted_at IS NULL
      WHERE s.tenant_id = @tenant_id)
  AND (CASE @search_mode::text WHEN 'ids' THEN k.id = ANY(@match_ids::uuid[])
            WHEN 'fts' THEN k.search_vector @@ websearch_to_tsquery('simple', @q::text)
            ELSE true END)
  AND (k.updated_at, k.id) > (@before_at::timestamptz, @before_id::uuid)
ORDER BY k.updated_at, k.id
LIMIT @row_limit;

-- name: ListDivisionKnowledgeByText :many
SELECT k.id, k.division_id, d.name AS division_name, k.author_id, u.display_name AS author_name,
       k.kind, k.title, k.version, k.version_offset, k.created_at, k.updated_at, k.status,
       k.open_comment_count, e.id AS editor_id, e.display_name AS editor_name, o.value AS sort_value
FROM knowledge_items k
JOIN divisions d ON d.tenant_id = k.tenant_id AND d.id = k.division_id
JOIN users u ON u.tenant_id = k.tenant_id AND u.id = k.author_id
LEFT JOIN knowledge_documents kd ON kd.tenant_id = k.tenant_id AND kd.item_id = k.id
LEFT JOIN knowledge_document_working w ON w.tenant_id = k.tenant_id AND w.item_id = k.id
JOIN users e ON e.tenant_id = k.tenant_id AND e.id = coalesce(w.updated_by, kd.updated_by, k.author_id)
CROSS JOIN LATERAL (SELECT (CASE @sort_key::text WHEN 'title' THEN lower(k.title) WHEN 'kind' THEN k.kind
                                ELSE lower(e.display_name) END)::text AS value) o
WHERE k.tenant_id = @tenant_id
  AND k.division_id = @division_id
  AND k.deleted_at IS NULL
  AND k.kind = ANY(@kinds::text[])
  AND k.open_comment_count >= @min_open_comments::integer
  AND k.status = ANY(@statuses::text[])
  AND NOT (k.status = 'draft' AND k.author_id <> @caller_id::uuid)
  AND (CASE @search_mode::text WHEN 'ids' THEN k.id = ANY(@match_ids::uuid[])
            WHEN 'fts' THEN k.search_vector @@ websearch_to_tsquery('simple', @q::text)
            ELSE true END)
  AND (o.value, k.id) > (@after_value::text, @after_id::uuid)
ORDER BY o.value, k.id
LIMIT @row_limit;

-- name: ListDivisionKnowledgeByTextBefore :many
SELECT k.id, k.division_id, d.name AS division_name, k.author_id, u.display_name AS author_name,
       k.kind, k.title, k.version, k.version_offset, k.created_at, k.updated_at, k.status,
       k.open_comment_count, e.id AS editor_id, e.display_name AS editor_name, o.value AS sort_value
FROM knowledge_items k
JOIN divisions d ON d.tenant_id = k.tenant_id AND d.id = k.division_id
JOIN users u ON u.tenant_id = k.tenant_id AND u.id = k.author_id
LEFT JOIN knowledge_documents kd ON kd.tenant_id = k.tenant_id AND kd.item_id = k.id
LEFT JOIN knowledge_document_working w ON w.tenant_id = k.tenant_id AND w.item_id = k.id
JOIN users e ON e.tenant_id = k.tenant_id AND e.id = coalesce(w.updated_by, kd.updated_by, k.author_id)
CROSS JOIN LATERAL (SELECT (CASE @sort_key::text WHEN 'title' THEN lower(k.title) WHEN 'kind' THEN k.kind
                                ELSE lower(e.display_name) END)::text AS value) o
WHERE k.tenant_id = @tenant_id
  AND k.division_id = @division_id
  AND k.deleted_at IS NULL
  AND k.kind = ANY(@kinds::text[])
  AND k.open_comment_count >= @min_open_comments::integer
  AND k.status = ANY(@statuses::text[])
  AND NOT (k.status = 'draft' AND k.author_id <> @caller_id::uuid)
  AND (CASE @search_mode::text WHEN 'ids' THEN k.id = ANY(@match_ids::uuid[])
            WHEN 'fts' THEN k.search_vector @@ websearch_to_tsquery('simple', @q::text)
            ELSE true END)
  AND (CASE WHEN @first_page::boolean THEN true ELSE (o.value, k.id) < (@before_value::text, @before_id::uuid) END)
ORDER BY o.value DESC, k.id DESC
LIMIT @row_limit;

-- name: ListSharedKnowledgeByText :many
SELECT k.id, k.division_id, d.name AS division_name, k.author_id, u.display_name AS author_name,
       k.kind, k.title, k.version, k.version_offset, k.created_at, k.updated_at, k.status,
       k.open_comment_count, e.id AS editor_id, e.display_name AS editor_name, o.value AS sort_value
FROM knowledge_items k
JOIN divisions d ON d.tenant_id = k.tenant_id AND d.id = k.division_id AND d.deleted_at IS NULL AND d.archived_at IS NULL
JOIN users u ON u.tenant_id = k.tenant_id AND u.id = k.author_id
LEFT JOIN knowledge_documents kd ON kd.tenant_id = k.tenant_id AND kd.item_id = k.id
LEFT JOIN knowledge_document_working w ON w.tenant_id = k.tenant_id AND w.item_id = k.id
JOIN users e ON e.tenant_id = k.tenant_id AND e.id = coalesce(w.updated_by, kd.updated_by, k.author_id)
CROSS JOIN LATERAL (SELECT (CASE @sort_key::text WHEN 'title' THEN lower(k.title) WHEN 'kind' THEN k.kind
                                ELSE lower(e.display_name) END)::text AS value) o
WHERE k.tenant_id = @tenant_id
  AND k.deleted_at IS NULL
  AND k.status = 'published'
  AND NOT EXISTS (SELECT 1 FROM division_members om
                  WHERE om.tenant_id = k.tenant_id AND om.division_id = k.division_id AND om.user_id = @viewer_id::uuid)
  AND k.id IN (
      SELECT s.item_id
      FROM knowledge_shares s
      JOIN division_members vm ON vm.tenant_id = s.tenant_id AND vm.division_id = s.division_id AND vm.user_id = @viewer_id::uuid
      JOIN divisions sd ON sd.tenant_id = s.tenant_id AND sd.id = s.division_id AND sd.deleted_at IS NULL
      WHERE s.tenant_id = @tenant_id
      UNION
      SELECT s.item_id
      FROM knowledge_shares s
      JOIN team_members tm ON tm.tenant_id = s.tenant_id AND tm.team_id = s.team_id AND tm.user_id = @viewer_id::uuid
      JOIN teams st ON st.tenant_id = s.tenant_id AND st.id = s.team_id AND st.deleted_at IS NULL
      WHERE s.tenant_id = @tenant_id)
  AND (CASE @search_mode::text WHEN 'ids' THEN k.id = ANY(@match_ids::uuid[])
            WHEN 'fts' THEN k.search_vector @@ websearch_to_tsquery('simple', @q::text)
            ELSE true END)
  AND (o.value, k.id) > (@after_value::text, @after_id::uuid)
ORDER BY o.value, k.id
LIMIT @row_limit;

-- name: ListSharedKnowledgeByTextBefore :many
SELECT k.id, k.division_id, d.name AS division_name, k.author_id, u.display_name AS author_name,
       k.kind, k.title, k.version, k.version_offset, k.created_at, k.updated_at, k.status,
       k.open_comment_count, e.id AS editor_id, e.display_name AS editor_name, o.value AS sort_value
FROM knowledge_items k
JOIN divisions d ON d.tenant_id = k.tenant_id AND d.id = k.division_id AND d.deleted_at IS NULL AND d.archived_at IS NULL
JOIN users u ON u.tenant_id = k.tenant_id AND u.id = k.author_id
LEFT JOIN knowledge_documents kd ON kd.tenant_id = k.tenant_id AND kd.item_id = k.id
LEFT JOIN knowledge_document_working w ON w.tenant_id = k.tenant_id AND w.item_id = k.id
JOIN users e ON e.tenant_id = k.tenant_id AND e.id = coalesce(w.updated_by, kd.updated_by, k.author_id)
CROSS JOIN LATERAL (SELECT (CASE @sort_key::text WHEN 'title' THEN lower(k.title) WHEN 'kind' THEN k.kind
                                ELSE lower(e.display_name) END)::text AS value) o
WHERE k.tenant_id = @tenant_id
  AND k.deleted_at IS NULL
  AND k.status = 'published'
  AND NOT EXISTS (SELECT 1 FROM division_members om
                  WHERE om.tenant_id = k.tenant_id AND om.division_id = k.division_id AND om.user_id = @viewer_id::uuid)
  AND k.id IN (
      SELECT s.item_id
      FROM knowledge_shares s
      JOIN division_members vm ON vm.tenant_id = s.tenant_id AND vm.division_id = s.division_id AND vm.user_id = @viewer_id::uuid
      JOIN divisions sd ON sd.tenant_id = s.tenant_id AND sd.id = s.division_id AND sd.deleted_at IS NULL
      WHERE s.tenant_id = @tenant_id
      UNION
      SELECT s.item_id
      FROM knowledge_shares s
      JOIN team_members tm ON tm.tenant_id = s.tenant_id AND tm.team_id = s.team_id AND tm.user_id = @viewer_id::uuid
      JOIN teams st ON st.tenant_id = s.tenant_id AND st.id = s.team_id AND st.deleted_at IS NULL
      WHERE s.tenant_id = @tenant_id)
  AND (CASE @search_mode::text WHEN 'ids' THEN k.id = ANY(@match_ids::uuid[])
            WHEN 'fts' THEN k.search_vector @@ websearch_to_tsquery('simple', @q::text)
            ELSE true END)
  AND (CASE WHEN @first_page::boolean THEN true ELSE (o.value, k.id) < (@before_value::text, @before_id::uuid) END)
ORDER BY o.value DESC, k.id DESC
LIMIT @row_limit;

-- name: KnowledgeSortValue :one
SELECT (CASE @sort_key::text WHEN 'title' THEN lower(k.title) WHEN 'kind' THEN k.kind
             ELSE lower(e.display_name) END)::text AS sort_value
FROM knowledge_items k
LEFT JOIN knowledge_documents kd ON kd.tenant_id = k.tenant_id AND kd.item_id = k.id
LEFT JOIN knowledge_document_working w ON w.tenant_id = k.tenant_id AND w.item_id = k.id
JOIN users e ON e.tenant_id = k.tenant_id AND e.id = coalesce(w.updated_by, kd.updated_by, k.author_id)
WHERE k.tenant_id = @tenant_id AND k.id = @id AND k.deleted_at IS NULL;
