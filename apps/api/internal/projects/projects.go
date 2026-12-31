package projects

import (
	"context"
	"errors"
	"slices"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/api/internal/audit"
	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/org"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/platform/httpx"
	"github.com/palemo/palemo/api/internal/progress"
	"github.com/palemo/palemo/api/internal/timetracking"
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
	UserID         uuid.UUID
	Name           string
	UserTenantRole string
	Role           string
	IsPIC          bool
}

type Project struct {
	ID                  uuid.UUID
	DivisionID          uuid.UUID
	Name                string
	Description         *string
	Status              string
	StartDate           time.Time
	FinishDate          time.Time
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
	PICs                []Person
	HasTasks            bool
	Deadline            progress.ProjectDeadline
	FinishDatePassed    bool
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
		by[r.ProjectID] = append(by[r.ProjectID], Person{UserID: r.UserID, Name: r.DisplayName, UserTenantRole: r.TenantRole.String, Role: "member", IsPIC: true})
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

func datePtr(d pgtype.Date) *time.Time {
	if !d.Valid {
		return nil
	}
	v := dateOf(d)
	return &v
}

func dateOrNil(t *time.Time) any {
	if t == nil {
		return nil
	}
	return dateStr(*t)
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
		risk = progress.ProjectRisk(int(r.TasksDone), int(r.TasksTotal), finish, today)
	}
	return Project{
		ID: r.ID, DivisionID: r.DivisionID, Name: r.Name, Description: textPtr(r.Description),
		Status: r.Status, StartDate: start, FinishDate: finish,
		TasksTotal: r.TasksTotal, TasksDone: r.TasksDone,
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
		out = append(out, Person{UserID: r.UserID, Name: r.DisplayName, UserTenantRole: r.UserTenantRole.String, Role: r.Role, IsPIC: r.IsPic})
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
	ps[0].FinishDatePassed = ps[0].Deadline.MoveStaysLate(s.today())
	if ps[0].HasTasks, err = qq.ProjectHasTasks(ctx, q.ProjectHasTasksParams{TenantID: tenantID, ProjectID: &id}); err != nil {
		return Project{}, err
	}
	return ps[0], nil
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
		ps[i].Deadline = deadlineOf(r)
	}
	return nil
}

func deadlineOf(r q.ProjectsStatusMetaRow) progress.ProjectDeadline {
	finish := dateOf(r.FinishDate)
	return progress.ProjectDeadline{Finish: &finish, PassedFinish: datePtr(r.PassedFinishDate), SetOn: dateOf(r.FinishDateSetOn)}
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

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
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
		out.FinishDatePassed = out.Deadline.MoveStaysLate(s.today())
		out.HasTasks, err = qq.ProjectHasTasks(ctx, q.ProjectHasTasksParams{TenantID: p.TenantID, ProjectID: &id})
		return err
	})
	return out, err
}

type CreateInput struct {
	DivisionID  uuid.UUID
	Name        string
	Description *string
	StartDate   time.Time
	FinishDate  time.Time
}

func (s *Service) CreateProject(ctx context.Context, in CreateInput) (Project, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Project{}, err
	}
	if err := authz.Require(ctx, authz.ActionProjectCreate, authz.Resource{DivisionID: in.DivisionID}); err != nil {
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
		id, err := qq.CreateProject(ctx, q.CreateProjectParams{
			TenantID: p.TenantID, DivisionID: in.DivisionID, Name: in.Name, Description: ptrText(in.Description),
			StartDate: pgDate(in.StartDate), FinishDate: pgDate(in.FinishDate),
			CreatedBy: p.UserID,
		})
		if err != nil {
			return err
		}
		if out, err = s.loadProject(ctx, qq, p.TenantID, id); err != nil {
			return err
		}
		after := audit.Fields{
			"division_id": in.DivisionID.String(), "name": in.Name, "description": strOrNil(in.Description),
			"status":     out.Status,
			"start_date": dateStr(in.StartDate), "finish_date": dateStr(in.FinishDate), "source": "manual",
		}
		return audit.Record(ctx, tx, audit.Event{Action: "project.create", EntityType: audit.EntityProject, EntityID: id, After: after})
	})
	return out, err
}

type Patch struct {
	Name           *string
	SetDescription bool
	Description    *string
	StartDate      *time.Time
	FinishDate     *time.Time
	Status         *string
	StatusReason   *string
}

func (in Patch) touchesFields() bool {
	return in.Name != nil || in.SetDescription || in.StartDate != nil || in.FinishDate != nil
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
			StartDate:  ptrDate(in.StartDate),
			FinishDate: ptrDate(in.FinishDate), Status: ptrText(in.Status),
			StatusChanged: statusChanged, StatusChangedBy: changedBy, SetStatusReason: setReason, StatusReason: ptrText(reason),
			TenantID: p.TenantID, ID: id, Version: version,
		}); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return errVersionMismatch
			}
			return err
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
			"status": cur.Status, "completed_at": timeOrNil(timePtr(cur.CompletedAt)),
			"start_date": dateStr(dateOf(cur.StartDate)), "finish_date": dateStr(dateOf(cur.FinishDate)), "version": cur.Version,
			"passed_finish_date": dateOrNil(datePtr(cur.PassedFinishDate)), "status_reason": strOrNil(textPtr(cur.StatusReason))}
		after := audit.Fields{"name": out.Name, "description": strOrNil(out.Description),
			"status": out.Status, "completed_at": timeOrNil(out.CompletedAt),
			"start_date": dateStr(out.StartDate), "finish_date": dateStr(out.FinishDate), "version": out.Version,
			"passed_finish_date": dateOrNil(out.Deadline.PassedFinish), "status_reason": strOrNil(out.StatusReason)}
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
			if err := org.HoldMembership(ctx, qq, p.TenantID, cur.DivisionID); err != nil {
				return err
			}
			ok, err := qq.ProjectAssignableUsers(ctx, q.ProjectAssignableUsersParams{TenantID: p.TenantID, UserIds: ids, DivisionID: cur.DivisionID})
			if err != nil {
				return err
			}
			v := &apperr.ValidationError{}
			for i, uid := range ids {
				if !slices.Contains(ok, uid) {
					v.Add(apperr.Index("people", i)+".user_id", "not_allowed",
						"Must be an active member of the project's division, a manager or an admin.")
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
