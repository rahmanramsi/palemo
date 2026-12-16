package knowledgelinks

import (
	"context"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
)

func ReadableRef(ctx context.Context, qq *q.Queries, p authz.Principal, id uuid.UUID) (Ref, error) {
	r, err := readableItem(ctx, qq, p, id)
	return r, notFoundIfNoRows(err)
}

func ReadableIDs(ctx context.Context, qq *q.Queries, p authz.Principal, ids []uuid.UUID) (map[uuid.UUID]bool, error) {
	out := map[uuid.UUID]bool{}
	if len(ids) == 0 {
		return out, nil
	}
	restricted, divisions := readFilter(p)
	found, err := qq.KnowledgeLinkReadableIDs(ctx, q.KnowledgeLinkReadableIDsParams{TenantID: p.TenantID, Ids: ids,
		Restricted: restricted, DivisionIds: divisions, UserID: p.UserID})
	for _, id := range found {
		out[id] = true
	}
	return out, err
}
