-- name: InsertKpiCheckinFeedback :one
INSERT INTO kpi_checkin_feedback (tenant_id, kpi_id, checkin_id, kind, note, created_by)
VALUES (@tenant_id, @kpi_id, @checkin_id, @kind, sqlc.narg(note)::text, @created_by)
RETURNING id, created_at;

-- name: CountKpiCheckinFeedback :one
SELECT count(*)::integer
FROM kpi_checkin_feedback
WHERE tenant_id = @tenant_id AND checkin_id = @checkin_id;

-- name: ListKpiCheckinFeedback :many
SELECT f.id, f.checkin_id, f.kind, f.note, f.created_by, u.display_name AS creator_name, f.created_at
FROM kpi_checkin_feedback f
LEFT JOIN users u ON u.tenant_id = f.tenant_id AND u.id = f.created_by
WHERE f.tenant_id = @tenant_id AND f.checkin_id = @checkin_id
ORDER BY f.created_at DESC, f.id DESC
LIMIT @row_limit;

-- name: CountKpiCheckinEvidenceLive :one
SELECT count(*)::integer
FROM kpi_checkin_evidence e
LEFT JOIN stored_files f ON f.tenant_id = e.tenant_id AND f.id = e.file_id
WHERE e.tenant_id = @tenant_id AND e.checkin_id = @checkin_id AND f.deleted_at IS NULL;

-- name: SetKpiEvidenceRequired :exec
UPDATE kpis
SET evidence_required = @evidence_required
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL;
