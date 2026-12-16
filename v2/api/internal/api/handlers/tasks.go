package handlers

import (
	"context"
	"slices"
	"strings"
	"time"
	"unicode/utf8"
	"uuid"

	"github.com/oapi-codegen/nullable"
	openapi_types "github.com/oapi-codegen/runtime/types"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
	"github.com/palemo/palemo/v2/api/internal/reviewroute"
	"github.com/palemo/palemo/v2/api/internal/tasks"
)

type TaskHandlers struct {
	*Deps
}

func (h *TaskHandlers) taskSvc(ctx context.Context) *tasks.Service {
	return &tasks.Service{InTx: h.InTx, Today: func() time.Time { return h.TodayFor(ctx) }, Events: h.Events,
		OpenReview: h.reviewSvc(ctx).OpenForDone}
}

const (
	taskMaxTitle       = 200
	taskMaxDescription = 10000
	taskMaxItemTitle   = 500
)

func taskIDOut(id *uuid.UUID) nullable.Nullable[uuid.UUID] { return nullableOf(id) }

func taskContextOut(t tasks.Task) gen.TaskContext {
	c := gen.TaskContext{
		Type: gen.TaskContextTypeStandalone, DivisionId: t.DivisionID, DivisionName: t.DivisionName,
		KpiId: taskIDOut(t.KpiID), KpiName: nullableStr(t.KpiName),
		ObjectiveId: taskIDOut(t.ObjectiveID), ObjectiveName: nullableStr(t.ObjectiveName),
		ProjectId: taskIDOut(t.ProjectID), ProjectName: nullableStr(t.ProjectName),
		ProjectStatus: nullable.NewNullNullable[gen.ProjectStatus](),
	}
	if t.ProjectStatus != nil {
		c.ProjectStatus = nullable.NewNullableWithValue(gen.ProjectStatus(*t.ProjectStatus))
	}
	switch {
	case t.KpiID != nil:
		c.Type = gen.TaskContextTypeKpi
	case t.ProjectID != nil:
		c.Type = gen.TaskContextTypeProject
	}
	return c
}

func taskAssigneeOut(t tasks.Task) nullable.Nullable[gen.UserSummary] {
	if t.Assignee == nil {
		return nullable.NewNullNullable[gen.UserSummary]()
	}
	return nullable.NewNullableWithValue(personOut(*t.Assignee))
}

func taskAssigneesOut(t tasks.Task) []gen.TaskAssignee {
	out := make([]gen.TaskAssignee, 0, len(t.Assignees))
	for _, a := range t.Assignees {
		ga := gen.TaskAssignee{Id: a.ID, Name: a.Name, IsPrimary: a.Primary}
		if a.Role != "" {
			r := gen.Role(a.Role)
			ga.Role = &r
		}
		out = append(out, ga)
	}
	if len(out) == 0 && t.Assignee != nil {
		ga := gen.TaskAssignee{Id: t.Assignee.ID, Name: t.Assignee.Name, IsPrimary: true}
		if t.Assignee.Role != "" {
			r := gen.Role(t.Assignee.Role)
			ga.Role = &r
		}
		out = append(out, ga)
	}
	return out
}

func taskOut(t tasks.Task) gen.Task {
	return gen.Task{Assignees: taskAssigneesOut(t),
		Id: t.ID, DivisionId: t.DivisionID, KpiId: taskIDOut(t.KpiID), ProjectId: taskIDOut(t.ProjectID),
		Title: t.Title, Description: nullableStr(t.Description), Status: gen.TaskStatus(t.Status),
		Priority: gen.TaskPriority(t.Priority), AssigneeId: taskIDOut(t.AssigneeID), Assignee: taskAssigneeOut(t),
		StartDate: nullableDateOut(t.StartDate), DueDate: nullableDateOut(t.DueDate), Position: t.Position,
		ChecklistTotal: t.ChecklistTotal, ChecklistDone: t.ChecklistDone, AttachmentCount: t.AttachmentCount, Context: taskContextOut(t),
		CompletedAt: nullableTimeOut(t.CompletedAt), Version: t.Version, CreatedBy: t.CreatedBy,
		CreatedAt: t.CreatedAt, UpdatedAt: t.UpdatedAt, ReviewRequired: t.ReviewRequired, RevisionRequested: t.RevisionRequested, AwaitingApproval: t.AwaitingApproval,
		Labels: taskLabelsOut(t.Labels), BoardColumnId: taskIDOut(t.BoardColumnID), ArchivedAt: nullableTimeOut(t.ArchivedAt),
	}
}

func taskLabelsOut(ls []tasks.Label) []gen.TaskLabel {
	out := make([]gen.TaskLabel, 0, len(ls))
	for _, l := range ls {
		out = append(out, gen.TaskLabel{Id: l.ID, Name: l.Name, Color: gen.LabelColor(l.Color)})
	}
	return out
}

func tasksOut(ctx context.Context, ts []tasks.Task) []gen.Task {
	out := mapItems(ts, taskOut)
	if p, ok := caller(ctx); ok {
		for i := range out {
			out[i].Permissions = taskPerms(p, ts[i])
		}
	}
	return out
}

func taskItemOut(i tasks.ChecklistItem) gen.ChecklistItem {
	return gen.ChecklistItem{
		Id: i.ID, TaskId: i.TaskID, Title: i.Title, Done: i.Done, Position: i.Position,
		DoneAt: nullableTimeOut(i.DoneAt), DoneBy: nullableOf(i.DoneBy), Version: i.Version,
		CreatedAt: i.CreatedAt, UpdatedAt: i.UpdatedAt,
	}
}

func (h *TaskHandlers) withReviewsOfAuthorizedTask(ctx context.Context, d gen.TaskDetail) (gen.TaskDetail, error) {
	rs, err := h.reviewHistoryOfAuthorizedTask(ctx, d.Id, d.AssigneeId)
	if err != nil {
		return gen.TaskDetail{}, err
	}
	d.Reviews = rs
	return d, nil
}

func taskDetailOut(ctx context.Context, t tasks.Task) gen.TaskDetail {
	b := taskOut(t)
	if p, ok := caller(ctx); ok {
		b.Permissions = taskPerms(p, t)
	}
	return gen.TaskDetail{
		Id: b.Id, DivisionId: b.DivisionId, KpiId: b.KpiId, ProjectId: b.ProjectId, Title: b.Title,
		Description: b.Description, Status: b.Status, Priority: b.Priority, AssigneeId: b.AssigneeId,
		Assignee: b.Assignee, Assignees: b.Assignees, StartDate: b.StartDate, DueDate: b.DueDate, Position: b.Position,
		ChecklistTotal: b.ChecklistTotal, ChecklistDone: b.ChecklistDone, AttachmentCount: b.AttachmentCount, Context: b.Context,
		CompletedAt: b.CompletedAt, Version: b.Version, CreatedBy: b.CreatedBy, CreatedAt: b.CreatedAt,
		UpdatedAt: b.UpdatedAt, Checklist: mapItems(t.Checklist, taskItemOut), Reviews: []gen.Review{},
		Permissions: b.Permissions, RelatedKnowledge: mapItems(t.RelatedKnowledge, relatedKnowledgeOut),
		Reviewers: peopleOut(t.Reviewers, 50), ReviewerSource: reviewerSourceOut(t.ReviewerSource),
		ReviewRequired: t.ReviewRequired, ReviewRequiredByParent: t.ParentReview, RevisionRequested: b.RevisionRequested, AwaitingApproval: b.AwaitingApproval,
		Labels: b.Labels, BoardColumnId: b.BoardColumnId, ArchivedAt: b.ArchivedAt,
		Recurrence: recurrenceOut(t.Recurrence),
	}
}

func reviewerSourceOut(s string) nullable.Nullable[gen.TaskReviewerSource] {
	if s == "" {
		return nullable.NewNullNullable[gen.TaskReviewerSource]()
	}
	return nullable.NewNullableWithValue(gen.TaskReviewerSource(s))
}

func taskPeopleIn(v *apperr.ValidationError, field string, ids *[]uuid.UUID, maxItems int) ([]uuid.UUID, bool) {
	if ids == nil {
		return nil, false
	}
	if len(*ids) > maxItems {
		v.Add(field, "too_many", "Too many entries.")
		return nil, true
	}
	out := make([]uuid.UUID, 0, len(*ids))
	for i, id := range *ids {
		switch {
		case id == uuid.Nil():
			v.Add(apperr.Index(field, i), "invalid_format", "Must be a valid id.")
		case slices.Contains(out, id):
			v.Add(apperr.Index(field, i), "not_allowed", "Listed twice.")
		default:
			out = append(out, id)
		}
	}
	return out, true
}

func taskLocation(id uuid.UUID) string { return apiBase + "/tasks/" + id.String() }

func taskIDIn(v *apperr.ValidationError, field string, n nullable.Nullable[uuid.UUID]) (*uuid.UUID, bool) {
	id, set := nullableIn(n)
	if id != nil && *id == uuid.Nil() {
		v.Add(field, "invalid_format", "Must be a valid id.")
	}
	return id, set
}

func taskDateIn(n nullable.Nullable[openapi_types.Date]) (*time.Time, bool) {
	d, set := nullableIn(n)
	if d == nil {
		return nil, set
	}
	t := dateIn(*d)
	return &t, set
}

func taskPriorityIn(v *apperr.ValidationError, p *gen.TaskPriority) *string {
	if p == nil {
		return nil
	}
	if !p.Valid() {
		v.Add("priority", "not_allowed", "Unknown priority.")
	}
	s := string(*p)
	return &s
}

func taskItemPositionIn(v *apperr.ValidationError, p *int32) {
	if p != nil && (*p < 0 || *p > tasks.MaxItemPosition) {
		v.Add("position", "out_of_range", "Must be between 0 and 1000.")
	}
}

func taskQueryIn(q *string) (*string, error) {
	if q == nil {
		return nil, nil
	}
	s := strings.TrimSpace(*q)
	if s == "" || utf8.RuneCountInString(s) > tasks.MaxQuery || !utf8.ValidString(s) || hasControl(s) {
		return nil, errParam("q", "q must be 1 to 200 characters.")
	}
	return &s, nil
}

func (h *TaskHandlers) ListTasks(ctx context.Context, req gen.ListTasksRequestObject) (gen.ListTasksResponseObject, error) {
	lq, err := listQuery(req.Params.Cursor, req.Params.Limit)
	if err != nil {
		return nil, err
	}
	pr := req.Params
	f := tasks.ListFilter{KpiID: pr.KpiId, ProjectID: pr.ProjectId, AssigneeID: pr.AssigneeId, Standalone: pr.Standalone}
	if pr.DivisionId != nil {
		d := *pr.DivisionId
		f.DivisionID = &d
	}
	if pr.Status != nil {
		if !pr.Status.Valid() {
			return nil, errParam("status", "Unknown status.")
		}
		s := string(*pr.Status)
		f.Status = &s
	}
	if f.Q, err = taskQueryIn(pr.Q); err != nil {
		return nil, err
	}
	if pr.Overdue != nil && *pr.Overdue {
		if f.KpiID != nil || f.ProjectID != nil {
			return nil, errParam("overdue", "overdue cannot be combined with kpi_id or project_id.")
		}
		f.Overdue = true
	}
	if pr.Open != nil && *pr.Open {
		if f.KpiID != nil {
			return nil, errParam("open", "open cannot be combined with kpi_id.")
		}
		f.Open = true
	}
	if pr.Sort != nil {
		if !pr.Sort.Valid() {
			return nil, errParam("sort", "Unknown sort.")
		}
		if f.Overdue {
			return nil, errParam("overdue", "overdue cannot be combined with sort.")
		}
		f.Sort = string(*pr.Sort)
		f.Board = f.Sort == tasks.SortBoard
	}
	if pr.Unassigned != nil && *pr.Unassigned {
		if f.AssigneeID != nil {
			return nil, errParam("unassigned", "unassigned cannot be combined with assignee_id.")
		}
		f.Unassigned = true
	}
	if pr.Due != nil {
		if !pr.Due.Valid() {
			return nil, errParam("due", "due must be today, overdue, week or none.")
		}
		if f.Overdue {
			return nil, errParam("due", "due cannot be combined with overdue=true.")
		}
		f.Due = string(*pr.Due)
	}
	f.LabelID = pr.LabelId
	if pr.Archived != nil {
		if !f.Board {
			return nil, errParam("archived", "archived requires sort=board.")
		}
		a := *pr.Archived
		f.Archived = &a
	}
	if pr.BoardColumnId != nil {
		if !f.Board || f.ProjectID == nil {
			return nil, errParam("board_column_id", "board_column_id requires sort=board and project_id.")
		}
		c := *pr.BoardColumnId
		f.ColumnID = &c
	}
	page, err := h.taskSvc(ctx).List(ctx, f, lq)
	if err != nil {
		return nil, err
	}
	next, prev := pageCursors(page)
	return gen.ListTasks200JSONResponse{Body: gen.TaskList{Items: tasksOut(ctx, page.Items), NextCursor: next, PrevCursor: prev},
		Headers: gen.ListTasks200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *TaskHandlers) CreateTask(ctx context.Context, req gen.CreateTaskRequestObject) (gen.CreateTaskResponseObject, error) {
	if req.Body == nil {
		return nil, errEmptyBody
	}
	b := req.Body
	v := &apperr.ValidationError{}
	in := tasks.CreateInput{DivisionID: b.DivisionId, Title: requiredName(v, "title", b.Title, taskMaxTitle), Priority: "normal"}
	if in.DivisionID == uuid.Nil() {
		v.Add("division_id", "required", "Required.")
	}
	in.KpiID, _ = taskIDIn(v, "kpi_id", b.KpiId)
	in.ProjectID, _ = taskIDIn(v, "project_id", b.ProjectId)
	in.AssigneeID, _ = taskIDIn(v, "assignee_id", b.AssigneeId)
	in.AssigneeIDs, _ = taskPeopleIn(v, "assignee_ids", b.AssigneeIds, reviewroute.MaxAssignees)
	in.ReviewerIDs, _ = taskPeopleIn(v, "reviewer_ids", b.ReviewerIds, reviewroute.MaxReviewers)
	in.Description, _ = optionalText(v, "description", b.Description, taskMaxDescription)
	if p := taskPriorityIn(v, b.Priority); p != nil {
		in.Priority = *p
	}
	in.StartDate, _ = taskDateIn(b.StartDate)
	in.DueDate, _ = taskDateIn(b.DueDate)
	in.ReviewRequired = b.ReviewRequired
	if b.Status != nil {
		if !b.Status.Valid() {
			v.Add("status", "not_allowed", "Unknown status.")
		}
		st := string(*b.Status)
		in.Status = &st
	}
	in.BoardColumnID = b.BoardColumnId
	if b.Checklist != nil {
		if len(*b.Checklist) > tasks.MaxChecklistItems {
			v.Add("checklist", "too_many", "At most 200 items.")
		} else {
			in.Checklist = make([]string, 0, len(*b.Checklist))
			for i, it := range *b.Checklist {
				in.Checklist = append(in.Checklist, requiredName(v, apperr.Index("checklist", i)+".title", it.Title, taskMaxItemTitle))
			}
		}
	}
	if err := v.OrNil(); err != nil {
		return nil, err
	}
	t, err := h.taskSvc(ctx).Create(ctx, in)
	if err != nil {
		return nil, err
	}
	return gen.CreateTask201JSONResponse{Body: taskDetailOut(ctx, t), Headers: gen.CreateTask201ResponseHeaders{
		ETag: ETag(t.Version), Location: taskLocation(t.ID), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *TaskHandlers) GetTask(ctx context.Context, req gen.GetTaskRequestObject) (gen.GetTaskResponseObject, error) {
	t, err := h.taskSvc(ctx).Get(ctx, req.TaskId)
	if err != nil {
		return nil, err
	}
	body, err := h.withReviewsOfAuthorizedTask(ctx, taskDetailOut(ctx, t))
	if err != nil {
		return nil, err
	}
	return gen.GetTask200JSONResponse{Body: body, Headers: gen.GetTask200ResponseHeaders{
		ETag: ETag(t.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *TaskHandlers) UpdateTask(ctx context.Context, req gen.UpdateTaskRequestObject) (gen.UpdateTaskResponseObject, error) {
	version, err := ParseIfMatch(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	if req.Body == nil {
		return nil, errEmptyBody
	}
	b := req.Body
	if b.Title == nil && !b.Description.IsSpecified() && b.Priority == nil && b.Status == nil && !b.AssigneeId.IsSpecified() &&
		!b.KpiId.IsSpecified() && !b.ProjectId.IsSpecified() && !b.StartDate.IsSpecified() && !b.DueDate.IsSpecified() && b.Position == nil &&
		b.AssigneeIds == nil && b.ReviewerIds == nil && b.ReviewRequired == nil {
		return nil, errNoFields()
	}
	v := &apperr.ValidationError{}
	var in tasks.Patch
	if b.Title != nil {
		s := requiredName(v, "title", *b.Title, taskMaxTitle)
		in.Title = &s
	}
	in.Description, in.SetDescription = optionalText(v, "description", b.Description, taskMaxDescription)
	in.Priority = taskPriorityIn(v, b.Priority)
	if b.Status != nil {
		if !b.Status.Valid() {
			v.Add("status", "not_allowed", "Only todo and in_progress can be set directly.")
		}
		s := string(*b.Status)
		in.Status = &s
	}
	in.AssigneeID, in.SetAssignee = taskIDIn(v, "assignee_id", b.AssigneeId)
	in.AssigneeIDs, in.SetAssignees = taskPeopleIn(v, "assignee_ids", b.AssigneeIds, reviewroute.MaxAssignees)
	in.ReviewerIDs, in.SetReviewers = taskPeopleIn(v, "reviewer_ids", b.ReviewerIds, reviewroute.MaxReviewers)
	in.KpiID, in.SetKpi = taskIDIn(v, "kpi_id", b.KpiId)
	in.ProjectID, in.SetProject = taskIDIn(v, "project_id", b.ProjectId)
	in.StartDate, in.SetStart = taskDateIn(b.StartDate)
	in.DueDate, in.SetDue = taskDateIn(b.DueDate)
	in.ReviewRequired = b.ReviewRequired
	if b.Position != nil {
		if *b.Position < 0 || *b.Position > tasks.MaxTaskPosition {
			v.Add("position", "out_of_range", "Must be between 0 and 1000000.")
		}
		in.Position = b.Position
	}
	if err := v.OrNil(); err != nil {
		return nil, err
	}
	t, err := h.taskSvc(ctx).Update(ctx, req.TaskId, version, in)
	if err != nil {
		return nil, err
	}
	body, err := h.withReviewsOfAuthorizedTask(ctx, taskDetailOut(ctx, t))
	if err != nil {
		return nil, err
	}
	return gen.UpdateTask200JSONResponse{Body: body, Headers: gen.UpdateTask200ResponseHeaders{
		ETag: ETag(t.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *TaskHandlers) DeleteTask(ctx context.Context, req gen.DeleteTaskRequestObject) (gen.DeleteTaskResponseObject, error) {
	version, present, err := ParseIfMatchOptional(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	if err := h.taskSvc(ctx).Delete(ctx, req.TaskId, version, present); err != nil {
		return nil, err
	}
	return gen.DeleteTask204Response{Headers: gen.NoContentResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *TaskHandlers) CreateChecklistItem(ctx context.Context, req gen.CreateChecklistItemRequestObject) (gen.CreateChecklistItemResponseObject, error) {
	if req.Body == nil {
		return nil, errEmptyBody
	}
	v := &apperr.ValidationError{}
	title := requiredName(v, "title", req.Body.Title, taskMaxItemTitle)
	taskItemPositionIn(v, req.Body.Position)
	if err := v.OrNil(); err != nil {
		return nil, err
	}
	it, err := h.taskSvc(ctx).CreateItem(ctx, req.TaskId, title, req.Body.Position)
	if err != nil {
		return nil, err
	}
	return gen.CreateChecklistItem201JSONResponse{Body: taskItemOut(it), Headers: gen.CreateChecklistItem201ResponseHeaders{
		ETag: ETag(it.Version), Location: taskLocation(req.TaskId) + "/checklist/" + it.ID.String(), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *TaskHandlers) UpdateChecklistItem(ctx context.Context, req gen.UpdateChecklistItemRequestObject) (gen.UpdateChecklistItemResponseObject, error) {
	version, err := ParseIfMatch(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	if req.Body == nil {
		return nil, errEmptyBody
	}
	b := req.Body
	if b.Title == nil && b.Done == nil && b.Position == nil {
		return nil, errNoFields()
	}
	v := &apperr.ValidationError{}
	in := tasks.ItemPatch{Done: b.Done, Position: b.Position}
	if b.Title != nil {
		s := requiredName(v, "title", *b.Title, taskMaxItemTitle)
		in.Title = &s
	}
	taskItemPositionIn(v, b.Position)
	if err := v.OrNil(); err != nil {
		return nil, err
	}
	it, err := h.taskSvc(ctx).UpdateItem(ctx, req.TaskId, req.ItemId, version, in)
	if err != nil {
		return nil, err
	}
	return gen.UpdateChecklistItem200JSONResponse{Body: taskItemOut(it), Headers: gen.UpdateChecklistItem200ResponseHeaders{
		ETag: ETag(it.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *TaskHandlers) DeleteChecklistItem(ctx context.Context, req gen.DeleteChecklistItemRequestObject) (gen.DeleteChecklistItemResponseObject, error) {
	version, present, err := ParseIfMatchOptional(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	if err := h.taskSvc(ctx).DeleteItem(ctx, req.TaskId, req.ItemId, version, present); err != nil {
		return nil, err
	}
	return gen.DeleteChecklistItem204Response{Headers: gen.NoContentResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}
