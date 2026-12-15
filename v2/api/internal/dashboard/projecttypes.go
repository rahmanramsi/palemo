package dashboard

import (
	"context"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/intconv"
)

func (s *Service) ProjectTypes(ctx context.Context, qText string, limit int) ([]string, error) {
	ci, err := s.info(ctx)
	if err != nil {
		return nil, err
	}
	restricted, ids := filterArgs(authz.ReadableDivisions(ci.p))
	var out []string
	err = s.inTx(ctx, func(tx pgx.Tx) error {
		out, err = q.New(tx).ListProjectTypes(ctx, q.ListProjectTypesParams{TenantID: ci.p.TenantID,
			Restricted: restricted, DivisionIds: ids, Q: qText, RowLimit: intconv.SaturateInt32(limit)})
		return err
	})
	if out == nil {
		out = []string{}
	}
	return out, err
}
