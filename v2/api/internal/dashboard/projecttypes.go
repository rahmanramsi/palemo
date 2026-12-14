package dashboard

import (
	"context"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
)

// ProjectTypes lists distinct project types (listProjectTypes: the filter
// values of getDashboardDurations and the project type suggestions): types
// of the projects the caller can read (authz.ReadableDivisions, as GET
// /projects) plus the project_type of the tenant's templates. q is already trimmed and lower-cased ("" = all);
// limit is 1..100. One bounded query (projects_type_idx). Owner: integrate.
func (s *Service) ProjectTypes(ctx context.Context, qText string, limit int) ([]string, error) {
	ci, err := s.info(ctx)
	if err != nil {
		return nil, err
	}
	restricted, ids := filterArgs(authz.ReadableDivisions(ci.p))
	var out []string
	err = s.inTx(ctx, func(tx pgx.Tx) error {
		out, err = q.New(tx).ListProjectTypes(ctx, q.ListProjectTypesParams{TenantID: ci.p.TenantID,
			Restricted: restricted, DivisionIds: ids, Q: qText, RowLimit: int32(limit)}) //nolint:gosec // 1..100 (pagination.PageSize)
		return err
	})
	if out == nil {
		out = []string{}
	}
	return out, err
}
