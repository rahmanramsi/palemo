package auditview

import (
	"context"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/audit"
	"github.com/palemo/palemo/api/internal/authz"
)

const sqlDraftsOfOthers = `
SELECT id FROM knowledge_items
WHERE tenant_id = $1 AND id = ANY($2::uuid[]) AND status = 'draft' AND author_id <> $3`

func draftsOfOthers(ctx context.Context, tx pgx.Tx, p authz.Principal, ids []uuid.UUID) (map[uuid.UUID]bool, error) {
	if len(ids) == 0 {
		return nil, nil
	}
	rows, err := tx.Query(ctx, sqlDraftsOfOthers, p.TenantID, ids, p.UserID)
	if err != nil {
		return nil, err
	}
	found, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return nil, err
	}
	out := make(map[uuid.UUID]bool, len(found))
	for _, id := range found {
		out[id] = true
	}
	return out, nil
}

func hideDraftTitle(p authz.Principal, e *Event, drafts map[uuid.UUID]bool) {
	if e.EntityType != audit.EntityKnowledgeItem || e.EntityID == nil {
		return
	}
	wroteIt := e.ActorID != nil && *e.ActorID == p.UserID
	for _, state := range []map[string]any{e.Before, e.After} {
		if drafts[*e.EntityID] || !wroteIt && state["status"] == "draft" {
			delete(state, "title")
		}
	}
}
