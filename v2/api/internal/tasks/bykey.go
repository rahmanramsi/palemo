package tasks

import (
	"context"
	"errors"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/tasknum"
)

func (s *Service) GetByKey(ctx context.Context, divisionID uuid.UUID, key string) (Task, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Task{}, err
	}
	sc, ok := authz.ScopeFrom(ctx)
	if !ok || sc.DivisionID != divisionID {
		return Task{}, apperr.ErrNotFound
	}
	prefix, number, ok := tasknum.ParseKey(key)
	if !ok {
		return Task{}, apperr.ErrNotFound
	}
	var id uuid.UUID
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		r, err := q.New(tx).TaskKeyInDivision(ctx, q.TaskKeyInDivisionParams{TaskPrefix: prefix, Number: number,
			TenantID: p.TenantID, DivisionID: divisionID})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if !r.PrefixMatch || r.TaskID == uuid.Nil() {
			return apperr.ErrNotFound
		}
		id = r.TaskID
		return nil
	})
	if err != nil {
		return Task{}, err
	}
	t, err := s.Get(ctx, id)
	if errors.Is(err, apperr.ErrForbidden) {
		return Task{}, apperr.ErrNotFound
	}
	return t, err
}
