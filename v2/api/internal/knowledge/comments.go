package knowledge

import (
	"context"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/pagination"
)

const (
	CommentsOpen     = "open"
	CommentsResolved = "resolved"
)

func (s *Service) ListComments(ctx context.Context, id uuid.UUID, status string, cursor *string, limit int) (pagination.Page[Comment], error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return pagination.Page[Comment]{}, err
	}
	var out pagination.Page[Comment]
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		res, err := s.readAccess(ctx, qq, p, id)
		if err != nil {
			return err
		}
		out, err = listItemComments(ctx, qq, p, res, id, status, cursor, limit)
		return err
	})
	return out, err
}
