-- knowledge queries (wave 4). Owner: see handoff. Tenant rules: sqlc.yaml (WHERE tenant_id = $n first, no OR, no block comments).
-- Read predicate (same as authz.Decide ActionKnowledgeRead): owning division readable, author = caller,
-- shared with a readable division, or shared with a (non-deleted) team the caller belongs to. Scoped lists
-- union one keyset-limited branch per predicate (no OR); admins/managers use the tenant-wide list.
-- Filters avoid coalesce(param, column) (misestimated in custom plans -> seq scan + sort): kind is
-- kind = ANY(@kinds) (all kinds when unfiltered), search is a CASE on @search_mode that folds to a
-- constant: '' no search; 'ids' id = ANY(@match_ids) from knowledge_search_ids (GIN, 000012);
-- 'fts' the row filter @@, used only when the candidate cap was reached (dense term).

-- name: ListKnowledgeAll :many
SELECT k.id, k.division_id, d.name AS division_name, k.author_id, u.display_name AS author_name,
       k.kind, k.title, k.version, k.version_offset, k.created_at, k.updated_at, k.content_format
FROM knowledge_items k
JOIN divisions d ON d.tenant_id = k.tenant_id AND d.id = k.division_id
JOIN users u ON u.tenant_id = k.tenant_id AND u.id = k.author_id
WHERE k.tenant_id = @tenant_id
  AND NOT (@hide_archived::boolean AND d.archived_at IS NOT NULL)
  AND k.deleted_at IS NULL
  AND k.kind = ANY(@kinds::text[])
  AND (CASE @search_mode::text WHEN 'ids' THEN k.id = ANY(@match_ids::uuid[])
            WHEN 'fts' THEN k.search_vector @@ websearch_to_tsquery('simple', @q::text)
            ELSE true END)
  AND (k.updated_at, k.id) < (@after_at::timestamptz, @after_id::uuid)
ORDER BY k.updated_at DESC, k.id DESC
LIMIT @row_limit;

-- name: ListKnowledgeAllBefore :many
SELECT k.id, k.division_id, d.name AS division_name, k.author_id, u.display_name AS author_name,
       k.kind, k.title, k.version, k.version_offset, k.created_at, k.updated_at, k.content_format
FROM knowledge_items k
JOIN divisions d ON d.tenant_id = k.tenant_id AND d.id = k.division_id
JOIN users u ON u.tenant_id = k.tenant_id AND u.id = k.author_id
WHERE k.tenant_id = @tenant_id
  AND NOT (@hide_archived::boolean AND d.archived_at IS NOT NULL)
  AND k.deleted_at IS NULL
  AND k.kind = ANY(@kinds::text[])
  AND (CASE @search_mode::text WHEN 'ids' THEN k.id = ANY(@match_ids::uuid[])
            WHEN 'fts' THEN k.search_vector @@ websearch_to_tsquery('simple', @q::text)
            ELSE true END)
  AND (k.updated_at, k.id) > (@before_at::timestamptz, @before_id::uuid)
ORDER BY k.updated_at, k.id
LIMIT @row_limit;

-- name: ListKnowledgeScoped :many
SELECT k.id, k.division_id, d.name AS division_name, k.author_id, u.display_name AS author_name,
       k.kind, k.title, k.version, k.version_offset, k.created_at, k.updated_at, k.content_format
FROM knowledge_items k
JOIN divisions d ON d.tenant_id = k.tenant_id AND d.id = k.division_id
JOIN users u ON u.tenant_id = k.tenant_id AND u.id = k.author_id
WHERE k.tenant_id = @tenant_id
  AND k.deleted_at IS NULL
  AND k.id IN (
    SELECT b.id FROM (
      (SELECT x.updated_at, x.id FROM unnest(@division_ids::uuid[]) AS dv(division_id)
       CROSS JOIN LATERAL (
         SELECT i.updated_at, i.id FROM knowledge_items i
         WHERE i.tenant_id = @tenant_id AND i.division_id = dv.division_id AND i.deleted_at IS NULL
           AND i.kind = ANY(@kinds::text[])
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
         AND sd.deleted_at IS NULL AND i.deleted_at IS NULL
         AND i.division_id = coalesce(sqlc.narg(owner_division_id)::uuid, i.division_id)
         AND i.kind = ANY(@kinds::text[])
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
         AND st.deleted_at IS NULL AND i.deleted_at IS NULL
         AND i.division_id = coalesce(sqlc.narg(owner_division_id)::uuid, i.division_id)
         AND i.kind = ANY(@kinds::text[])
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
       k.kind, k.title, k.version, k.version_offset, k.created_at, k.updated_at, k.content_format
FROM knowledge_items k
JOIN divisions d ON d.tenant_id = k.tenant_id AND d.id = k.division_id
JOIN users u ON u.tenant_id = k.tenant_id AND u.id = k.author_id
WHERE k.tenant_id = @tenant_id
  AND k.deleted_at IS NULL
  AND k.id IN (
    SELECT b.id FROM (
      (SELECT x.updated_at, x.id FROM unnest(@division_ids::uuid[]) AS dv(division_id)
       CROSS JOIN LATERAL (
         SELECT i.updated_at, i.id FROM knowledge_items i
         WHERE i.tenant_id = @tenant_id AND i.division_id = dv.division_id AND i.deleted_at IS NULL
           AND i.kind = ANY(@kinds::text[])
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
         AND sd.deleted_at IS NULL AND i.deleted_at IS NULL
         AND i.division_id = coalesce(sqlc.narg(owner_division_id)::uuid, i.division_id)
         AND i.kind = ANY(@kinds::text[])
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
         AND st.deleted_at IS NULL AND i.deleted_at IS NULL
         AND i.division_id = coalesce(sqlc.narg(owner_division_id)::uuid, i.division_id)
         AND i.kind = ANY(@kinds::text[])
         AND i.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL AND @hide_archived::boolean))
         AND (CASE @search_mode::text WHEN 'ids' THEN i.id = ANY(@match_ids::uuid[])
                   WHEN 'fts' THEN i.search_vector @@ websearch_to_tsquery('simple', @q::text)
                   ELSE true END)
         AND (i.updated_at, i.id) > (@before_at::timestamptz, @before_id::uuid)
       ORDER BY i.updated_at, i.id LIMIT @row_limit)
    ) b)
ORDER BY k.updated_at, k.id
LIMIT @row_limit;

-- Detail with the document metadata and reading view (never the bytes: kd.content is TOASTed
-- EXTERNAL and not detoasted unless selected).
-- name: GetKnowledge :one
SELECT k.id, k.division_id, d.name AS division_name, k.author_id, u.display_name AS author_name,
       k.kind, k.title, k.body_markdown, k.version, k.version_offset, k.created_at, k.updated_at,
       k.content_format, kd.media_type AS doc_media_type, kd.size_bytes AS doc_size_bytes, kd.sha256 AS doc_sha256,
       kd.extraction_status AS doc_extraction_status, kd.reading AS doc_reading,
       kd.updated_by AS doc_updated_by, kd.updated_at AS doc_updated_at
FROM knowledge_items k
JOIN divisions d ON d.tenant_id = k.tenant_id AND d.id = k.division_id
JOIN users u ON u.tenant_id = k.tenant_id AND u.id = k.author_id
LEFT JOIN knowledge_documents kd ON kd.tenant_id = k.tenant_id AND kd.item_id = k.id
WHERE k.tenant_id = @tenant_id AND k.id = @id AND k.deleted_at IS NULL;

-- name: LockKnowledge :one
SELECT id, division_id, author_id, kind, title, version,
       octet_length(body_markdown)::integer AS body_bytes,
       encode(sha256(convert_to(body_markdown, 'UTF8')), 'hex')::text AS body_sha256
FROM knowledge_items
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL
FOR UPDATE;

-- Shares of one item (≤ 50 by the app; LIMIT is a backstop). Deleted targets neither show nor grant access.
-- name: ListKnowledgeShares :many
SELECT s.division_id, s.team_id, coalesce(d.name, t.name, '')::text AS name
FROM knowledge_shares s
LEFT JOIN divisions d ON d.tenant_id = s.tenant_id AND d.id = s.division_id
LEFT JOIN teams t ON t.tenant_id = s.tenant_id AND t.id = s.team_id
WHERE s.tenant_id = @tenant_id AND s.item_id = @item_id
  AND coalesce(d.deleted_at, t.deleted_at) IS NULL
ORDER BY s.created_at, s.id
LIMIT 100;

-- shares_count of one list page: ONE grouped count over the page's ids (<= 101), same deleted-target
-- rule as ListKnowledgeShares. Index knowledge_shares_item_idx (000014).
-- name: KnowledgeShareCounts :many
SELECT s.item_id, count(*)::integer AS shares_count
FROM knowledge_shares s
LEFT JOIN divisions d ON d.tenant_id = s.tenant_id AND d.id = s.division_id
LEFT JOIN teams t ON t.tenant_id = s.tenant_id AND t.id = s.team_id
WHERE s.tenant_id = @tenant_id AND s.item_id = ANY(@item_ids::uuid[])
  AND coalesce(d.deleted_at, t.deleted_at) IS NULL
GROUP BY s.item_id;

-- Teams the caller belongs to (team shares). Bounded backstop.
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
INSERT INTO knowledge_items (tenant_id, division_id, author_id, kind, title, body_markdown)
VALUES (@tenant_id, @division_id, @author_id, @kind, @title, @body_markdown)
RETURNING id;

-- name: UpdateKnowledge :one
UPDATE knowledge_items
SET kind = coalesce(sqlc.narg(kind)::text, kind),
    title = coalesce(sqlc.narg(title)::text, title),
    body_markdown = coalesce(sqlc.narg(body_markdown)::text, body_markdown),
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

-- Candidate ids for a search (GIN index via the owner-side function, 000012); tenant from the
-- RLS setting inside the function, and the tenants row scopes the call. At most @cap ids.
-- name: KnowledgeSearchIDs :one
SELECT knowledge_search_ids(@q::text, @cap::integer)::uuid[] AS ids
FROM tenants
WHERE id = @tenant_id;

-- ---- document (.docx, owner decision 2026-12-13 #3; migration 000030) ----------------------

-- Access facts of a live item (download authorization before the bytes are read).
-- name: GetKnowledgeAccess :one
SELECT id, division_id, author_id
FROM knowledge_items
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL;

-- Download head: item version (ETag), title (file name), media type, size and
-- digest of the stored document (never the bytes); no row → 404.
-- name: GetKnowledgeDocumentHead :one
SELECT k.title, k.version, kd.media_type, kd.size_bytes, kd.sha256
FROM knowledge_documents kd
JOIN knowledge_items k ON k.tenant_id = kd.tenant_id AND k.id = kd.item_id
WHERE kd.tenant_id = @tenant_id AND kd.item_id = @item_id AND k.deleted_at IS NULL;

-- One slice of the stored bytes (offset is 1-based), streamed in chunks so a
-- download never holds the whole document. Pinned to the digest read by
-- GetKnowledgeDocumentHead: no row → the document was replaced or deleted
-- meanwhile (the download is aborted). content is STORAGE EXTERNAL, so only
-- the TOAST chunks of the slice are read.
-- name: GetKnowledgeDocumentChunk :one
SELECT substring(content FROM @start::int FOR @length::int)::bytea AS chunk
FROM knowledge_documents
WHERE tenant_id = @tenant_id AND item_id = @item_id AND sha256 = @sha256;

-- Picture head (getKnowledgeDocumentMedia): size and digest of the stored document of a live
-- item, and whether its reading view has an image block with this file name (only pictures the
-- document references and extraction accepted are served). No row → 404.
-- name: GetKnowledgeDocumentMediaHead :one
SELECT kd.size_bytes, kd.sha256,
       coalesce(kd.reading -> 'blocks' @> jsonb_build_array(jsonb_build_object(
           'type', 'image', 'image', jsonb_build_object('name', @name::text))), false)::boolean AS referenced
FROM knowledge_documents kd
JOIN knowledge_items k ON k.tenant_id = kd.tenant_id AND k.id = kd.item_id
WHERE kd.tenant_id = @tenant_id AND kd.item_id = @item_id AND k.deleted_at IS NULL
  AND kd.extraction_status <> 'failed';

-- Audit "before" of a document replacement (no content).
-- name: GetKnowledgeDocumentMeta :one
SELECT media_type, size_bytes, encode(sha256, 'hex')::text AS sha256_hex, extraction_status
FROM knowledge_documents
WHERE tenant_id = @tenant_id AND item_id = @item_id;

-- name: UpsertKnowledgeDocument :exec
INSERT INTO knowledge_documents (tenant_id, item_id, media_type, content, size_bytes, sha256,
                                 extraction_status, reading, updated_by)
VALUES (@tenant_id, @item_id, @media_type, @content, @size_bytes, @sha256, @extraction_status,
        sqlc.narg(reading)::jsonb, @updated_by)
ON CONFLICT (tenant_id, item_id) DO UPDATE
SET media_type = EXCLUDED.media_type, content = EXCLUDED.content, size_bytes = EXCLUDED.size_bytes,
    sha256 = EXCLUDED.sha256, extraction_status = EXCLUDED.extraction_status,
    reading = EXCLUDED.reading, updated_by = EXCLUDED.updated_by;

-- Marks the item as docx, stores the extracted search text and bumps the version (one ETag for
-- metadata and document). Caller holds the row lock (LockKnowledge) and checked the version.
-- first_document: the item had no document before this upload; at version 1 that is "create,
-- then first upload", which sets the display offset (display_version stays 1; 000033).
-- name: SetKnowledgeDocumentText :one
UPDATE knowledge_items
SET content_format = 'docx', document_text = @document_text, version = version + 1,
    version_offset = CASE WHEN version = 1 AND @first_document::boolean THEN 1 ELSE version_offset END
WHERE tenant_id = @tenant_id AND id = @id AND version = @version AND deleted_at IS NULL
RETURNING version;
