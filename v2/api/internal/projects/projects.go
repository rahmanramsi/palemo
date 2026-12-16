package projects

import (
	"context"
	"errors"
	"slices"
	"strconv"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/knowledgelinks"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/platform/intconv"
	"github.com/palemo/palemo/v2/api/internal/platform/pagination"
	"github.com/palemo/palemo/v2/api/internal/progress"
	"github.com/palemo/palemo/v2/api/internal/timetracking"
)

const (
	CodeDateRangeInvalid         = "date_range_invalid"
	CodeProjectHasTasks          = "project_has_tasks"
	CodeProjectClosed            = "project_closed"
	CodeProjectHasPendingReviews = "project_has_pending_reviews"
	CodeProjectHasOpenTasks      = "project_has_open_tasks"
)

const (
	StatusActive    = "active"
	StatusCompleted = "completed"
	StatusCancelled = "cancelled"
)

const MaxPeople = 200

const MaxStatusReason = 500

type TxRunner func(ctx context.Context, fn func(tx pgx.Tx) error) error

type Service struct {
	InTx  TxRunner
	Today func() time.Time
}

type Person struct {
	UserID   uuid.UUID
	Name     string
	UserRole string
	Role     string
	IsPIC    bool
}

type Project struct {
	ID                  uuid.UUID
	DivisionID          uuid.UUID
	Name                string
	Description         *string
	ProjectType         *string
	Status              string
	StartDate           time.Time
	FinishDate          time.Time
	TemplateID          *uuid.UUID
	TasksTotal          int32
	TasksDone           int32
	Progress            float64
	Risk                progress.Risk
	CompletedAt         *time.Time
	CompletionBlocked   bool
	Version             int32
	CreatedBy           uuid.UUID
	CreatedAt           time.Time
	UpdatedAt           time.Time
	People              []Person
	CreatedByName       *string
	StatusChangedAt     *time.Time
	StatusChangedBy     *uuid.UUID
	StatusChangedByName *string
	StatusReason        *string
	KnowledgeLinks      []knowledgelinks.Link
	PICs                []Person
	ReviewRequired      bool
}

func decorateProjects(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, ps []Project) error {
	if err := loadCompletionBlockers(ctx, qq, tenantID, ps); err != nil {
		return err
	}
	if len(ps) == 0 {
		return nil
	}
	ids := make([]uuid.UUID, 0, len(ps))
	for _, p := range ps {
		ids = append(ids, p.ID)
	}
	rows, err := qq.ProjectPicsFor(ctx, q.ProjectPicsForParams{TenantID: tenantID, ProjectIds: ids})
	if err != nil {
		return err
	}
	by := make(map[uuid.UUID][]Person, len(ps))
	for _, r := range rows {
		by[r.ProjectID] = append(by[r.ProjectID], Person{UserID: r.UserID, Name: r.DisplayName, UserRole: r.Role, Role: "member", IsPIC: true})
	}
	for i := range ps {
		ps[i].PICs = by[ps[i].ID]
		if ps[i].PICs == nil {
			ps[i].PICs = []Person{}
		}
	}
	return nil
}

var errVersionMismatch = apperr.New(apperr.ErrPrecondition, httpx.CodeVersionMismatch,
	"The resource was changed by someone else. Reload and retry.")

var errDateRange = apperr.New(apperr.ErrValidation, CodeDateRangeInvalid,
	"finish_date must be on or after start_date.")

func notFoundIfNoRows(err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return apperr.ErrNotFound
	}
	return err
}

func isUniqueViolation(err error, constraint string) bool {
	pgErr, ok := errors.AsType[*pgconn.PgError](err)
	return ok && pgErr.Code == "23505" && (constraint == "" || pgErr.ConstraintName == constraint)
}

func textPtr(t pgtype.Text) *string {
	if !t.Valid {
		return nil
	}
	s := t.String
	return &s
}

func ptrText(s *string) pgtype.Text {
	if s == nil {
		return pgtype.Text{}
	}
	return pgtype.Text{String: *s, Valid: true}
}

func pgDate(t time.Time) pgtype.Date {
	y, m, d := t.Date()
	return pgtype.Date{Time: time.Date(y, m, d, 0, 0, 0, 0, time.UTC), Valid: true}
}

func ptrDate(t *time.Time) pgtype.Date {
	if t == nil {
		return pgtype.Date{}
	}
	return pgDate(*t)
}

func dateOf(d pgtype.Date) time.Time {
	y, m, day := d.Time.Date()
	return time.Date(y, m, day, 0, 0, 0, 0, time.UTC)
}

func timePtr(t pgtype.Timestamptz) *time.Time {
	if !t.Valid {
		return nil
	}
	v := t.Time.UTC()
	return &v
}

func strOrNil(s *string) any {
	if s == nil {
		return nil
	}
	return *s
}

func timeOrNil(t *time.Time) any {
	if t == nil {
		return nil
	}
	return t.Format(time.RFC3339Nano)
}

func dateStr(t time.Time) string { return t.Format(time.DateOnly) }

func idOrNil(id *uuid.UUID) any {
	if id == nil {
		return nil
	}
	return id.String()
}

type projectRow = q.GetProjectRow

func (s *Service) today() time.Time {
	if s.Today != nil {
		return s.Today()
	}
	return progress.DateOf(time.Now(), progress.Location)
}

func projectFrom(r projectRow, today time.Time) Project {
	start, finish := dateOf(r.StartDate), dateOf(r.FinishDate)
	risk := progress.OnTrack
	if r.Status == StatusActive {
		risk = progress.ProjectRisk(int(r.TasksDone), int(r.TasksTotal), start, finish, today)
	}
	return Project{
		ID: r.ID, DivisionID: r.DivisionID, Name: r.Name, Description: textPtr(r.Description),
		ProjectType: textPtr(r.Type), Status: r.Status, StartDate: start, FinishDate: finish,
		TemplateID: r.TemplateID, TasksTotal: r.TasksTotal, TasksDone: r.TasksDone,
		Progress: progress.ProjectProgress(int(r.TasksDone), int(r.TasksTotal)), Risk: risk,
		CompletedAt: timePtr(r.CompletedAt), Version: r.Version, CreatedBy: r.CreatedBy,
		CreatedAt: r.CreatedAt.Time.UTC(), UpdatedAt: r.UpdatedAt.Time.UTC(),
	}
}

func loadPeople(ctx context.Context, qq *q.Queries, tenantID, projectID uuid.UUID) ([]Person, error) {
	rows, err := qq.ListProjectPeople(ctx, q.ListProjectPeopleParams{TenantID: tenantID, ProjectID: projectID})
	if err != nil {
		return nil, err
	}
	out := make([]Person, 0, len(rows))
	for _, r := range rows {
		out = append(out, Person{UserID: r.UserID, Name: r.DisplayName, UserRole: r.UserRole, Role: r.Role, IsPIC: r.IsPic})
	}
	return out, nil
}

func (s *Service) loadProject(ctx context.Context, qq *q.Queries, tenantID, id uuid.UUID) (Project, error) {
	r, err := qq.GetProject(ctx, q.GetProjectParams{TenantID: tenantID, ID: id})
	if err != nil {
		return Project{}, notFoundIfNoRows(err)
	}
	p := projectFrom(r, s.today())
	if p.People, err = loadPeople(ctx, qq, tenantID, id); err != nil {
		return Project{}, err
	}
	ps := []Project{p}
	if err := decorateProjects(ctx, qq, tenantID, ps); err != nil {
		return Project{}, err
	}
	if err := loadStatusMeta(ctx, qq, tenantID, ps); err != nil {
		return Project{}, err
	}
	if ps[0].KnowledgeLinks, err = linksOf(ctx, qq, id); err != nil {
		return Project{}, err
	}
	if ps[0].ReviewRequired, err = qq.ProjectReviewRequired(ctx, q.ProjectReviewRequiredParams{TenantID: tenantID, ID: id}); err != nil {
		return Project{}, err
	}
	return ps[0], nil
}

func linksOf(ctx context.Context, qq *q.Queries, id uuid.UUID) ([]knowledgelinks.Link, error) {
	p, ok := authz.PrincipalFrom(ctx)
	if !ok {
		return []knowledgelinks.Link{}, nil
	}
	return knowledgelinks.ListForTarget(ctx, qq, p, knowledgelinks.Target{Type: knowledgelinks.TargetProject, ID: id})
}

func loadStatusMeta(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, ps []Project) error {
	if len(ps) == 0 {
		return nil
	}
	ids := make([]uuid.UUID, 0, len(ps))
	for _, p := range ps {
		ids = append(ids, p.ID)
	}
	rows, err := qq.ProjectsStatusMeta(ctx, q.ProjectsStatusMetaParams{TenantID: tenantID, Ids: ids})
	if err != nil {
		return err
	}
	m := make(map[uuid.UUID]q.ProjectsStatusMetaRow, len(rows))
	for _, r := range rows {
		m[r.ID] = r
	}
	for i := range ps {
		r, ok := m[ps[i].ID]
		if !ok {
			continue
		}
		ps[i].CreatedByName = textPtr(r.CreatedByName)
		ps[i].StatusChangedAt = timePtr(r.StatusChangedAt)
		ps[i].StatusChangedBy = r.StatusChangedBy
		ps[i].StatusChangedByName = textPtr(r.StatusChangedByName)
		ps[i].StatusReason = textPtr(r.StatusReason)
	}
	return nil
}

func completionBlockers(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, ids []uuid.UUID) (map[uuid.UUID]q.ProjectsCompletionBlockersRow, error) {
	rows, err := qq.ProjectsCompletionBlockers(ctx, q.ProjectsCompletionBlockersParams{TenantID: tenantID, ProjectIds: ids})
	if err != nil {
		return nil, err
	}
	out := make(map[uuid.UUID]q.ProjectsCompletionBlockersRow, len(rows))
	for _, r := range rows {
		out[r.ProjectID] = r
	}
	return out, nil
}

func loadCompletionBlockers(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, ps []Project) error {
	ids := make([]uuid.UUID, 0, len(ps))
	for _, p := range ps {
		if p.Status == StatusActive {
			ids = append(ids, p.ID)
		}
	}
	if len(ids) == 0 {
		return nil
	}
	m, err := completionBlockers(ctx, qq, tenantID, ids)
	if err != nil {
		return err
	}
	for i := range ps {
		b, ok := m[ps[i].ID]
		ps[i].CompletionBlocked = ok && (b.HasOpenTasks || b.HasPendingReviews)
	}
	return nil
}

type ListFilter struct {
	DivisionID *uuid.UUID
	Status     *string
	Risk       *string
	Q          string
	Sort       pagination.Sort
	Cursor     *string
	Limit      int
}

func (s *Service) ListProjects(ctx context.Context, f ListFilter) (pagination.Page[Project], error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return pagination.Page[Project]{}, err
	}
	if err := authz.Require(ctx, authz.ActionProjectList, authz.Resource{}); err != nil {
		return pagination.Page[Project]{}, err
	}
	if f.Sort.Key == "" {
		f.Sort = pagination.Sort{Key: "finish_date"}
	}
	vis := authz.ReadableDivisions(p)
	if f.DivisionID != nil {
		vis, _ = vis.Intersect(*f.DivisionID)
	}
	empty := !vis.All && len(vis.IDs) == 0
	var divs []uuid.UUID
	if !vis.All {
		divs = slices.Clone(vis.IDs)
		slices.SortFunc(divs, uuid.UUID.Compare)
	}
	filters := pagination.Filters{"status": deref(f.Status), "risk": deref(f.Risk), "divisions": idList(divs), "q": f.Q}
	if f.DivisionID != nil {
		filters["division_id"] = f.DivisionID.String()
	}
	fh := pagination.FilterHash("projects:"+f.Sort.Tag(), filters)
	today := s.today()
	var out pagination.Page[Project]
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		if empty {
			_, err := pagination.Decode(f.Cursor, fh)
			out = pagination.Page[Project]{Items: []Project{}}
			return err
		}
		qq := q.New(tx)
		base := projListArgs{today: pgDate(today), tenant: p.TenantID, divs: divs, status: ptrText(f.Status), risk: ptrText(f.Risk), q: f.Q,
			hide: f.DivisionID == nil}
		fetch := func(after []string, id uuid.UUID, limit int32, backward bool) ([]projectListRow, error) {
			shape := f.Sort.ShapeOf(after == nil, backward)
			a := base
			a.id, a.limit = id, limit
			var err error
			switch f.Sort.Key {
			case "name":
				a.name, err = pagination.NameBound(after)
			case "created_at":
				a.at, err = pagination.TimeBound(after, shape)
			default:
				a.date, err = pagination.DateBound(after, shape)
			}
			if err != nil {
				return nil, err
			}
			if shape == pagination.Last && f.Sort.Key != "name" {
				shape = pagination.Before
			}
			return listProjectRows(ctx, qq, f.Sort.Key, shape, f.Risk != nil, a)
		}
		key := func(r projectListRow) ([]string, uuid.UUID) { return projectSortValues(f.Sort.Key, r), r.ID }
		resolveBoundaryWithListVisibility := func(id uuid.UUID) ([]string, error) {
			r, err := qq.GetProject(ctx, q.GetProjectParams{TenantID: p.TenantID, ID: id})
			if errors.Is(err, pgx.ErrNoRows) || err == nil && divs != nil && !slices.Contains(divs, r.DivisionID) {
				return nil, pagination.ErrInvalidCursor
			}
			if err != nil {
				return nil, err
			}
			return projectSortValues(f.Sort.Key, projectListRow{Name: r.Name, StartDate: r.StartDate, FinishDate: r.FinishDate, CreatedAt: r.CreatedAt}), nil
		}
		page, err := pagination.Keyset(f.Cursor, f.Limit, fh, key, resolveBoundaryWithListVisibility, fetch)
		if err != nil {
			return err
		}
		out = pagination.MapPage(page, func(r projectListRow) Project {
			return projectFrom(projectRow{
				ID: r.ID, DivisionID: r.DivisionID, Name: r.Name, Description: r.Description, Type: r.Type,
				Status: r.Status, StartDate: r.StartDate, FinishDate: r.FinishDate, TemplateID: r.TemplateID,
				CompletedAt: r.CompletedAt, Version: r.Version, CreatedBy: r.CreatedBy, CreatedAt: r.CreatedAt,
				UpdatedAt: r.UpdatedAt, TasksTotal: r.TasksTotal, TasksDone: r.TasksDone,
			}, today)
		})
		if err := decorateProjects(ctx, qq, p.TenantID, out.Items); err != nil {
			return err
		}
		return loadStatusMeta(ctx, qq, p.TenantID, out.Items)
	})
	return out, err
}

func projectSortValues(key string, r projectListRow) []string {
	switch key {
	case "name":
		return []string{r.Name}
	case "start_date":
		return []string{dateStr(dateOf(r.StartDate))}
	case "created_at":
		return []string{pagination.TimeValue(r.CreatedAt)}
	default:
		return []string{dateStr(dateOf(r.FinishDate))}
	}
}

type projListArgs struct {
	today  pgtype.Date
	tenant uuid.UUID
	divs   []uuid.UUID
	status pgtype.Text
	risk   pgtype.Text
	q      string
	date   pgtype.Date
	at     pgtype.Timestamptz
	name   string
	id     uuid.UUID
	limit  int32
	hide   bool
}

func listProjectRows(ctx context.Context, qq *q.Queries, key string, shape pagination.Shape, withRisk bool, a projListArgs) ([]projectListRow, error) {
	type k struct {
		key   string
		shape pagination.Shape
		risk  bool
	}
	switch (k{key, shape, withRisk}) {
	case k{"finish_date", pagination.After, false}:
		rs, err := qq.ListProjectsPage(ctx, q.ListProjectsPageParams{Today: a.today, TenantID: a.tenant, DivisionIds: a.divs, HideArchived: a.hide, Status: a.status, Q: a.q, AfterDate: a.date, AfterID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsPageRow) projectListRow { return projectListRow(r) }), err
	case k{"finish_date", pagination.After, true}:
		rs, err := qq.ListProjects(ctx, q.ListProjectsParams{Today: a.today, TenantID: a.tenant, DivisionIds: a.divs, HideArchived: a.hide, Status: a.status, Q: a.q, Risk: a.risk, AfterDate: a.date, AfterID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsRow) projectListRow { return projectListRow(r) }), err
	case k{"finish_date", pagination.Before, false}:
		rs, err := qq.ListProjectsPageBefore(ctx, q.ListProjectsPageBeforeParams{Today: a.today, TenantID: a.tenant, DivisionIds: a.divs, HideArchived: a.hide, Status: a.status, Q: a.q, BeforeDate: a.date, BeforeID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsPageBeforeRow) projectListRow { return projectListRow(r) }), err
	case k{"finish_date", pagination.Before, true}:
		rs, err := qq.ListProjectsBefore(ctx, q.ListProjectsBeforeParams{Today: a.today, TenantID: a.tenant, DivisionIds: a.divs, HideArchived: a.hide, Status: a.status, Q: a.q, Risk: a.risk, BeforeDate: a.date, BeforeID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsBeforeRow) projectListRow { return projectListRow(r) }), err
	case k{"start_date", pagination.After, false}:
		rs, err := qq.ListProjectsPageByStart(ctx, q.ListProjectsPageByStartParams{Today: a.today, TenantID: a.tenant, DivisionIds: a.divs, HideArchived: a.hide, Status: a.status, Q: a.q, AfterDate: a.date, AfterID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsPageByStartRow) projectListRow { return projectListRow(r) }), err
	case k{"start_date", pagination.After, true}:
		rs, err := qq.ListProjectsByStart(ctx, q.ListProjectsByStartParams{Today: a.today, TenantID: a.tenant, DivisionIds: a.divs, HideArchived: a.hide, Status: a.status, Q: a.q, Risk: a.risk, AfterDate: a.date, AfterID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsByStartRow) projectListRow { return projectListRow(r) }), err
	case k{"start_date", pagination.Before, false}:
		rs, err := qq.ListProjectsPageByStartBefore(ctx, q.ListProjectsPageByStartBeforeParams{Today: a.today, TenantID: a.tenant, DivisionIds: a.divs, HideArchived: a.hide, Status: a.status, Q: a.q, BeforeDate: a.date, BeforeID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsPageByStartBeforeRow) projectListRow { return projectListRow(r) }), err
	case k{"start_date", pagination.Before, true}:
		rs, err := qq.ListProjectsByStartBefore(ctx, q.ListProjectsByStartBeforeParams{Today: a.today, TenantID: a.tenant, DivisionIds: a.divs, HideArchived: a.hide, Status: a.status, Q: a.q, Risk: a.risk, BeforeDate: a.date, BeforeID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsByStartBeforeRow) projectListRow { return projectListRow(r) }), err
	case k{"name", pagination.After, false}:
		rs, err := qq.ListProjectsPageByName(ctx, q.ListProjectsPageByNameParams{Today: a.today, TenantID: a.tenant, DivisionIds: a.divs, HideArchived: a.hide, Status: a.status, Q: a.q, AfterName: a.name, AfterID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsPageByNameRow) projectListRow { return projectListRow(r) }), err
	case k{"name", pagination.After, true}:
		rs, err := qq.ListProjectsByName(ctx, q.ListProjectsByNameParams{Today: a.today, TenantID: a.tenant, DivisionIds: a.divs, HideArchived: a.hide, Status: a.status, Q: a.q, Risk: a.risk, AfterName: a.name, AfterID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsByNameRow) projectListRow { return projectListRow(r) }), err
	case k{"name", pagination.Before, false}:
		rs, err := qq.ListProjectsPageByNameBefore(ctx, q.ListProjectsPageByNameBeforeParams{Today: a.today, TenantID: a.tenant, DivisionIds: a.divs, HideArchived: a.hide, Status: a.status, Q: a.q, BeforeName: a.name, BeforeID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsPageByNameBeforeRow) projectListRow { return projectListRow(r) }), err
	case k{"name", pagination.Before, true}:
		rs, err := qq.ListProjectsByNameBefore(ctx, q.ListProjectsByNameBeforeParams{Today: a.today, TenantID: a.tenant, DivisionIds: a.divs, HideArchived: a.hide, Status: a.status, Q: a.q, Risk: a.risk, BeforeName: a.name, BeforeID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsByNameBeforeRow) projectListRow { return projectListRow(r) }), err
	case k{"name", pagination.Last, false}:
		rs, err := qq.ListProjectsPageByNameLast(ctx, q.ListProjectsPageByNameLastParams{Today: a.today, TenantID: a.tenant, DivisionIds: a.divs, HideArchived: a.hide, Status: a.status, Q: a.q, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsPageByNameLastRow) projectListRow { return projectListRow(r) }), err
	case k{"name", pagination.Last, true}:
		rs, err := qq.ListProjectsByNameLast(ctx, q.ListProjectsByNameLastParams{Today: a.today, TenantID: a.tenant, DivisionIds: a.divs, HideArchived: a.hide, Status: a.status, Q: a.q, Risk: a.risk, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsByNameLastRow) projectListRow { return projectListRow(r) }), err
	case k{"created_at", pagination.After, false}:
		rs, err := qq.ListProjectsPageByCreated(ctx, q.ListProjectsPageByCreatedParams{Today: a.today, TenantID: a.tenant, DivisionIds: a.divs, HideArchived: a.hide, Status: a.status, Q: a.q, AfterAt: a.at, AfterID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsPageByCreatedRow) projectListRow { return projectListRow(r) }), err
	case k{"created_at", pagination.After, true}:
		rs, err := qq.ListProjectsByCreated(ctx, q.ListProjectsByCreatedParams{Today: a.today, TenantID: a.tenant, DivisionIds: a.divs, HideArchived: a.hide, Status: a.status, Q: a.q, Risk: a.risk, AfterAt: a.at, AfterID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsByCreatedRow) projectListRow { return projectListRow(r) }), err
	case k{"created_at", pagination.Before, false}:
		rs, err := qq.ListProjectsPageByCreatedBefore(ctx, q.ListProjectsPageByCreatedBeforeParams{Today: a.today, TenantID: a.tenant, DivisionIds: a.divs, HideArchived: a.hide, Status: a.status, Q: a.q, BeforeAt: a.at, BeforeID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsPageByCreatedBeforeRow) projectListRow { return projectListRow(r) }), err
	case k{"created_at", pagination.Before, true}:
		rs, err := qq.ListProjectsByCreatedBefore(ctx, q.ListProjectsByCreatedBeforeParams{Today: a.today, TenantID: a.tenant, DivisionIds: a.divs, HideArchived: a.hide, Status: a.status, Q: a.q, Risk: a.risk, BeforeAt: a.at, BeforeID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsByCreatedBeforeRow) projectListRow { return projectListRow(r) }), err
	default:
		return nil, pagination.ErrInvalidCursor
	}
}

type projectListRow = q.ListProjectsRow

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

func idList(ids []uuid.UUID) string {
	if ids == nil {
		return "*"
	}
	s := "[" + strconv.Itoa(len(ids)) + "]"
	for _, id := range ids {
		s += id.String() + ","
	}
	return s
}

func convRows[A, B any](in []A, f func(A) B) []B {
	out := make([]B, 0, len(in))
	for _, a := range in {
		out = append(out, f(a))
	}
	return out
}

func (s *Service) GetProject(ctx context.Context, id uuid.UUID) (Project, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Project{}, err
	}
	var out Project
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		r, err := qq.GetProject(ctx, q.GetProjectParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if err := authz.Require(ctx, authz.ActionProjectRead, authz.Resource{DivisionID: r.DivisionID}); err != nil {
			return err
		}
		out = projectFrom(r, s.today())
		if out.People, err = loadPeople(ctx, qq, p.TenantID, id); err != nil {
			return err
		}
		ps := []Project{out}
		if err := decorateProjects(ctx, qq, p.TenantID, ps); err != nil {
			return err
		}
		if err := loadStatusMeta(ctx, qq, p.TenantID, ps); err != nil {
			return err
		}
		out = ps[0]
		out.KnowledgeLinks, err = knowledgelinks.ListForTarget(ctx, qq, p,
			knowledgelinks.Target{Type: knowledgelinks.TargetProject, ID: id})
		return err
	})
	return out, err
}

type CreateInput struct {
	DivisionID     uuid.UUID
	Name           string
	Description    *string
	ProjectType    *string
	StartDate      time.Time
	FinishDate     time.Time
	TemplateID     *uuid.UUID
	ReviewRequired bool
}

func (s *Service) CreateProject(ctx context.Context, in CreateInput) (Project, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Project{}, err
	}
	if err := authz.Require(ctx, authz.ActionProjectCreate, authz.Resource{DivisionID: in.DivisionID}); err != nil {
		if errors.Is(err, apperr.ErrNotFound) {
			v := &apperr.ValidationError{}
			v.Add("division_id", "not_found", "Division not found.")
			return Project{}, v
		}
		return Project{}, err
	}
	if in.FinishDate.Before(in.StartDate) {
		return Project{}, errDateRange
	}
	var out Project
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		ok, err := qq.ProjectDivisionExists(ctx, q.ProjectDivisionExistsParams{TenantID: p.TenantID, ID: in.DivisionID})
		if err != nil {
			return err
		}
		if !ok {
			v := &apperr.ValidationError{}
			v.Add("division_id", "not_found", "Division not found.")
			return v
		}
		var st Structure
		source := "manual"
		if in.TemplateID != nil {
			t, err := qq.GetProjectTemplate(ctx, q.GetProjectTemplateParams{TenantID: p.TenantID, ID: *in.TemplateID})
			if errors.Is(err, pgx.ErrNoRows) {
				v := &apperr.ValidationError{}
				v.Add("template_id", "not_found", "Template not found.")
				return v
			}
			if err != nil {
				return err
			}
			if st, err = decodeStructure(t.StructureJson); err != nil {
				return err
			}
			source = "template"
		}
		id, err := qq.CreateProject(ctx, q.CreateProjectParams{
			TenantID: p.TenantID, DivisionID: in.DivisionID, Name: in.Name, Description: ptrText(in.Description),
			Type: ptrText(in.ProjectType), StartDate: pgDate(in.StartDate), FinishDate: pgDate(in.FinishDate),
			TemplateID: in.TemplateID, Source: source, CreatedBy: p.UserID,
		})
		if err != nil {
			return err
		}
		items, taskIDs, err := insertTemplateTasks(ctx, qq, p.TenantID, in.DivisionID, id, p.UserID, in.StartDate, st)
		if err != nil {
			return err
		}
		if in.ReviewRequired {
			if err := qq.SetProjectReviewRequired(ctx, q.SetProjectReviewRequiredParams{TenantID: p.TenantID, ID: id, ReviewRequired: true}); err != nil {
				return err
			}
			if err := qq.RequireReviewForProjectTasks(ctx, q.RequireReviewForProjectTasksParams{TenantID: p.TenantID, ProjectID: &id}); err != nil {
				return err
			}
		}
		if in.TemplateID != nil {
			if err := knowledgelinks.CopyTemplateLinks(ctx, qq, p, *in.TemplateID, taskIDs); err != nil {
				return err
			}
		}
		if out, err = s.loadProject(ctx, qq, p.TenantID, id); err != nil {
			return err
		}
		after := audit.Fields{
			"division_id": in.DivisionID.String(), "name": in.Name, "description": strOrNil(in.Description),
			"project_type": strOrNil(in.ProjectType), "status": out.Status,
			"start_date": dateStr(in.StartDate), "finish_date": dateStr(in.FinishDate), "source": source,
			"review_required": in.ReviewRequired,
		}
		if in.TemplateID != nil {
			after["template_id"] = in.TemplateID.String()
			after["task_count"] = len(st.Tasks)
			after["checklist_item_count"] = items
		}
		return audit.Record(ctx, tx, audit.Event{Action: "project.create", EntityType: audit.EntityProject, EntityID: id, After: after})
	})
	return out, err
}

func insertTemplateTasks(ctx context.Context, qq *q.Queries, tenantID, divisionID, projectID, actor uuid.UUID, start time.Time, st Structure) (items int, ordered []uuid.UUID, err error) {
	if len(st.Tasks) == 0 {
		return 0, nil, nil
	}
	n := len(st.Tasks)
	titles, descs := make([]string, 0, n), make([]string, 0, n)
	starts, dues := make([]pgtype.Date, 0, n), make([]pgtype.Date, 0, n)
	positions := make([]int32, 0, n)
	for i, t := range st.Tasks {
		titles = append(titles, t.Title)
		descs = append(descs, deref(t.Description))
		starts = append(starts, pgDate(start.AddDate(0, 0, int(t.OffsetStartDays))))
		dues = append(dues, pgDate(start.AddDate(0, 0, int(t.OffsetDueDays))))
		positions = append(positions, intconv.SaturateInt32(i))
	}
	pid := projectID
	rows, err := qq.InsertProjectTasks(ctx, q.InsertProjectTasksParams{
		TenantID: tenantID, DivisionID: divisionID, ProjectID: &pid, Titles: titles, Descriptions: descs,
		StartDates: starts, DueDates: dues, Positions: positions, CreatedBy: actor,
	})
	if err != nil {
		return 0, nil, err
	}
	if len(rows) != n {
		return 0, nil, errors.New("projects: template task insert count mismatch")
	}
	byPos := make(map[int32]uuid.UUID, n)
	for _, r := range rows {
		byPos[r.Position] = r.ID
	}
	ordered = make([]uuid.UUID, n)
	for i := range ordered {
		ordered[i] = byPos[intconv.SaturateInt32(i)]
	}
	var taskIDs []uuid.UUID
	var itemTitles []string
	var itemPos []int32
	for i, t := range st.Tasks {
		for j, c := range t.Checklist {
			taskIDs = append(taskIDs, byPos[intconv.SaturateInt32(i)])
			itemTitles = append(itemTitles, c)
			itemPos = append(itemPos, intconv.SaturateInt32(j))
		}
	}
	if len(taskIDs) == 0 {
		return 0, ordered, nil
	}
	if _, err := qq.InsertProjectChecklistItems(ctx, q.InsertProjectChecklistItemsParams{
		TenantID: tenantID, TaskIds: taskIDs, Titles: itemTitles, Positions: itemPos,
	}); err != nil {
		return 0, nil, err
	}
	return len(taskIDs), ordered, nil
}

type Patch struct {
	Name           *string
	SetDescription bool
	Description    *string
	SetType        bool
	ProjectType    *string
	StartDate      *time.Time
	FinishDate     *time.Time
	Status         *string
	StatusReason   *string
	ReviewRequired *bool
}

func (in Patch) touchesFields() bool {
	return in.Name != nil || in.SetDescription || in.SetType || in.StartDate != nil || in.FinishDate != nil ||
		in.ReviewRequired != nil
}

func (s *Service) UpdateProject(ctx context.Context, id uuid.UUID, version int32, in Patch) (Project, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Project{}, err
	}
	var out Project
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		cur, err := qq.LockProject(ctx, q.LockProjectParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if err := authz.Require(ctx, authz.ActionProjectWrite, authz.Resource{
			DivisionID: cur.DivisionID, IsCreator: cur.CreatedBy == p.UserID,
		}); err != nil {
			return err
		}
		if version != cur.Version {
			return errVersionMismatch
		}
		curReview, err := qq.ProjectReviewRequired(ctx, q.ProjectReviewRequiredParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		reviewChanged := in.ReviewRequired != nil && *in.ReviewRequired != curReview
		if reviewChanged {
			if err := authz.Require(ctx, authz.ActionProjectSetPeople, authz.Resource{DivisionID: cur.DivisionID}); err != nil {
				return err
			}
		}
		if cur.Status == StatusCompleted && in.Status != nil && *in.Status != StatusCompleted {
			if err := authz.Require(ctx, authz.ActionProjectReopen, authz.Resource{DivisionID: cur.DivisionID}); err != nil {
				return err
			}
		}
		reopen := in.Status != nil && *in.Status == StatusActive
		if cur.Status != StatusActive && !reopen && in.touchesFields() {
			return apperr.New(apperr.ErrConflict, CodeProjectClosed, "The project is completed or cancelled. Reopen it first.")
		}
		start, finish := dateOf(cur.StartDate), dateOf(cur.FinishDate)
		if in.StartDate != nil {
			start = *in.StartDate
		}
		if in.FinishDate != nil {
			finish = *in.FinishDate
		}
		if finish.Before(start) {
			return errDateRange
		}
		closing := in.Status != nil && *in.Status != StatusActive && cur.Status == StatusActive
		completing := in.Status != nil && *in.Status == StatusCompleted && cur.Status != StatusCompleted
		if closing || completing {
			m, err := completionBlockers(ctx, qq, p.TenantID, []uuid.UUID{id})
			if err != nil {
				return err
			}
			b := m[id]
			if b.HasPendingReviews {
				return apperr.New(apperr.ErrConflict, CodeProjectHasPendingReviews,
					"Some tasks of this project are waiting for review. Decide those reviews before closing the project.")
			}
			if completing && b.HasOpenTasks {
				return apperr.New(apperr.ErrConflict, CodeProjectHasOpenTasks,
					"Some tasks of this project are not done or rejected yet. Finish them before completing the project.")
			}
		}
		newStatus := cur.Status
		if in.Status != nil {
			newStatus = *in.Status
		}
		statusChanged := newStatus != cur.Status
		var setReason bool
		var reason *string
		switch {
		case newStatus != StatusCancelled:
			setReason = cur.StatusReason.Valid
		case in.StatusReason != nil:
			setReason, reason = true, in.StatusReason
		case statusChanged:
			setReason = cur.StatusReason.Valid
		}
		var changedBy *uuid.UUID
		if statusChanged {
			actor := p.UserID
			changedBy = &actor
		}
		if _, err := qq.UpdateProject(ctx, q.UpdateProjectParams{
			Name: ptrText(in.Name), SetDescription: in.SetDescription, Description: ptrText(in.Description),
			SetType: in.SetType, Type: ptrText(in.ProjectType), StartDate: ptrDate(in.StartDate),
			FinishDate: ptrDate(in.FinishDate), Status: ptrText(in.Status),
			StatusChanged: statusChanged, StatusChangedBy: changedBy, SetStatusReason: setReason, StatusReason: ptrText(reason),
			TenantID: p.TenantID, ID: id, Version: version,
		}); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return errVersionMismatch
			}
			return err
		}
		if reviewChanged {
			if err := qq.SetProjectReviewRequired(ctx, q.SetProjectReviewRequiredParams{TenantID: p.TenantID, ID: id, ReviewRequired: *in.ReviewRequired}); err != nil {
				return err
			}
		}
		if closing {
			if _, err := timetracking.StopProjectTimers(ctx, tx, qq, p.TenantID, id, timetracking.ReasonProjectClosed); err != nil {
				return err
			}
		}
		if out, err = s.loadProject(ctx, qq, p.TenantID, id); err != nil {
			return err
		}
		before := audit.Fields{"name": cur.Name, "description": strOrNil(textPtr(cur.Description)),
			"project_type": strOrNil(textPtr(cur.Type)), "status": cur.Status, "completed_at": timeOrNil(timePtr(cur.CompletedAt)),
			"start_date": dateStr(dateOf(cur.StartDate)), "finish_date": dateStr(dateOf(cur.FinishDate)), "version": cur.Version,
			"status_reason": strOrNil(textPtr(cur.StatusReason)), "review_required": curReview}
		after := audit.Fields{"name": out.Name, "description": strOrNil(out.Description),
			"project_type": strOrNil(out.ProjectType), "status": out.Status, "completed_at": timeOrNil(out.CompletedAt),
			"start_date": dateStr(out.StartDate), "finish_date": dateStr(out.FinishDate), "version": out.Version,
			"status_reason": strOrNil(out.StatusReason), "review_required": out.ReviewRequired}
		if statusChanged {
			before["status_changed_by"] = idOrNil(cur.StatusChangedBy)
			after["status_changed_by"] = idOrNil(out.StatusChangedBy)
		}
		return audit.Record(ctx, tx, audit.Event{
			Action: "project.update", EntityType: audit.EntityProject, EntityID: id, Before: before, After: after,
		})
	})
	return out, err
}

func (s *Service) DeleteProject(ctx context.Context, id uuid.UUID, version *int32) error {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return err
	}
	return s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		cur, err := qq.LockProject(ctx, q.LockProjectParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if err := authz.Require(ctx, authz.ActionProjectWrite, authz.Resource{
			DivisionID: cur.DivisionID, IsCreator: cur.CreatedBy == p.UserID,
		}); err != nil {
			return err
		}
		if cur.Status == StatusCompleted {
			if err := authz.Require(ctx, authz.ActionProjectReopen, authz.Resource{DivisionID: cur.DivisionID}); err != nil {
				return err
			}
		}
		if version != nil && *version != cur.Version {
			return errVersionMismatch
		}
		pid := id
		has, err := qq.ProjectHasTasks(ctx, q.ProjectHasTasksParams{TenantID: p.TenantID, ProjectID: &pid})
		if err != nil {
			return err
		}
		if has {
			return apperr.New(apperr.ErrConflict, CodeProjectHasTasks,
				"The project still has tasks. Cancel it instead (status cancelled).")
		}
		if _, err := qq.SoftDeleteProject(ctx, q.SoftDeleteProjectParams{TenantID: p.TenantID, ID: id}); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Event{
			Action: "project.delete", EntityType: audit.EntityProject, EntityID: id,
			Before: audit.Fields{"name": cur.Name, "status": cur.Status, "version": cur.Version},
		})
	})
}

type Assignment struct {
	UserID uuid.UUID
	Role   string
	IsPIC  bool
}

func (s *Service) SetProjectPeople(ctx context.Context, id uuid.UUID, version int32, people []Assignment) (Project, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Project{}, err
	}
	var out Project
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		cur, err := qq.LockProject(ctx, q.LockProjectParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if err := authz.Require(ctx, authz.ActionProjectSetPeople, authz.Resource{DivisionID: cur.DivisionID}); err != nil {
			return err
		}
		if version != cur.Version {
			return errVersionMismatch
		}
		ids := make([]uuid.UUID, 0, len(people))
		roles := make([]string, 0, len(people))
		pics := make([]bool, 0, len(people))
		for _, a := range people {
			ids = append(ids, a.UserID)
			roles = append(roles, a.Role)
			pics = append(pics, a.IsPIC)
		}
		if len(ids) > 0 {
			ok, err := qq.ProjectAssignableUsers(ctx, q.ProjectAssignableUsersParams{TenantID: p.TenantID, UserIds: ids, DivisionID: cur.DivisionID})
			if err != nil {
				return err
			}
			v := &apperr.ValidationError{}
			for i, uid := range ids {
				if !slices.Contains(ok, uid) {
					v.Add(apperr.Index("people", i)+".user_id", "not_allowed",
						"Must be an active member or supervisor of the project's division, a manager or an admin.")
				}
			}
			if err := v.OrNil(); err != nil {
				return err
			}
		}
		before, err := qq.DeleteProjectPeople(ctx, q.DeleteProjectPeopleParams{TenantID: p.TenantID, ProjectID: id})
		if err != nil {
			return err
		}
		if len(ids) > 0 {
			if _, err := qq.InsertProjectPeople(ctx, q.InsertProjectPeopleParams{TenantID: p.TenantID, ProjectID: id, UserIds: ids, Roles: roles, IsPics: pics}); err != nil {
				return err
			}
		}
		newVersion, err := qq.BumpProjectVersion(ctx, q.BumpProjectVersionParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return err
		}
		if out, err = s.loadProject(ctx, qq, p.TenantID, id); err != nil {
			return err
		}
		prev := make([]string, 0, len(before))
		for _, b := range before {
			prev = append(prev, b.UserID.String()+":"+b.Role+picSuffix(b.IsPic))
		}
		next := make([]string, 0, len(people))
		for _, a := range people {
			next = append(next, a.UserID.String()+":"+a.Role+picSuffix(a.IsPIC))
		}
		slices.Sort(prev)
		slices.Sort(next)
		return audit.Record(ctx, tx, audit.Event{
			Action: "project.set_people", EntityType: audit.EntityProject, EntityID: id,
			Before: audit.Fields{"people": prev, "version": cur.Version},
			After:  audit.Fields{"people": next, "version": newVersion},
		})
	})
	return out, err
}

func picSuffix(pic bool) string {
	if pic {
		return ":pic"
	}
	return ""
}
