package knowledgeref

import (
	"context"
	"errors"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
)

type Ref struct {
	ID    uuid.UUID
	Title string
}

func Readable(ctx context.Context, qq *q.Queries, p authz.Principal, id uuid.UUID) (Ref, error) {
	r, err := qq.KnowledgeReadableRef(ctx, q.KnowledgeReadableRefParams{TenantID: p.TenantID, ID: id,
		Restricted: !p.SeesAllDivisions(), UserID: p.UserID})
	if errors.Is(err, pgx.ErrNoRows) {
		return Ref{}, apperr.ErrNotFound
	}
	if err != nil {
		return Ref{}, err
	}
	return Ref{ID: r.ID, Title: r.Title}, nil
}

func ReadableIDs(ctx context.Context, qq *q.Queries, p authz.Principal, ids []uuid.UUID) (map[uuid.UUID]bool, error) {
	out := map[uuid.UUID]bool{}
	if len(ids) == 0 {
		return out, nil
	}
	found, err := qq.KnowledgeReadableIDs(ctx, q.KnowledgeReadableIDsParams{TenantID: p.TenantID, Ids: ids,
		Restricted: !p.SeesAllDivisions(), UserID: p.UserID})
	for _, id := range found {
		out[id] = true
	}
	return out, err
}
