-- name: LockKpiCheckinForEvidence :one
SELECT c.id, c.kpi_id, c.period_start
FROM kpi_checkins c
WHERE c.tenant_id = @tenant_id AND c.kpi_id = @kpi_id AND c.id = @id
FOR UPDATE;

-- name: GetKpiCheckinRef :one
SELECT c.id, c.kpi_id, c.period_start
FROM kpi_checkins c
WHERE c.tenant_id = @tenant_id AND c.kpi_id = @kpi_id AND c.id = @id;

-- name: CountKpiCheckinEvidence :one
SELECT count(*)::integer FROM kpi_checkin_evidence
WHERE tenant_id = @tenant_id AND checkin_id = @checkin_id;

-- name: KpiEvidenceLinkExists :one
SELECT EXISTS (SELECT 1 FROM kpi_checkin_evidence e
               WHERE e.tenant_id = @tenant_id AND e.checkin_id = @checkin_id
                 AND (e.url = sqlc.narg(url)::text) IS TRUE)::boolean AS url_taken,
       EXISTS (SELECT 1 FROM kpi_checkin_evidence e
               WHERE e.tenant_id = @tenant_id AND e.checkin_id = @checkin_id
                 AND (e.knowledge_id = sqlc.narg(knowledge_id)::uuid) IS TRUE)::boolean AS knowledge_taken;

-- name: InsertKpiEvidence :one
INSERT INTO kpi_checkin_evidence (tenant_id, kpi_id, checkin_id, kind, file_id, url, title, knowledge_id, created_by)
VALUES (@tenant_id, @kpi_id, @checkin_id, @kind, sqlc.narg(file_id), sqlc.narg(url), sqlc.narg(title), sqlc.narg(knowledge_id), @created_by)
RETURNING id, created_at;

-- name: ListKpiCheckinEvidence :many
SELECT e.id, e.checkin_id, e.kind, e.file_id, e.url, e.title, e.knowledge_id, e.created_by, e.created_at,
       f.display_name AS file_name, f.media_type AS file_media_type, f.size_bytes AS file_size, f.sha256 AS file_sha256,
       f.status AS file_status, (f.deleted_at IS NOT NULL)::boolean AS file_deleted,
       u.display_name AS creator_name
FROM kpi_checkin_evidence e
LEFT JOIN stored_files f ON f.tenant_id = e.tenant_id AND f.id = e.file_id
LEFT JOIN users u ON u.tenant_id = e.tenant_id AND u.id = e.created_by
WHERE e.tenant_id = @tenant_id AND e.checkin_id = @checkin_id
ORDER BY e.created_at, e.id
LIMIT @row_limit;

-- name: GetKpiEvidence :one
SELECT e.id, e.kind, e.file_id, e.url, e.knowledge_id
FROM kpi_checkin_evidence e
WHERE e.tenant_id = @tenant_id AND e.checkin_id = @checkin_id AND e.id = @id;

-- name: DeleteKpiEvidence :exec
DELETE FROM kpi_checkin_evidence WHERE tenant_id = @tenant_id AND id = @id;

-- name: GetKpiEvidenceFile :one
SELECT f.object_key, f.size_bytes, f.media_type, f.display_name, f.status
FROM kpi_checkin_evidence e
JOIN stored_files f ON f.tenant_id = e.tenant_id AND f.id = e.file_id
WHERE e.tenant_id = @tenant_id AND e.checkin_id = @checkin_id AND e.id = @id AND f.deleted_at IS NULL;

-- name: KpiEvidenceCounts :many
SELECT e.checkin_id, count(*)::integer AS n
FROM kpi_checkin_evidence e
WHERE e.tenant_id = @tenant_id AND e.checkin_id = ANY(@checkin_ids::uuid[])
GROUP BY e.checkin_id;

-- name: DeleteKpiEvidenceByFile :exec
DELETE FROM kpi_checkin_evidence WHERE tenant_id = @tenant_id AND file_id = @file_id;

-- name: KnowledgeTitlesForEvidence :many
SELECT k.id, k.title
FROM knowledge_items k
WHERE k.tenant_id = @tenant_id AND k.id = ANY(@ids::uuid[]) AND k.deleted_at IS NULL;

-- name: LockClaimableKpiEvidenceFiles :many
SELECT f.id, f.status, f.size_bytes, f.media_type, f.sha256
FROM stored_files f
WHERE f.tenant_id = @tenant_id
  AND f.id = ANY(@ids::uuid[])
  AND f.purpose = 'kpi_evidence'
  AND f.created_by = @created_by::uuid
  AND f.deleted_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM kpi_checkin_evidence e WHERE e.tenant_id = f.tenant_id AND e.file_id = f.id)
FOR UPDATE OF f;

-- name: LockUnclaimedKpiEvidenceFiles :many
SELECT f.id
FROM stored_files f
WHERE f.tenant_id = @tenant_id
  AND f.purpose = 'kpi_evidence'
  AND f.deleted_at IS NULL
  AND f.created_at < @before::timestamptz
  AND NOT EXISTS (SELECT 1 FROM kpi_checkin_evidence e WHERE e.tenant_id = f.tenant_id AND e.file_id = f.id)
LIMIT @row_limit
FOR UPDATE OF f SKIP LOCKED;

-- name: ReleaseUnclaimedKpiEvidenceFiles :execrows
UPDATE stored_files f SET deleted_at = now()
WHERE f.tenant_id = @tenant_id
  AND f.id = ANY(@ids::uuid[])
  AND f.deleted_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM kpi_checkin_evidence e WHERE e.tenant_id = f.tenant_id AND e.file_id = f.id);
