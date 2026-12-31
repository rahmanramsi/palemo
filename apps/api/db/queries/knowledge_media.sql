-- name: GetKnowledgeContentHead :one
SELECT k.version,
       (w.id IS NOT NULL)::boolean AS from_working,
       coalesce(w.size_bytes, v.size_bytes)::bigint AS size_bytes,
       coalesce(w.object_key, v.object_key)::text AS object_key,
       v.id AS version_id, v.number AS version_number, v.original_version_id, v.original_media_type,
       v.original_size_bytes, v.original_sha256, v.conversion_losses
FROM knowledge_items k
LEFT JOIN knowledge_documents kd ON kd.tenant_id = k.tenant_id AND kd.item_id = k.id
LEFT JOIN knowledge_document_versions v ON v.tenant_id = kd.tenant_id AND v.id = kd.current_version_id
LEFT JOIN knowledge_document_working w ON w.tenant_id = k.tenant_id AND w.item_id = k.id
WHERE k.tenant_id = @tenant_id AND k.id = @item_id AND k.deleted_at IS NULL
  AND coalesce(w.id, v.id) IS NOT NULL;

-- name: GetKnowledgeVersionContentHead :one
SELECT k.title, k.version, v.id AS version_id, v.number AS version_number, v.size_bytes, v.object_key,
       v.original_version_id, v.original_media_type, v.original_size_bytes, v.original_sha256, v.conversion_losses
FROM knowledge_items k
JOIN knowledge_document_versions v ON v.tenant_id = k.tenant_id AND v.item_id = k.id AND v.id = @version_id
WHERE k.tenant_id = @tenant_id AND k.id = @item_id AND k.deleted_at IS NULL;

-- name: SetKnowledgeDocumentText :one
UPDATE knowledge_items k
SET document_text = @document_text, version = k.version + 1,
    open_comment_count = (SELECT count(*) FROM knowledge_document_comments c
                          WHERE c.tenant_id = @tenant_id AND c.item_id = @id AND c.parent_id IS NULL AND c.resolved_at IS NULL)::integer,
    version_offset = CASE WHEN k.version = 1 AND @first_document::boolean THEN 1 ELSE k.version_offset END
WHERE k.tenant_id = @tenant_id AND k.id = @id AND k.version = @version AND k.deleted_at IS NULL
RETURNING k.version;

-- name: InsertKnowledgeMedia :execrows
INSERT INTO knowledge_document_media (tenant_id, item_id, id, name, object_key, media_type, size_bytes, sha256, created_by)
SELECT @tenant_id::uuid, @item_id::uuid, m.id, m.name, m.object_key, m.media_type, m.size_bytes, m.sha256, @created_by::uuid
FROM (SELECT unnest(@ids::uuid[]) AS id, unnest(@names::text[]) AS name, unnest(@object_keys::text[]) AS object_key,
             unnest(@media_types::text[]) AS media_type, unnest(@sizes::bigint[]) AS size_bytes,
             unnest(@sha256s::bytea[]) AS sha256) m
ON CONFLICT ON CONSTRAINT knowledge_document_media_name_key DO NOTHING;

-- name: GetKnowledgeMedia :one
SELECT id, name, object_key, media_type, size_bytes
FROM knowledge_document_media
WHERE tenant_id = @tenant_id AND item_id = @item_id AND name = @name;

-- name: ListKnowledgeMediaByNames :many
SELECT id, name, object_key, media_type, size_bytes
FROM knowledge_document_media
WHERE tenant_id = @tenant_id AND item_id = @item_id AND name = ANY(@names::text[])
ORDER BY name
LIMIT 1000;

-- name: KnowledgeMediaUsage :one
SELECT count(*)::integer AS picture_count, coalesce(sum(size_bytes), 0)::bigint AS total_bytes
FROM knowledge_document_media
WHERE tenant_id = @tenant_id AND item_id = @item_id;

-- name: ExistingKnowledgeMediaIDs :many
SELECT id
FROM knowledge_document_media
WHERE tenant_id = @tenant_id AND id = ANY(@ids::uuid[]);

-- name: KnowledgeShownCommentGroups :one
SELECT coalesce(CASE WHEN w.id IS NULL THEN v.comment_group_ids ELSE w.comment_group_ids END, '{}')::text[] AS group_ids
FROM knowledge_items k
LEFT JOIN knowledge_documents kd ON kd.tenant_id = k.tenant_id AND kd.item_id = k.id
LEFT JOIN knowledge_document_versions v ON v.tenant_id = kd.tenant_id AND v.id = kd.current_version_id
LEFT JOIN knowledge_document_working w ON w.tenant_id = k.tenant_id AND w.item_id = k.id
WHERE k.tenant_id = @tenant_id AND k.id = @item_id AND k.deleted_at IS NULL;

-- name: ListKnowledgeItemComments :many
SELECT c.id, c.parent_id, c.group_id, c.anchor_text, c.author_id, coalesce(u.display_name, c.author_name, '')::text AS author_name,
       c.body, c.created_at, c.edited_at, c.version,
       (coalesce(p.resolved_at, c.resolved_at) IS NOT NULL)::boolean AS resolved,
       (coalesce(p.passage, c.passage) IS NULL
        AND coalesce(coalesce(p.group_id, c.group_id) <> ALL(@shown_group_ids::text[]), true))::boolean AS detached,
       c.passage,
       (c.parent_id IS NULL AND EXISTS (
           SELECT 1 FROM knowledge_document_comments r
           WHERE r.tenant_id = c.tenant_id AND r.item_id = c.item_id AND r.parent_id = c.id
             AND r.author_id IS DISTINCT FROM c.author_id))::boolean AS answered_by_others
FROM knowledge_document_comments c
LEFT JOIN knowledge_document_comments p ON p.tenant_id = c.tenant_id AND p.item_id = c.item_id AND p.id = c.parent_id
LEFT JOIN users u ON u.tenant_id = c.tenant_id AND u.id = c.author_id
WHERE c.tenant_id = @tenant_id AND c.item_id = @item_id
  AND (coalesce(p.resolved_at, c.resolved_at) IS NOT NULL) = ANY(@resolved_values::boolean[])
  AND (c.created_at, c.id) > (@after_at::timestamptz, @after_id::uuid)
ORDER BY c.created_at, c.id
LIMIT @row_limit;

-- name: ListKnowledgeItemCommentsBefore :many
SELECT c.id, c.parent_id, c.group_id, c.anchor_text, c.author_id, coalesce(u.display_name, c.author_name, '')::text AS author_name,
       c.body, c.created_at, c.edited_at, c.version,
       (coalesce(p.resolved_at, c.resolved_at) IS NOT NULL)::boolean AS resolved,
       (coalesce(p.passage, c.passage) IS NULL
        AND coalesce(coalesce(p.group_id, c.group_id) <> ALL(@shown_group_ids::text[]), true))::boolean AS detached,
       c.passage,
       (c.parent_id IS NULL AND EXISTS (
           SELECT 1 FROM knowledge_document_comments r
           WHERE r.tenant_id = c.tenant_id AND r.item_id = c.item_id AND r.parent_id = c.id
             AND r.author_id IS DISTINCT FROM c.author_id))::boolean AS answered_by_others
FROM knowledge_document_comments c
LEFT JOIN knowledge_document_comments p ON p.tenant_id = c.tenant_id AND p.item_id = c.item_id AND p.id = c.parent_id
LEFT JOIN users u ON u.tenant_id = c.tenant_id AND u.id = c.author_id
WHERE c.tenant_id = @tenant_id AND c.item_id = @item_id
  AND (coalesce(p.resolved_at, c.resolved_at) IS NOT NULL) = ANY(@resolved_values::boolean[])
  AND (c.created_at, c.id) < (@before_at::timestamptz, @before_id::uuid)
ORDER BY c.created_at DESC, c.id DESC
LIMIT @row_limit;

-- name: GetKnowledgeItemComment :one
SELECT c.id, c.parent_id, c.group_id, c.anchor_text, c.author_id, coalesce(u.display_name, c.author_name, '')::text AS author_name,
       c.body, c.created_at, c.edited_at, c.version,
       (coalesce(p.resolved_at, c.resolved_at) IS NOT NULL)::boolean AS resolved,
       (coalesce(p.passage, c.passage) IS NULL
        AND coalesce(coalesce(p.group_id, c.group_id) <> ALL(@shown_group_ids::text[]), true))::boolean AS detached,
       c.passage,
       (c.parent_id IS NULL AND EXISTS (
           SELECT 1 FROM knowledge_document_comments r
           WHERE r.tenant_id = c.tenant_id AND r.item_id = c.item_id AND r.parent_id = c.id
             AND r.author_id IS DISTINCT FROM c.author_id))::boolean AS answered_by_others
FROM knowledge_document_comments c
LEFT JOIN knowledge_document_comments p ON p.tenant_id = c.tenant_id AND p.item_id = c.item_id AND p.id = c.parent_id
LEFT JOIN users u ON u.tenant_id = c.tenant_id AND u.id = c.author_id
WHERE c.tenant_id = @tenant_id AND c.item_id = @item_id AND c.id = @id;

-- name: LockKnowledgeItemComment :one
SELECT id, parent_id, group_id, author_id, version, resolved_at
FROM knowledge_document_comments
WHERE tenant_id = @tenant_id AND item_id = @item_id AND id = @id
FOR UPDATE;

-- name: CountKnowledgeItemComments :one
SELECT count(*)::integer AS comment_count
FROM knowledge_document_comments
WHERE tenant_id = @tenant_id AND item_id = @item_id;

-- name: InsertKnowledgeCommentThread :execrows
INSERT INTO knowledge_document_comments (tenant_id, item_id, id, group_id, anchor_text, author_id, body, passage)
VALUES (@tenant_id, @item_id, @id, @group_id::text, sqlc.narg(anchor_text)::text, @author_id::uuid, @body, sqlc.narg(passage)::jsonb)
ON CONFLICT (tenant_id, item_id, group_id) WHERE group_id IS NOT NULL DO NOTHING;

-- name: InsertKnowledgeCommentReply :execrows
INSERT INTO knowledge_document_comments (tenant_id, item_id, id, parent_id, author_id, body)
SELECT p.tenant_id, p.item_id, @id::uuid, p.id, @author_id::uuid, @body::text
FROM knowledge_document_comments p
WHERE p.tenant_id = @tenant_id AND p.item_id = @item_id AND p.id = @parent_id::uuid AND p.parent_id IS NULL;

-- name: InsertImportedKnowledgeComments :execrows
INSERT INTO knowledge_document_comments (tenant_id, item_id, id, parent_id, group_id, anchor_text, author_name, body,
                                         created_at, resolved_at)
SELECT @tenant_id::uuid, @item_id::uuid, i.id, nullif(i.parent_id, '00000000-0000-0000-0000-000000000000'::uuid),
       nullif(i.group_id, ''), nullif(i.anchor_text, ''), i.author_name, i.body, i.created_at,
       CASE WHEN i.resolved THEN now() END
FROM (SELECT unnest(@ids::uuid[]) AS id, unnest(@parent_ids::uuid[]) AS parent_id, unnest(@group_ids::text[]) AS group_id,
             unnest(@anchor_texts::text[]) AS anchor_text, unnest(@author_names::text[]) AS author_name,
             unnest(@bodies::text[]) AS body, unnest(@created_ats::timestamptz[]) AS created_at,
             unnest(@resolved::boolean[]) AS resolved) i;

-- name: SettleKnowledgeCommentPassages :execrows
UPDATE knowledge_document_comments
SET passage = NULL
WHERE tenant_id = @tenant_id AND item_id = @item_id AND passage IS NOT NULL AND group_id = ANY(@group_ids::text[]);

-- name: KnowledgeCommentAnsweredByOthers :one
SELECT EXISTS (SELECT 1 FROM knowledge_document_comments r
               WHERE r.tenant_id = @tenant_id AND r.item_id = @item_id AND r.parent_id = @comment_id::uuid
                 AND r.author_id IS DISTINCT FROM @author_id::uuid)::boolean AS answered;

-- name: ExistingKnowledgeCommentGroups :many
SELECT group_id::text AS group_id
FROM knowledge_document_comments
WHERE tenant_id = @tenant_id AND item_id = @item_id AND group_id = ANY(@group_ids::text[]);

-- name: UpdateKnowledgeCommentText :one
UPDATE knowledge_document_comments
SET body = @body, edited_at = now(), version = version + 1
WHERE tenant_id = @tenant_id AND item_id = @item_id AND id = @id AND author_id = @author_id::uuid AND version = @version
RETURNING version;

-- name: SetKnowledgeCommentResolved :execrows
UPDATE knowledge_document_comments
SET resolved_at = CASE WHEN @resolved::boolean THEN now() END,
    resolved_by = CASE WHEN @resolved::boolean THEN @actor_id::uuid END,
    version = version + 1
WHERE tenant_id = @tenant_id AND item_id = @item_id AND id = @id AND parent_id IS NULL
  AND (resolved_at IS NOT NULL) <> @resolved::boolean;

-- name: DeleteKnowledgeComment :execrows
DELETE FROM knowledge_document_comments
WHERE tenant_id = @tenant_id AND item_id = @item_id AND id = @id;

-- name: RefreshKnowledgeOpenCommentCount :execrows
UPDATE knowledge_items k
SET open_comment_count = n.open
FROM (SELECT count(*)::integer AS open FROM knowledge_document_comments c
      WHERE c.tenant_id = @tenant_id AND c.item_id = @id AND c.parent_id IS NULL AND c.resolved_at IS NULL) n
WHERE k.tenant_id = @tenant_id AND k.id = @id AND k.deleted_at IS NULL AND k.open_comment_count <> n.open;

-- name: ListKnowledgeCommentsForExport :many
SELECT c.id, c.parent_id, c.group_id, c.anchor_text, coalesce(u.display_name, c.author_name, '')::text AS author_name,
       c.body, c.created_at, (coalesce(p.resolved_at, c.resolved_at) IS NOT NULL)::boolean AS resolved, c.passage
FROM knowledge_document_comments c
LEFT JOIN knowledge_document_comments p ON p.tenant_id = c.tenant_id AND p.item_id = c.item_id AND p.id = c.parent_id
LEFT JOIN users u ON u.tenant_id = c.tenant_id AND u.id = c.author_id
WHERE c.tenant_id = @tenant_id AND c.item_id = @item_id
ORDER BY c.created_at, c.id
LIMIT 500;
