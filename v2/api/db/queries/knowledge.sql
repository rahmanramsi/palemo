-- name: ListKnowledgeAll :many
SELECT k.id, k.division_id, d.name AS division_name, k.author_id, u.display_name AS author_name,
       k.kind, k.title, k.version, k.version_offset, k.created_at, k.updated_at, k.content_format, k.status,
       k.open_comment_count
FROM knowledge_items k
JOIN divisions d ON d.tenant_id = k.tenant_id AND d.id = k.division_id
JOIN users u ON u.tenant_id = k.tenant_id AND u.id = k.author_id
WHERE k.tenant_id = @tenant_id
  AND NOT (@hide_archived::boolean AND d.archived_at IS NOT NULL)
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

-- name: ListKnowledgeAllBefore :many
SELECT k.id, k.division_id, d.name AS division_name, k.author_id, u.display_name AS author_name,
       k.kind, k.title, k.version, k.version_offset, k.created_at, k.updated_at, k.content_format, k.status,
       k.open_comment_count
FROM knowledge_items k
JOIN divisions d ON d.tenant_id = k.tenant_id AND d.id = k.division_id
JOIN users u ON u.tenant_id = k.tenant_id AND u.id = k.author_id
WHERE k.tenant_id = @tenant_id
  AND NOT (@hide_archived::boolean AND d.archived_at IS NOT NULL)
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

-- name: ListKnowledgeScoped :many
SELECT k.id, k.division_id, d.name AS division_name, k.author_id, u.display_name AS author_name,
       k.kind, k.title, k.version, k.version_offset, k.created_at, k.updated_at, k.content_format, k.status,
       k.open_comment_count
FROM knowledge_items k
JOIN divisions d ON d.tenant_id = k.tenant_id AND d.id = k.division_id
JOIN users u ON u.tenant_id = k.tenant_id AND u.id = k.author_id
WHERE k.tenant_id = @tenant_id
  AND k.deleted_at IS NULL
  AND k.status = ANY(@statuses::text[])
  AND NOT (k.status = 'draft' AND k.author_id <> @caller_id::uuid)
  AND k.id IN (
    SELECT b.id FROM (
      (SELECT x.updated_at, x.id FROM unnest(@division_ids::uuid[]) AS dv(division_id)
       CROSS JOIN LATERAL (
         SELECT i.updated_at, i.id FROM knowledge_items i
         WHERE i.tenant_id = @tenant_id AND i.division_id = dv.division_id AND i.deleted_at IS NULL AND i.status = 'published'
           AND i.kind = ANY(@kinds::text[])
           AND i.open_comment_count >= @min_open_comments::integer
           AND i.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL AND @hide_archived::boolean))
           AND (CASE @search_mode::text WHEN 'ids' THEN i.id = ANY(@match_ids::uuid[])
                     WHEN 'fts' THEN i.search_vector @@ websearch_to_tsquery('simple', @q::text)
                     ELSE true END)
           AND (i.updated_at, i.id) < (@after_at::timestamptz, @after_id::uuid)
         ORDER BY i.updated_at DESC, i.id DESC LIMIT @row_limit) x
       ORDER BY x.updated_at DESC, x.id DESC LIMIT @row_limit)
      UNION ALL
      (SELECT i.updated_at, i.id FROM knowledge_items i
       WHERE i.tenant_id = @tenant_id AND i.deleted_at IS NULL
         AND i.author_id = @author_id
         AND i.division_id = coalesce(sqlc.narg(owner_division_id)::uuid, i.division_id)
         AND i.kind = ANY(@kinds::text[])
         AND i.open_comment_count >= @min_open_comments::integer
         AND i.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL AND @hide_archived::boolean))
         AND (CASE @search_mode::text WHEN 'ids' THEN i.id = ANY(@match_ids::uuid[])
                   WHEN 'fts' THEN i.search_vector @@ websearch_to_tsquery('simple', @q::text)
                   ELSE true END)
         AND (i.updated_at, i.id) < (@after_at::timestamptz, @after_id::uuid)
       ORDER BY i.updated_at DESC, i.id DESC LIMIT @row_limit)
      UNION ALL
      (SELECT DISTINCT i.updated_at, i.id FROM knowledge_shares s
       JOIN knowledge_items i ON i.tenant_id = s.tenant_id AND i.id = s.item_id
       JOIN divisions sd ON sd.tenant_id = s.tenant_id AND sd.id = s.division_id
       WHERE s.tenant_id = @tenant_id
         AND s.division_id = ANY(@share_division_ids::uuid[])
         AND sd.deleted_at IS NULL AND i.deleted_at IS NULL AND i.status = 'published'
         AND i.division_id = coalesce(sqlc.narg(owner_division_id)::uuid, i.division_id)
         AND i.kind = ANY(@kinds::text[])
         AND i.open_comment_count >= @min_open_comments::integer
         AND i.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL AND @hide_archived::boolean))
         AND (CASE @search_mode::text WHEN 'ids' THEN i.id = ANY(@match_ids::uuid[])
                   WHEN 'fts' THEN i.search_vector @@ websearch_to_tsquery('simple', @q::text)
                   ELSE true END)
         AND (i.updated_at, i.id) < (@after_at::timestamptz, @after_id::uuid)
       ORDER BY i.updated_at DESC, i.id DESC LIMIT @row_limit)
      UNION ALL
      (SELECT DISTINCT i.updated_at, i.id FROM knowledge_shares s
       JOIN knowledge_items i ON i.tenant_id = s.tenant_id AND i.id = s.item_id
       JOIN teams st ON st.tenant_id = s.tenant_id AND st.id = s.team_id
       WHERE s.tenant_id = @tenant_id
         AND s.team_id = ANY(@team_ids::uuid[])
         AND st.deleted_at IS NULL AND i.deleted_at IS NULL AND i.status = 'published'
         AND i.division_id = coalesce(sqlc.narg(owner_division_id)::uuid, i.division_id)
         AND i.kind = ANY(@kinds::text[])
         AND i.open_comment_count >= @min_open_comments::integer
         AND i.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL AND @hide_archived::boolean))
         AND (CASE @search_mode::text WHEN 'ids' THEN i.id = ANY(@match_ids::uuid[])
                   WHEN 'fts' THEN i.search_vector @@ websearch_to_tsquery('simple', @q::text)
                   ELSE true END)
         AND (i.updated_at, i.id) < (@after_at::timestamptz, @after_id::uuid)
       ORDER BY i.updated_at DESC, i.id DESC LIMIT @row_limit)
    ) b)
ORDER BY k.updated_at DESC, k.id DESC
LIMIT @row_limit;

-- name: ListKnowledgeScopedBefore :many
SELECT k.id, k.division_id, d.name AS division_name, k.author_id, u.display_name AS author_name,
       k.kind, k.title, k.version, k.version_offset, k.created_at, k.updated_at, k.content_format, k.status,
       k.open_comment_count
FROM knowledge_items k
JOIN divisions d ON d.tenant_id = k.tenant_id AND d.id = k.division_id
JOIN users u ON u.tenant_id = k.tenant_id AND u.id = k.author_id
WHERE k.tenant_id = @tenant_id
  AND k.deleted_at IS NULL
  AND k.status = ANY(@statuses::text[])
  AND NOT (k.status = 'draft' AND k.author_id <> @caller_id::uuid)
  AND k.id IN (
    SELECT b.id FROM (
      (SELECT x.updated_at, x.id FROM unnest(@division_ids::uuid[]) AS dv(division_id)
       CROSS JOIN LATERAL (
         SELECT i.updated_at, i.id FROM knowledge_items i
         WHERE i.tenant_id = @tenant_id AND i.division_id = dv.division_id AND i.deleted_at IS NULL AND i.status = 'published'
           AND i.kind = ANY(@kinds::text[])
           AND i.open_comment_count >= @min_open_comments::integer
           AND i.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL AND @hide_archived::boolean))
           AND (CASE @search_mode::text WHEN 'ids' THEN i.id = ANY(@match_ids::uuid[])
                     WHEN 'fts' THEN i.search_vector @@ websearch_to_tsquery('simple', @q::text)
                     ELSE true END)
           AND (i.updated_at, i.id) > (@before_at::timestamptz, @before_id::uuid)
         ORDER BY i.updated_at, i.id LIMIT @row_limit) x
       ORDER BY x.updated_at, x.id LIMIT @row_limit)
      UNION ALL
      (SELECT i.updated_at, i.id FROM knowledge_items i
       WHERE i.tenant_id = @tenant_id AND i.deleted_at IS NULL
         AND i.author_id = @author_id
         AND i.division_id = coalesce(sqlc.narg(owner_division_id)::uuid, i.division_id)
         AND i.kind = ANY(@kinds::text[])
         AND i.open_comment_count >= @min_open_comments::integer
         AND i.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL AND @hide_archived::boolean))
         AND (CASE @search_mode::text WHEN 'ids' THEN i.id = ANY(@match_ids::uuid[])
                   WHEN 'fts' THEN i.search_vector @@ websearch_to_tsquery('simple', @q::text)
                   ELSE true END)
         AND (i.updated_at, i.id) > (@before_at::timestamptz, @before_id::uuid)
       ORDER BY i.updated_at, i.id LIMIT @row_limit)
      UNION ALL
      (SELECT DISTINCT i.updated_at, i.id FROM knowledge_shares s
       JOIN knowledge_items i ON i.tenant_id = s.tenant_id AND i.id = s.item_id
       JOIN divisions sd ON sd.tenant_id = s.tenant_id AND sd.id = s.division_id
       WHERE s.tenant_id = @tenant_id
         AND s.division_id = ANY(@share_division_ids::uuid[])
         AND sd.deleted_at IS NULL AND i.deleted_at IS NULL AND i.status = 'published'
         AND i.division_id = coalesce(sqlc.narg(owner_division_id)::uuid, i.division_id)
         AND i.kind = ANY(@kinds::text[])
         AND i.open_comment_count >= @min_open_comments::integer
         AND i.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL AND @hide_archived::boolean))
         AND (CASE @search_mode::text WHEN 'ids' THEN i.id = ANY(@match_ids::uuid[])
                   WHEN 'fts' THEN i.search_vector @@ websearch_to_tsquery('simple', @q::text)
                   ELSE true END)
         AND (i.updated_at, i.id) > (@before_at::timestamptz, @before_id::uuid)
       ORDER BY i.updated_at, i.id LIMIT @row_limit)
      UNION ALL
      (SELECT DISTINCT i.updated_at, i.id FROM knowledge_shares s
       JOIN knowledge_items i ON i.tenant_id = s.tenant_id AND i.id = s.item_id
       JOIN teams st ON st.tenant_id = s.tenant_id AND st.id = s.team_id
       WHERE s.tenant_id = @tenant_id
         AND s.team_id = ANY(@team_ids::uuid[])
         AND st.deleted_at IS NULL AND i.deleted_at IS NULL AND i.status = 'published'
         AND i.division_id = coalesce(sqlc.narg(owner_division_id)::uuid, i.division_id)
         AND i.kind = ANY(@kinds::text[])
         AND i.open_comment_count >= @min_open_comments::integer
         AND i.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL AND @hide_archived::boolean))
         AND (CASE @search_mode::text WHEN 'ids' THEN i.id = ANY(@match_ids::uuid[])
                   WHEN 'fts' THEN i.search_vector @@ websearch_to_tsquery('simple', @q::text)
                   ELSE true END)
         AND (i.updated_at, i.id) > (@before_at::timestamptz, @before_id::uuid)
       ORDER BY i.updated_at, i.id LIMIT @row_limit)
    ) b)
ORDER BY k.updated_at, k.id
LIMIT @row_limit;

-- name: GetKnowledge :one
SELECT k.id, k.division_id, d.name AS division_name, k.author_id, u.display_name AS author_name,
       k.kind, k.title, k.body_markdown, k.version, k.version_offset, k.created_at, k.updated_at,
       k.content_format, v.media_type AS doc_media_type, v.size_bytes AS doc_size_bytes, v.sha256 AS doc_sha256,
       v.extraction_status AS doc_extraction_status, v.reading AS doc_reading,
       v.created_by AS doc_updated_by, v.created_at AS doc_updated_at,
       v.id AS doc_version_id, v.number AS doc_version_number, k.status, k.published_at,
       w.media_type AS work_media_type, w.size_bytes AS work_size_bytes, w.sha256 AS work_sha256,
       w.extraction_status AS work_extraction_status, w.reading AS work_reading,
       w.updated_by AS work_updated_by, w.updated_at AS work_updated_at, w.started_at AS work_started_at,
       e.id AS editor_id, e.display_name AS editor_name, k.open_comment_count
FROM knowledge_items k
JOIN divisions d ON d.tenant_id = k.tenant_id AND d.id = k.division_id
JOIN users u ON u.tenant_id = k.tenant_id AND u.id = k.author_id
LEFT JOIN knowledge_documents kd ON kd.tenant_id = k.tenant_id AND kd.item_id = k.id
LEFT JOIN knowledge_document_versions v ON v.tenant_id = kd.tenant_id AND v.id = kd.current_version_id
LEFT JOIN knowledge_document_working w ON w.tenant_id = k.tenant_id AND w.item_id = k.id
JOIN users e ON e.tenant_id = k.tenant_id AND e.id = coalesce(w.updated_by, v.created_by, k.author_id)
WHERE k.tenant_id = @tenant_id AND k.id = @id AND k.deleted_at IS NULL;

-- name: LockKnowledge :one
SELECT id, division_id, author_id, kind, title, version, status, body_markdown = '' AS body_empty,
       octet_length(body_markdown)::integer AS body_bytes,
       encode(sha256(convert_to(body_markdown, 'UTF8')), 'hex')::text AS body_sha256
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

-- name: CreateKnowledge :one
INSERT INTO knowledge_items (tenant_id, division_id, author_id, kind, title, body_markdown, status, published_at)
VALUES (@tenant_id, @division_id, @author_id, @kind, @title, @body_markdown, @status,
        CASE WHEN @status::text = 'published' THEN now() END)
RETURNING id;

-- name: UpdateKnowledge :one
UPDATE knowledge_items
SET kind = coalesce(sqlc.narg(kind)::text, kind),
    title = coalesce(sqlc.narg(title)::text, title),
    body_markdown = coalesce(sqlc.narg(body_markdown)::text, body_markdown),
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
       coalesce(w.media_type, v.media_type)::text AS media_type,
       coalesce(w.size_bytes, v.size_bytes)::bigint AS size_bytes,
       coalesce(w.object_key, v.object_key)::text AS object_key
FROM knowledge_items k
LEFT JOIN knowledge_documents kd ON kd.tenant_id = k.tenant_id AND kd.item_id = k.id
LEFT JOIN knowledge_document_versions v ON v.tenant_id = kd.tenant_id AND v.id = kd.current_version_id
LEFT JOIN knowledge_document_working w ON w.tenant_id = k.tenant_id AND w.item_id = k.id
WHERE k.tenant_id = @tenant_id AND k.id = @item_id AND k.deleted_at IS NULL
  AND coalesce(w.id, v.id) IS NOT NULL;

-- name: GetKnowledgeDocumentMediaHead :one
SELECT coalesce(w.id, v.id)::uuid AS version_id, coalesce(w.size_bytes, v.size_bytes)::bigint AS size_bytes,
       coalesce(w.sha256, v.sha256)::bytea AS sha256, coalesce(w.object_key, v.object_key)::text AS object_key,
       coalesce(coalesce(w.reading, v.reading) -> 'blocks' @> jsonb_build_array(jsonb_build_object(
           'type', 'image', 'image', jsonb_build_object('name', @name::text))), false)::boolean AS referenced
FROM knowledge_items k
LEFT JOIN knowledge_documents kd ON kd.tenant_id = k.tenant_id AND kd.item_id = k.id
LEFT JOIN knowledge_document_versions v ON v.tenant_id = kd.tenant_id AND v.id = kd.current_version_id
LEFT JOIN knowledge_document_working w ON w.tenant_id = k.tenant_id AND w.item_id = k.id
WHERE k.tenant_id = @tenant_id AND k.id = @item_id AND k.deleted_at IS NULL
  AND coalesce(w.id, v.id) IS NOT NULL
  AND coalesce(w.extraction_status, v.extraction_status) <> 'failed';

-- name: GetKnowledgeDocumentMeta :one
SELECT v.id AS version_id, v.number AS version_number, v.media_type, v.size_bytes,
       encode(v.sha256, 'hex')::text AS sha256_hex, v.extraction_status
FROM knowledge_documents kd
JOIN knowledge_document_versions v ON v.tenant_id = kd.tenant_id AND v.id = kd.current_version_id
WHERE kd.tenant_id = @tenant_id AND kd.item_id = @item_id;

-- name: InsertKnowledgeDocumentVersion :one
INSERT INTO knowledge_document_versions (tenant_id, id, item_id, number, object_key, media_type, size_bytes, sha256,
                                         extraction_status, reading, document_text, restored_from_version_id,
                                         created_by, name, comments, open_comment_count)
VALUES (@tenant_id, @id, @item_id,
        (SELECT coalesce(max(e.number), 0) + 1 FROM knowledge_document_versions e
         WHERE e.tenant_id = @tenant_id AND e.item_id = @item_id),
        @object_key, @media_type, @size_bytes, @sha256, @extraction_status, sqlc.narg(reading)::jsonb,
        @document_text, sqlc.narg(restored_from_version_id)::uuid, @created_by, sqlc.narg(name)::text,
        sqlc.narg(comments)::jsonb, @open_comment_count)
RETURNING number, created_at;

-- name: SetKnowledgeDocumentCurrentVersion :exec
INSERT INTO knowledge_documents (tenant_id, item_id, current_version_id, updated_by)
VALUES (@tenant_id, @item_id, @version_id, @updated_by)
ON CONFLICT (tenant_id, item_id) DO UPDATE
SET current_version_id = EXCLUDED.current_version_id, updated_by = EXCLUDED.updated_by;

-- name: ListKnowledgeDocumentVersions :many
SELECT v.id, v.number, v.created_at, v.created_by, u.display_name AS created_by_name, v.size_bytes, v.media_type,
       v.sha256, v.extraction_status, r.number AS restored_from_number,
       (v.id = kd.current_version_id)::boolean AS is_current, v.name
FROM knowledge_document_versions v
JOIN users u ON u.tenant_id = v.tenant_id AND u.id = v.created_by
LEFT JOIN knowledge_document_versions r ON r.tenant_id = v.tenant_id AND r.id = v.restored_from_version_id
LEFT JOIN knowledge_documents kd ON kd.tenant_id = v.tenant_id AND kd.item_id = v.item_id
WHERE v.tenant_id = @tenant_id AND v.item_id = @item_id AND v.number < @before_number::integer
  AND (v.name IS NOT NULL) >= @named_only::boolean
ORDER BY v.number DESC
LIMIT @row_limit;

-- name: ListKnowledgeDocumentVersionsAfter :many
SELECT v.id, v.number, v.created_at, v.created_by, u.display_name AS created_by_name, v.size_bytes, v.media_type,
       v.sha256, v.extraction_status, r.number AS restored_from_number,
       (v.id = kd.current_version_id)::boolean AS is_current, v.name
FROM knowledge_document_versions v
JOIN users u ON u.tenant_id = v.tenant_id AND u.id = v.created_by
LEFT JOIN knowledge_document_versions r ON r.tenant_id = v.tenant_id AND r.id = v.restored_from_version_id
LEFT JOIN knowledge_documents kd ON kd.tenant_id = v.tenant_id AND kd.item_id = v.item_id
WHERE v.tenant_id = @tenant_id AND v.item_id = @item_id AND v.number > @after_number::integer
  AND (v.name IS NOT NULL) >= @named_only::boolean
ORDER BY v.number
LIMIT @row_limit;

-- name: GetKnowledgeDocumentVersion :one
SELECT v.id, v.number, v.created_at, v.created_by, u.display_name AS created_by_name, v.size_bytes, v.media_type,
       v.sha256, v.extraction_status, r.number AS restored_from_number,
       (v.id = kd.current_version_id)::boolean AS is_current, v.reading, v.object_key, v.name
FROM knowledge_document_versions v
JOIN users u ON u.tenant_id = v.tenant_id AND u.id = v.created_by
LEFT JOIN knowledge_document_versions r ON r.tenant_id = v.tenant_id AND r.id = v.restored_from_version_id
LEFT JOIN knowledge_documents kd ON kd.tenant_id = v.tenant_id AND kd.item_id = v.item_id
WHERE v.tenant_id = @tenant_id AND v.item_id = @item_id AND v.id = @id;

-- name: GetKnowledgeDocumentVersionSource :one
SELECT id, number, object_key, media_type, size_bytes, sha256, extraction_status, reading, document_text,
       comments, open_comment_count
FROM knowledge_document_versions
WHERE tenant_id = @tenant_id AND item_id = @item_id AND id = @id;

-- name: GetKnowledgeDocumentVersionMediaHead :one
SELECT v.size_bytes, v.object_key,
       coalesce(v.reading -> 'blocks' @> jsonb_build_array(jsonb_build_object(
           'type', 'image', 'image', jsonb_build_object('name', @name::text))), false)::boolean AS referenced
FROM knowledge_document_versions v
WHERE v.tenant_id = @tenant_id AND v.item_id = @item_id AND v.id = @id
  AND v.extraction_status <> 'failed';

-- name: ExistingKnowledgeDocumentVersionIDs :many
SELECT id
FROM knowledge_document_versions
WHERE tenant_id = @tenant_id AND id = ANY(@ids::uuid[]);

-- name: ExistingKnowledgeWorkingIDs :many
SELECT id
FROM knowledge_document_working
WHERE tenant_id = @tenant_id AND id = ANY(@ids::uuid[]);

-- name: SetKnowledgeDocumentText :one
UPDATE knowledge_items
SET content_format = 'docx', document_text = @document_text, open_comment_count = @open_comment_count, version = version + 1,
    version_offset = CASE WHEN version = 1 AND @first_document::boolean THEN 1 ELSE version_offset END
WHERE tenant_id = @tenant_id AND id = @id AND version = @version AND deleted_at IS NULL
RETURNING version;

-- name: GetKnowledgeWorking :one
SELECT id, object_key, media_type, size_bytes, sha256, extraction_status, reading, document_text,
       started_at, updated_by, updated_at, encode(sha256, 'hex')::text AS sha256_hex, comments, open_comment_count
FROM knowledge_document_working
WHERE tenant_id = @tenant_id AND item_id = @item_id
FOR UPDATE;

-- name: UpsertKnowledgeWorking :exec
INSERT INTO knowledge_document_working (tenant_id, item_id, id, object_key, media_type, size_bytes, sha256,
                                        extraction_status, reading, document_text, updated_by, comments,
                                        open_comment_count)
VALUES (@tenant_id, @item_id, @id, @object_key, @media_type, @size_bytes, @sha256, @extraction_status,
        sqlc.narg(reading)::jsonb, @document_text, @updated_by, sqlc.narg(comments)::jsonb, @open_comment_count)
ON CONFLICT (tenant_id, item_id) DO UPDATE
SET id = EXCLUDED.id, object_key = EXCLUDED.object_key, media_type = EXCLUDED.media_type,
    size_bytes = EXCLUDED.size_bytes, sha256 = EXCLUDED.sha256, extraction_status = EXCLUDED.extraction_status,
    reading = EXCLUDED.reading, document_text = EXCLUDED.document_text, updated_by = EXCLUDED.updated_by,
    comments = EXCLUDED.comments, open_comment_count = EXCLUDED.open_comment_count, updated_at = now();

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
  AND k.body_markdown = '' AND k.deleted_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM knowledge_documents kd WHERE kd.tenant_id = k.tenant_id AND kd.item_id = k.id)
  AND NOT EXISTS (SELECT 1 FROM knowledge_document_working w WHERE w.tenant_id = k.tenant_id AND w.item_id = k.id)
  AND NOT EXISTS (SELECT 1 FROM knowledge_links l WHERE l.tenant_id = k.tenant_id AND l.knowledge_id = k.id)
  AND NOT EXISTS (SELECT 1 FROM template_task_knowledge_links tl WHERE tl.tenant_id = k.tenant_id AND tl.knowledge_id = k.id)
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
       k.kind, k.title, k.version, k.version_offset, k.created_at, k.updated_at, k.content_format, k.status,
       k.open_comment_count
FROM knowledge_items k
JOIN divisions d ON d.tenant_id = k.tenant_id AND d.id = k.division_id
JOIN users u ON u.tenant_id = k.tenant_id AND u.id = k.author_id
WHERE k.tenant_id = @tenant_id AND k.id = ANY(@ids::uuid[]) AND k.deleted_at IS NULL;

-- name: KnowledgeCallerLocale :one
SELECT locale, locale_follow_browser
FROM users
WHERE tenant_id = @tenant_id AND id = @id;

-- name: KnowledgeCommentSource :one
SELECT coalesce(w.id, v.id)::uuid AS source_id
FROM knowledge_items k
LEFT JOIN knowledge_documents kd ON kd.tenant_id = k.tenant_id AND kd.item_id = k.id
LEFT JOIN knowledge_document_versions v ON v.tenant_id = kd.tenant_id AND v.id = kd.current_version_id
LEFT JOIN knowledge_document_working w ON w.tenant_id = k.tenant_id AND w.item_id = k.id
WHERE k.tenant_id = @tenant_id AND k.id = @item_id AND k.deleted_at IS NULL
  AND coalesce(w.id, v.id) IS NOT NULL;

-- name: ListKnowledgeComments :many
SELECT e.ord::integer AS ord, e.c::jsonb AS comment
FROM (SELECT w.comments FROM knowledge_document_working w
      WHERE w.tenant_id = @tenant_id AND w.item_id = @item_id AND w.id = @source_id
      UNION ALL
      SELECT v.comments FROM knowledge_document_versions v
      WHERE v.tenant_id = @tenant_id AND v.item_id = @item_id AND v.id = @source_id) s
CROSS JOIN LATERAL jsonb_array_elements(coalesce(s.comments, '[]'::jsonb)) WITH ORDINALITY AS e(c, ord)
WHERE e.ord > @after_ord::integer
  AND (e.c ->> 'resolved') = ANY(@resolved_values::text[])
ORDER BY e.ord
LIMIT @row_limit;

-- name: ListKnowledgeCommentsBefore :many
SELECT e.ord::integer AS ord, e.c::jsonb AS comment
FROM (SELECT w.comments FROM knowledge_document_working w
      WHERE w.tenant_id = @tenant_id AND w.item_id = @item_id AND w.id = @source_id
      UNION ALL
      SELECT v.comments FROM knowledge_document_versions v
      WHERE v.tenant_id = @tenant_id AND v.item_id = @item_id AND v.id = @source_id) s
CROSS JOIN LATERAL jsonb_array_elements(coalesce(s.comments, '[]'::jsonb)) WITH ORDINALITY AS e(c, ord)
WHERE e.ord < @before_ord::integer
  AND (e.c ->> 'resolved') = ANY(@resolved_values::text[])
ORDER BY e.ord DESC
LIMIT @row_limit;
