package tasks

import (
	"context"
	"errors"
	"slices"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/audit"
	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/org"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/reviewroute"
)

const (
	CodeReviewerIsPIC      = "reviewer_is_pic"
	CodeReviewerNotAllowed = "reviewer_not_allowed"
	CodeReviewerIsSelf     = "reviewer_is_self"
	CodeAssigneeConflict   = "assignee_conflict"
)

type Assignee struct {
	org.Person
	Roles   Roles
	Primary bool
}

func AssigneesFor(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, taskIDs []uuid.UUID) (map[uuid.UUID][]Assignee, error) {
	by := make(map[uuid.UUID][]Assignee, len(taskIDs))
	if len(taskIDs) == 0 {
		return by, nil
	}
	rows, err := qq.TaskAssigneesFor(ctx, q.TaskAssigneesForParams{TenantID: tenantID, TaskIds: taskIDs})
	if err != nil {
		return nil, err
	}
	for _, r := range rows {
		by[r.TaskID] = append(by[r.TaskID], Assignee{Person: person(r.UserID, r.DisplayName, r.TenantRole),
			Roles: Roles{Tenant: r.TenantRole.String, Division: r.DivisionRole.String}, Primary: r.IsPrimary})
	}
	return by, nil
}

func (s *Service) attachAssignees(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, ts []Task) error {
	if len(ts) == 0 {
		return nil
	}
	ids := make([]uuid.UUID, 0, len(ts))
	for _, t := range ts {
		ids = append(ids, t.ID)
	}
	by, err := AssigneesFor(ctx, qq, tenantID, ids)
	if err != nil {
		return err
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
	if err := attachCallerProjects(ctx, qq, tenantID, ts); err != nil {
		return err
	}
	return attachSubtaskProgress(ctx, qq, tenantID, ts)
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

func holdMembersBeforeTaskToKeepLockOrder(ctx context.Context, qq *q.Queries, tenantID, taskID uuid.UUID) error {
	ref, err := qq.TaskSubtaskParentRef(ctx, q.TaskSubtaskParentRefParams{TenantID: tenantID, ID: taskID})
	if err != nil {
		return notFoundIfNoRows(err)
	}
	return org.HoldMembership(ctx, qq, tenantID, ref.DivisionID)
}

func checkAssignees(ctx context.Context, qq *q.Queries, tenantID, divisionID uuid.UUID, ids []uuid.UUID, field string) error {
	if len(ids) == 0 {
		return nil
	}
	if err := org.HoldMembership(ctx, qq, tenantID, divisionID); err != nil {
		return err
	}
	ok, err := qq.ProjectAssignableUsers(ctx, q.ProjectAssignableUsersParams{TenantID: tenantID, DivisionID: divisionID, UserIds: ids})
	if err != nil {
		return err
	}
	for i, id := range ids {
		if !slices.Contains(ok, id) {
			if field == "assignee_id" {
				return ruleErr(apperr.ErrValidation, CodeAssigneeNotInDivision, field,
					"The assignee must be an active member of the task's division, a manager or an admin.")
			}
			return indexedErr(CodeAssigneeNotInDivision, field, i, "Every PIC must be an active member of the task's division, a manager or an admin.")
		}
	}
	return nil
}

func checkReviewers(ctx context.Context, qq *q.Queries, p authz.Principal, divisionID uuid.UUID, ids, current, pics []uuid.UUID) error {
	if len(ids) == 0 {
		return nil
	}
	for i, id := range ids {
		if slices.Contains(pics, id) {
			return indexedErr(CodeReviewerIsPIC, "reviewer_ids", i, "A PIC cannot review the task.")
		}
	}
	if i := slices.Index(ids, p.UserID); i >= 0 && !slices.Contains(current, p.UserID) {
		return indexedErr(CodeReviewerIsSelf, "reviewer_ids", i, "You cannot add yourself as a reviewer. Someone else has to choose you.")
	}
	if err := org.HoldMembership(ctx, qq, p.TenantID, divisionID); err != nil {
		return err
	}
	ok, err := qq.ProjectAssignableUsers(ctx, q.ProjectAssignableUsersParams{TenantID: p.TenantID, DivisionID: divisionID, UserIds: ids})
	if err != nil {
		return err
	}
	for i, id := range ids {
		if !slices.Contains(ok, id) {
			return indexedErr(CodeReviewerNotAllowed, "reviewer_ids", i,
				"The reviewer must be an active member of the task's division, a manager or an admin.")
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
	rt := reviewroute.Task{ID: t.ID, DivisionID: t.DivisionID, KpiID: t.KpiID, ProjectID: t.ProjectID,
		AssigneeID: t.AssigneeID, AssigneeTenantRole: t.AssigneeRoles.Tenant, AssigneeDivisionRole: t.AssigneeRoles.Division}
	route, ok, err := reviewroute.Load(ctx, qq, tenantID, rt, uuid.Nil())
	if err != nil {
		return err
	}
	t.Reviewers = []org.Person{}
	if !ok {
		return nil
	}
	t.ReviewerSource = reviewroute.Source(route, rt)
	rows, err := qq.PeopleByIDs(ctx, q.PeopleByIDsParams{TenantID: tenantID, DivisionID: t.DivisionID, Ids: route.Reviewers})
	if err != nil {
		return err
	}
	for _, r := range rows {
		t.Reviewers = append(t.Reviewers, person(r.ID, r.DisplayName, r.TenantRole))
	}
	return nil
}

func requireSetReviewers(ctx context.Context, divisionID uuid.UUID) error {
	return authz.Require(ctx, authz.ActionTaskSetReviewers, authz.Resource{DivisionID: divisionID})
}

func idStrs(ids []uuid.UUID) []string {
	out := make([]string, 0, len(ids))
	for _, id := range ids {
		out = append(out, id.String())
	}
	return out
}

func samePeople(a, b []uuid.UUID) bool { return slices.Equal(a, b) }

func (s *Service) reroutePending(ctx context.Context, tx pgx.Tx, qq *q.Queries, tenantID uuid.UUID, cur q.LockTaskRow, primary *uuid.UUID,
	reviewersBefore, reviewersAfter []uuid.UUID) error {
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
	var roles Roles
	rows, err := qq.PeopleByIDs(ctx, q.PeopleByIDsParams{TenantID: tenantID, DivisionID: cur.DivisionID, Ids: []uuid.UUID{subject}})
	if err != nil {
		return err
	}
	if len(rows) == 1 {
		roles = Roles{Tenant: rows[0].TenantRole.String, Division: rows[0].DivisionRole.String}
	}
	changed, from, to, err := reviewroute.Reroute(ctx, qq, tenantID, reviewroute.Task{ID: cur.ID, DivisionID: cur.DivisionID,
		KpiID: cur.KpiID, ProjectID: cur.ProjectID, AssigneeID: &subject, AssigneeTenantRole: roles.Tenant, AssigneeDivisionRole: roles.Division})
	if err != nil {
		return err
	}
	if !changed {
		from, to = reviewroute.Pool(pending.ReviewerPool), reviewroute.Pool(pending.ReviewerPool)
	}
	if !changed && samePeople(reviewersBefore, reviewersAfter) {
		return nil
	}
	return audit.Record(ctx, tx, audit.Event{Action: "review.reroute", EntityType: audit.EntityReview, EntityID: pending.ID,
		Before: audit.Fields{"reviewer_pool": string(from), "reviewer_ids": idStrs(reviewersBefore)},
		After:  audit.Fields{"reviewer_pool": string(to), "reviewer_ids": idStrs(reviewersAfter), "task_id": cur.ID.String()}})
}
