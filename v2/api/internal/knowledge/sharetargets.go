package knowledge

import (
	"context"
	"errors"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/pagination"
)

// MaxTargetQuery bounds listShareTargets q (characters, after trimming).
const MaxTargetQuery = 100

// ShareTarget is one picker entry: names only (contract ShareTarget).
// DivisionID is set for teams.
type ShareTarget struct {
	Type       string
	ID         uuid.UUID
	Name       string
	DivisionID *uuid.UUID
}

// TargetFilter is the validated listShareTargets query. Type is "",
// ShareDivision or ShareTeam; Q is the trimmed word-prefix text or nil.
type TargetFilter struct {
	Type   string
	Q      *string
	Cursor *string
	Limit  int
}

type targetRow = q.ListShareTargetsRow

// ListShareTargets lists every non-deleted division and team of the
// caller's tenant by name, id (listShareTargets). Deliberately tenant-wide:
// a share picker must offer targets outside the caller's divisions. Only
// names are returned; reading a division/team keeps its own visibility.
func (s *Service) ListShareTargets(ctx context.Context, f TargetFilter) (pagination.Page[ShareTarget], error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return pagination.Page[ShareTarget]{}, err
	}
	if err := authz.Require(ctx, authz.ActionShareTargetList, authz.Resource{}); err != nil {
		return pagination.Page[ShareTarget]{}, err
	}
	qs := deref(f.Q)
	fh := pagination.FilterHash("share_targets:name_id", pagination.Filters{"type": f.Type, "q": qs})
	withDiv := f.Type == "" || f.Type == ShareDivision
	withTeam := f.Type == "" || f.Type == ShareTeam
	var out pagination.Page[ShareTarget]
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		key := func(r targetRow) ([]string, uuid.UUID) { return []string{r.Name}, r.ID }
		resolve := func(id uuid.UUID) ([]string, error) {
			n, err := qq.ShareTargetName(ctx, q.ShareTargetNameParams{TenantID: p.TenantID, ID: id})
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, pagination.ErrInvalidCursor
			}
			if err != nil {
				return nil, err
			}
			return []string{n}, nil
		}
		fetch := func(after []string, id uuid.UUID, limit int32, backward bool) ([]targetRow, error) {
			name := ""
			if after != nil {
				if len(after) != 1 {
					return nil, pagination.ErrInvalidCursor
				}
				name = after[0]
			}
			if !backward {
				return qq.ListShareTargets(ctx, q.ListShareTargetsParams{TenantID: p.TenantID, WithDivisions: withDiv,
					WithTeams: withTeam, ByText: f.Q != nil, Q: qs, AfterName: name, AfterID: id, RowLimit: limit})
			}
			rs, err := qq.ListShareTargetsBefore(ctx, q.ListShareTargetsBeforeParams{TenantID: p.TenantID, WithDivisions: withDiv,
				WithTeams: withTeam, ByText: f.Q != nil, Q: qs, BeforeName: name, BeforeID: id, RowLimit: limit})
			return conv(rs, func(r q.ListShareTargetsBeforeRow) targetRow { return targetRow(r) }), err
		}
		page, err := pagination.Keyset(f.Cursor, f.Limit, fh, key, resolve, fetch)
		if err != nil {
			return err
		}
		out = pagination.MapPage(page, func(r targetRow) ShareTarget {
			t := ShareTarget{Type: r.Type, ID: r.ID, Name: r.Name}
			if r.Type == ShareTeam {
				t.DivisionID = r.DivisionID
			}
			return t
		})
		return nil
	})
	return out, err
}
