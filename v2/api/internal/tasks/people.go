package tasks

import (
	"context"
	"errors"
	"slices"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/org"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/reviewroute"
)

const (
	CodeReviewerIsPIC      = "reviewer_is_pic"
	CodeReviewerNotAllowed = "reviewer_not_allowed"
	CodeAssigneeConflict   = "assignee_conflict"
)

type Assignee struct {
	org.Person
	Primary bool
}

func (s *Service) attachAssignees(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, ts []Task) error {
	if len(ts) == 0 {
		return nil
	}
	ids := make([]uuid.UUID, 0, len(ts))
	for _, t := range ts {
		ids = append(ids, t.ID)
	}
	rows, err := qq.TaskAssigneesFor(ctx, q.TaskAssigneesForParams{TenantID: tenantID, TaskIds: ids})
	if err != nil {
		return err
	}
	by := make(map[uuid.UUID][]Assignee, len(ts))
	for _, r := range rows {
		by[r.TaskID] = append(by[r.TaskID], Assignee{Person: org.Person{ID: r.UserID, Name: r.DisplayName, Role: r.Role}, Primary: r.IsPrimary})
	}
	for i := range ts {
		ts[i].Assignees = by[ts[i].ID]
		if ts[i].Assignees == nil {
			ts[i].Assignees = []Assignee{}
		}
	}
	if err := attachLabels(ctx, qq, tenantID, ids, ts); err != nil {
		return err
	}
	return attachCallerProjects(ctx, qq, tenantID, ts)
}

func attachCallerProjects(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, ts []Task) error {
	p, ok := authz.PrincipalFrom(ctx)
	if !ok {
		return nil
	}
	projects := make([]uuid.UUID, 0, len(ts))
	for _, t := range ts {
		if t.ProjectID != nil && !slices.Contains(projects, *t.ProjectID) {
			projects = append(projects, *t.ProjectID)
		}
	}
	if len(projects) == 0 {
		return nil
	}
	mine, err := qq.TaskCallerProjects(ctx, q.TaskCallerProjectsParams{TenantID: tenantID, UserID: p.UserID, ProjectIds: projects})
	if err != nil {
		return err
	}
	for i := range ts {
		ts[i].CallerInProject = ts[i].ProjectID != nil && slices.Contains(mine, *ts[i].ProjectID)
	}
	return nil
}

func (t Task) AssigneeIDs() []uuid.UUID {
	out := make([]uuid.UUID, 0, len(t.Assignees))
	for _, a := range t.Assignees {
		out = append(out, a.ID)
	}
	if len(out) == 0 && t.AssigneeID != nil {
		out = append(out, *t.AssigneeID)
	}
	return out
}

func (t Task) IsAssignee(user uuid.UUID) bool { return slices.Contains(t.AssigneeIDs(), user) }

func picIDs(ctx context.Context, qq *q.Queries, tenantID, taskID uuid.UUID) ([]uuid.UUID, error) {
	ids, err := qq.TaskAssigneeIDs(ctx, q.TaskAssigneeIDsParams{TenantID: tenantID, ID: taskID})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, apperr.ErrNotFound
	}
	return ids, err
}

func indexedErr(code, field string, i int, detail string) error {
	e := apperr.New(apperr.ErrValidation, code, detail)
	e.Fields = []apperr.FieldError{{Field: apperr.Index(field, i), Code: "not_allowed", Message: detail}}
	return e
}

func checkAssignees(ctx context.Context, qq *q.Queries, tenantID, divisionID uuid.UUID, ids []uuid.UUID, field string) error {
	if len(ids) == 0 {
		return nil
	}
	ok, err := qq.TaskUsersInDivision(ctx, q.TaskUsersInDivisionParams{TenantID: tenantID, DivisionID: divisionID, UserIds: ids})
	if err != nil {
		return err
	}
	for i, id := range ids {
		if !slices.Contains(ok, id) {
			if field == "assignee_id" {
				return ruleErr(apperr.ErrValidation, CodeAssigneeNotInDivision, field,
					"The assignee must be an active member of the task's division.")
			}
			return indexedErr(CodeAssigneeNotInDivision, field, i, "Every PIC must be an active member of the task's division.")
		}
	}
	return nil
}

func checkReviewers(ctx context.Context, qq *q.Queries, tenantID, divisionID uuid.UUID, ids, pics []uuid.UUID) error {
	if len(ids) == 0 {
		return nil
	}
	for i, id := range ids {
		if slices.Contains(pics, id) {
			return indexedErr(CodeReviewerIsPIC, "reviewer_ids", i, "A PIC cannot review the task.")
		}
	}
	ok, err := qq.ProjectAssignableUsers(ctx, q.ProjectAssignableUsersParams{TenantID: tenantID, DivisionID: divisionID, UserIds: ids})
	if err != nil {
		return err
	}
	for i, id := range ids {
		if !slices.Contains(ok, id) {
			return indexedErr(CodeReviewerNotAllowed, "reviewer_ids", i,
				"The reviewer must be an active admin or manager, or a member or supervisor of the task's division.")
		}
	}
	return nil
}

func overrideOnlyPICs(reviewers, pics []uuid.UUID) bool {
	if len(reviewers) == 0 {
		return false
	}
	for _, r := range reviewers {
		if !slices.Contains(pics, r) {
			return false
		}
	}
	return true
}

func writeAssignees(ctx context.Context, qq *q.Queries, tenantID, taskID uuid.UUID, pics []uuid.UUID) error {
	if _, err := qq.DeleteTaskSecondaryAssignees(ctx, q.DeleteTaskSecondaryAssigneesParams{TenantID: tenantID, TaskID: taskID}); err != nil {
		return err
	}
	if len(pics) < 2 {
		return nil
	}
	_, err := qq.InsertTaskSecondaryAssignees(ctx, q.InsertTaskSecondaryAssigneesParams{TenantID: tenantID, TaskID: taskID, UserIds: pics[1:]})
	return err
}

func writeReviewers(ctx context.Context, qq *q.Queries, tenantID, taskID uuid.UUID, ids []uuid.UUID) error {
	if _, err := qq.DeleteTaskReviewers(ctx, q.DeleteTaskReviewersParams{TenantID: tenantID, TaskID: taskID}); err != nil {
		return err
	}
	if len(ids) == 0 {
		return nil
	}
	_, err := qq.InsertTaskReviewers(ctx, q.InsertTaskReviewersParams{TenantID: tenantID, TaskID: taskID, UserIds: ids})
	return err
}

func (s *Service) loadReviewers(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, t *Task) error {
	role := ""
	if t.Assignee != nil {
		role = t.Assignee.Role
	}
	rt := reviewroute.Task{ID: t.ID, DivisionID: t.DivisionID, KpiID: t.KpiID, ProjectID: t.ProjectID,
		AssigneeID: t.AssigneeID, AssigneeRole: role}
	route, ok, err := reviewroute.Load(ctx, qq, tenantID, rt, uuid.Nil())
	if err != nil {
		return err
	}
	t.Reviewers = []org.Person{}
	if !ok {
		return nil
	}
	t.ReviewerSource = reviewroute.Source(route, rt)
	rows, err := qq.PeopleByIDs(ctx, q.PeopleByIDsParams{TenantID: tenantID, Ids: route.Reviewers})
	if err != nil {
		return err
	}
	for _, r := range rows {
		t.Reviewers = append(t.Reviewers, org.Person{ID: r.ID, Name: r.DisplayName, Role: r.Role})
	}
	return nil
}

func requireSetReviewers(ctx context.Context, divisionID uuid.UUID, creator bool, pics []uuid.UUID, user uuid.UUID) error {
	return authz.Require(ctx, authz.ActionTaskSetReviewers, authz.Resource{DivisionID: divisionID, IsCreator: creator,
		IsAssignee: slices.Contains(pics, user)})
}

func idStrs(ids []uuid.UUID) []string {
	out := make([]string, 0, len(ids))
	for _, id := range ids {
		out = append(out, id.String())
	}
	return out
}

func samePeople(a, b []uuid.UUID) bool { return slices.Equal(a, b) }

func (s *Service) reroutePending(ctx context.Context, tx pgx.Tx, qq *q.Queries, tenantID uuid.UUID, cur q.LockTaskRow, primary *uuid.UUID) error {
	pending, err := qq.PendingReviewForTask(ctx, q.PendingReviewForTaskParams{TenantID: tenantID, TaskID: cur.ID})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	subject := pending.SubmittedBy
	if primary != nil {
		subject = *primary
	}
	role := ""
	rows, err := qq.PeopleByIDs(ctx, q.PeopleByIDsParams{TenantID: tenantID, Ids: []uuid.UUID{subject}})
	if err != nil {
		return err
	}
	if len(rows) == 1 {
		role = rows[0].Role
	}
	changed, from, to, err := reviewroute.Reroute(ctx, qq, tenantID, reviewroute.Task{ID: cur.ID, DivisionID: cur.DivisionID,
		KpiID: cur.KpiID, ProjectID: cur.ProjectID, AssigneeID: &subject, AssigneeRole: role})
	if err != nil || !changed {
		return err
	}
	return audit.Record(ctx, tx, audit.Event{Action: "review.reroute", EntityType: audit.EntityReview, EntityID: pending.ID,
		Before: audit.Fields{"reviewer_pool": string(from)}, After: audit.Fields{"reviewer_pool": string(to), "task_id": cur.ID.String()}})
}
