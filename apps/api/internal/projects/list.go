package projects

import (
	"context"
	"errors"
	"slices"
	"strings"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/platform/httpx"
	"github.com/palemo/palemo/api/internal/platform/pagination"
)

var AllStatuses = []string{StatusActive, StatusCompleted, StatusCancelled}

type ListFilter struct {
	Statuses []string
	Mine     bool
	Risk     *string
	Q        string
	Sort     pagination.Sort
	Cursor   *string
	Limit    int
}

type CompactProject struct {
	ID         uuid.UUID
	DivisionID uuid.UUID
	Name       string
	Status     string
	TasksDone  int32
	TasksTotal int32
	CreatedAt  time.Time
	UpdatedAt  time.Time
}

type projectListRow = q.ListProjectsRow

type compactListRow = q.ListProjectsCompactRow

type projListArgs struct {
	today    pgtype.Date
	tenant   uuid.UUID
	division uuid.UUID
	user     uuid.UUID
	statuses []string
	mine     bool
	risk     pgtype.Text
	q        string
	date     pgtype.Date
	at       pgtype.Timestamptz
	name     string
	id       uuid.UUID
	limit    int32
}

type sortRow struct {
	Name       string
	StartDate  pgtype.Date
	FinishDate pgtype.Date
	CreatedAt  pgtype.Timestamptz
	UpdatedAt  pgtype.Timestamptz
}

func normalizeStatuses(in []string) ([]string, error) {
	if len(in) == 0 {
		return AllStatuses, nil
	}
	out := make([]string, 0, len(AllStatuses))
	for _, st := range AllStatuses {
		if slices.Contains(in, st) {
			out = append(out, st)
		}
	}
	for _, st := range in {
		if !slices.Contains(AllStatuses, st) {
			return nil, apperr.New(apperr.ErrBadRequest, httpx.CodeInvalidParameter, "Unknown status.")
		}
	}
	return out, nil
}

type listPlan struct {
	principal authz.Principal
	division  uuid.UUID
	base      projListArgs
	hash      string
}

func (s *Service) planList(ctx context.Context, f *ListFilter, fields string) (listPlan, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return listPlan{}, err
	}
	sc, ok := authz.ScopeFrom(ctx)
	if !ok {
		return listPlan{}, apperr.ErrNotFound
	}
	if err := authz.Require(ctx, authz.ActionProjectList, authz.Resource{DivisionID: sc.DivisionID}); err != nil {
		return listPlan{}, err
	}
	if f.Sort.Key == "" {
		f.Sort = pagination.Sort{Key: "finish_date"}
	}
	statuses, err := normalizeStatuses(f.Statuses)
	if err != nil {
		return listPlan{}, err
	}
	statusKey := ""
	if len(f.Statuses) > 0 {
		statusKey = strings.Join(statuses, ",")
	}
	mineKey := ""
	if f.Mine {
		mineKey = "1"
	}
	filters := pagination.Filters{"status": statusKey, "mine": mineKey, "fields": fields, "risk": deref(f.Risk),
		"division_id": sc.DivisionID.String(), "q": f.Q}
	return listPlan{
		principal: p,
		division:  sc.DivisionID,
		base: projListArgs{today: pgDate(s.today()), tenant: p.TenantID, division: sc.DivisionID, user: p.UserID,
			statuses: statuses, mine: f.Mine, risk: ptrText(f.Risk), q: f.Q},
		hash: pagination.FilterHash("projects:"+f.Sort.Tag(), filters),
	}, nil
}

func (pl listPlan) args(key string, after []string, shape pagination.Shape, id uuid.UUID, limit int32) (projListArgs, pagination.Shape, error) {
	a := pl.base
	a.id, a.limit = id, limit
	var err error
	switch key {
	case "name":
		a.name, err = pagination.NameBound(after)
	case "created_at", "updated_at":
		a.at, err = pagination.TimeBound(after, shape)
	default:
		a.date, err = pagination.DateBound(after, shape)
	}
	if shape == pagination.Last && key != "name" {
		shape = pagination.Before
	}
	return a, shape, err
}

func (pl listPlan) resolve(ctx context.Context, qq *q.Queries, key string) pagination.KeysetResolve {
	return func(id uuid.UUID) ([]string, error) {
		r, err := qq.GetProject(ctx, q.GetProjectParams{TenantID: pl.principal.TenantID, ID: id})
		if errors.Is(err, pgx.ErrNoRows) || err == nil && r.DivisionID != pl.division {
			return nil, pagination.ErrInvalidCursor
		}
		if err != nil {
			return nil, err
		}
		return projectSortValues(key, sortRow{Name: r.Name, StartDate: r.StartDate, FinishDate: r.FinishDate,
			CreatedAt: r.CreatedAt, UpdatedAt: r.UpdatedAt}), nil
	}
}

func (pl listPlan) checkDivision(ctx context.Context, qq *q.Queries) error {
	exists, err := qq.ProjectDivisionExists(ctx, q.ProjectDivisionExistsParams{TenantID: pl.principal.TenantID, ID: pl.division})
	if err != nil {
		return err
	}
	if !exists {
		return apperr.ErrNotFound
	}
	return nil
}

func (s *Service) ListProjects(ctx context.Context, f ListFilter) (pagination.Page[Project], error) {
	pl, err := s.planList(ctx, &f, "")
	if err != nil {
		return pagination.Page[Project]{}, err
	}
	today := s.today()
	var out pagination.Page[Project]
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := pl.checkDivision(ctx, qq); err != nil {
			return err
		}
		fetch := func(after []string, id uuid.UUID, limit int32, backward bool) ([]projectListRow, error) {
			a, shape, err := pl.args(f.Sort.Key, after, f.Sort.ShapeOf(after == nil, backward), id, limit)
			if err != nil {
				return nil, err
			}
			return listProjectRows(ctx, qq, f.Sort.Key, shape, f.Risk != nil, a)
		}
		key := func(r projectListRow) ([]string, uuid.UUID) {
			return projectSortValues(f.Sort.Key, sortRow{Name: r.Name, StartDate: r.StartDate, FinishDate: r.FinishDate,
				CreatedAt: r.CreatedAt, UpdatedAt: r.UpdatedAt}), r.ID
		}
		page, err := pagination.Keyset(f.Cursor, f.Limit, pl.hash, key, pl.resolve(ctx, qq, f.Sort.Key), fetch)
		if err != nil {
			return err
		}
		out = pagination.MapPage(page, func(r projectListRow) Project {
			return projectFrom(projectRow{
				ID: r.ID, DivisionID: r.DivisionID, Name: r.Name, Description: r.Description,
				Status: r.Status, StartDate: r.StartDate, FinishDate: r.FinishDate,
				CompletedAt: r.CompletedAt, Version: r.Version, CreatedBy: r.CreatedBy, CreatedAt: r.CreatedAt,
				UpdatedAt: r.UpdatedAt, TasksTotal: r.TasksTotal, TasksDone: r.TasksDone,
			}, today)
		})
		if err := decorateProjects(ctx, qq, pl.principal.TenantID, out.Items); err != nil {
			return err
		}
		return loadStatusMeta(ctx, qq, pl.principal.TenantID, out.Items)
	})
	return out, err
}

func (s *Service) ListProjectsCompact(ctx context.Context, f ListFilter) (pagination.Page[CompactProject], error) {
	if f.Risk != nil {
		return pagination.Page[CompactProject]{}, apperr.New(apperr.ErrBadRequest, httpx.CodeInvalidParameter, "risk cannot be combined with fields=compact.")
	}
	pl, err := s.planList(ctx, &f, "compact")
	if err != nil {
		return pagination.Page[CompactProject]{}, err
	}
	var out pagination.Page[CompactProject]
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := pl.checkDivision(ctx, qq); err != nil {
			return err
		}
		fetch := func(after []string, id uuid.UUID, limit int32, backward bool) ([]compactListRow, error) {
			a, shape, err := pl.args(f.Sort.Key, after, f.Sort.ShapeOf(after == nil, backward), id, limit)
			if err != nil {
				return nil, err
			}
			return listCompactRows(ctx, qq, f.Sort.Key, shape, a)
		}
		key := func(r compactListRow) ([]string, uuid.UUID) {
			return projectSortValues(f.Sort.Key, sortRow{Name: r.Name, StartDate: r.StartDate, FinishDate: r.FinishDate,
				CreatedAt: r.CreatedAt, UpdatedAt: r.UpdatedAt}), r.ID
		}
		page, err := pagination.Keyset(f.Cursor, f.Limit, pl.hash, key, pl.resolve(ctx, qq, f.Sort.Key), fetch)
		if err != nil {
			return err
		}
		out = pagination.MapPage(page, func(r compactListRow) CompactProject {
			return CompactProject{ID: r.ID, DivisionID: r.DivisionID, Name: r.Name, Status: r.Status,
				CreatedAt: r.CreatedAt.Time.UTC(), UpdatedAt: r.UpdatedAt.Time.UTC()}
		})
		return attachTaskCounts(ctx, qq, pl.principal.TenantID, out.Items)
	})
	return out, err
}

func attachTaskCounts(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, ps []CompactProject) error {
	if len(ps) == 0 {
		return nil
	}
	ids := make([]uuid.UUID, 0, len(ps))
	for _, p := range ps {
		ids = append(ids, p.ID)
	}
	rows, err := qq.ProjectTaskCounts(ctx, q.ProjectTaskCountsParams{TenantID: tenantID, ProjectIds: ids})
	if err != nil {
		return err
	}
	for _, r := range rows {
		if i := slices.IndexFunc(ps, func(p CompactProject) bool { return p.ID == r.ProjectID }); i >= 0 {
			ps[i].TasksDone, ps[i].TasksTotal = r.Done, r.Total
		}
	}
	return nil
}

func projectSortValues(key string, r sortRow) []string {
	switch key {
	case "name":
		return []string{r.Name}
	case "start_date":
		return []string{dateStr(dateOf(r.StartDate))}
	case "created_at":
		return []string{pagination.TimeValue(r.CreatedAt)}
	case "updated_at":
		return []string{pagination.TimeValue(r.UpdatedAt)}
	default:
		return []string{dateStr(dateOf(r.FinishDate))}
	}
}
