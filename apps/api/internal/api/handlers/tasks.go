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

	"github.com/palemo/palemo/api/internal/api/gen"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/reqctx"
	"github.com/palemo/palemo/api/internal/reviewroute"
	"github.com/palemo/palemo/api/internal/tasknum"
	"github.com/palemo/palemo/api/internal/tasks"
)

type TaskHandlers struct {
	*Deps
}

func (h *TaskHandlers) taskSvc(ctx context.Context) *tasks.Service {
	rs := h.reviewSvc(ctx)
	return &tasks.Service{InTx: h.InTx, Today: func() time.Time { return h.TodayFor(ctx) }, Now: h.NowTime, Events: h.Events,
		OpenReview: rs.OpenForDone, SubmitReview: rs.SubmitCreated}
}

const (
	taskMaxTitle       = 200
	taskMaxDescription = 10000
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
		out = append(out, gen.TaskAssignee{Id: a.ID, Name: a.Name, IsPrimary: a.Primary})
	}
	if len(out) == 0 && t.Assignee != nil {
		out = append(out, gen.TaskAssignee{Id: t.Assignee.ID, Name: t.Assignee.Name, IsPrimary: true})
	}
	return out
}

func taskOut(t tasks.Task) gen.Task {
	return gen.Task{Assignees: taskAssigneesOut(t),
		Id: t.ID, Number: t.Number, Key: t.Key, DivisionId: t.DivisionID, KpiId: taskIDOut(t.KpiID), ProjectId: taskIDOut(t.ProjectID),
		Title: t.Title, Description: nullableStr(t.Description), Status: gen.TaskStatus(t.Status),
		Priority: gen.TaskPriority(t.Priority), AssigneeId: taskIDOut(t.AssigneeID), Assignee: taskAssigneeOut(t),
		StartDate: nullableDateOut(t.StartDate), DueDate: nullableDateOut(t.DueDate), Position: t.Position,
		AttachmentCount: t.AttachmentCount, Context: taskContextOut(t),
		CompletedAt: nullableTimeOut(t.CompletedAt), Version: t.Version, CreatedBy: t.CreatedBy,
		CreatedAt: t.CreatedAt, UpdatedAt: t.UpdatedAt, ReviewRequired: t.ReviewRequired, RevisionRequested: t.RevisionRequested, AwaitingApproval: t.AwaitingApproval,
		Labels: taskLabelsOut(t.Labels), BoardColumnId: taskIDOut(t.BoardColumnID), ArchivedAt: nullableTimeOut(t.ArchivedAt),
		ParentTaskId: taskIDOut(t.ParentTaskID), SubtaskProgress: gen.TaskSubtaskProgress{Done: t.SubtaskDone, Total: t.SubtaskTotal},
	}
}

func taskLabelsOut(ls []tasks.Label) []gen.TaskLabel {
	out := make([]gen.TaskLabel, 0, len(ls))
	for _, l := range ls {
		out = append(out, gen.TaskLabel{Id: l.ID, Name: l.Name, Color: gen.LabelColor(l.Color)})
	}
	return out
}

func rangeTasksOut(ctx context.Context, ts []tasks.Task) []gen.Task {
	out := tasksOut(ctx, ts)
	for i := range out {
		out[i].Parent = taskParentOut(ts[i].Parent)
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
		Id: b.Id, Number: b.Number, Key: b.Key, DivisionId: b.DivisionId, KpiId: b.KpiId, ProjectId: b.ProjectId, Title: b.Title,
		Description: b.Description, Status: b.Status, Priority: b.Priority, AssigneeId: b.AssigneeId,
		Assignee: b.Assignee, Assignees: b.Assignees, StartDate: b.StartDate, DueDate: b.DueDate, Position: b.Position,
		AttachmentCount: b.AttachmentCount, Context: b.Context,
		CompletedAt: b.CompletedAt, Version: b.Version, CreatedBy: b.CreatedBy, CreatedAt: b.CreatedAt,
		UpdatedAt: b.UpdatedAt, Reviews: []gen.Review{},
		Permissions: b.Permissions, CreatedByUser: userRefOut(&b.CreatedBy, t.CreatedByName),
		Reviewers: peopleOut(t.Reviewers, 50), ReviewerSource: reviewerSourceOut(t.ReviewerSource),
		ReviewRequired: t.ReviewRequired, RevisionRequested: b.RevisionRequested, AwaitingApproval: b.AwaitingApproval,
		Labels: b.Labels, BoardColumnId: b.BoardColumnId, ArchivedAt: b.ArchivedAt,
		Recurrence: recurrenceOut(t.Recurrence), ParentTaskId: b.ParentTaskId, SubtaskProgress: b.SubtaskProgress,
		Subtasks: tasksOut(ctx, t.Subtasks), SubtasksNextCursor: nullableStr(t.SubtasksNextCursor), Parent: taskParentOut(t.Parent),
	}
}

func taskParentOut(r *tasks.ParentRef) nullable.Nullable[gen.TaskParentRef] {
	if r == nil {
		return nullable.NewNullNullable[gen.TaskParentRef]()
	}
	return nullable.NewNullableWithValue(gen.TaskParentRef{Id: r.ID, Key: r.Key, Title: r.Title})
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

type taskFilterIn struct {
	divisionID                          uuid.UUID
	kpiID, projectID, assigneeID, label *uuid.UUID
	noProject, standalone               *bool
	overdue, open, unassigned, followed *bool
	status                              *[]gen.TaskStatus
	q                                   *string
	due                                 *string
	dueValid                            bool
}

func taskFilter(in taskFilterIn) (tasks.ListFilter, error) {
	f := tasks.ListFilter{DivisionID: in.divisionID, KpiID: in.kpiID, ProjectID: in.projectID, AssigneeID: in.assigneeID, Standalone: in.standalone}
	if in.status != nil {
		st := make([]string, 0, len(*in.status))
		for _, v := range *in.status {
			if !v.Valid() {
				return f, errParam("status", "Unknown status.")
			}
			st = append(st, string(v))
		}
		f.Statuses = tasks.NormalizeStatuses(st)
	}
	if in.noProject != nil && *in.noProject {
		if f.ProjectID != nil {
			return f, errParam("no_project", "no_project cannot be combined with project_id.")
		}
		f.NoProject = true
	}
	var err error
	if f.Q, err = taskQueryIn(in.q); err != nil {
		return f, err
	}
	if in.overdue != nil && *in.overdue {
		if f.KpiID != nil || f.ProjectID != nil {
			return f, errParam("overdue", "overdue cannot be combined with kpi_id or project_id.")
		}
		f.Overdue = true
	}
	if in.open != nil && *in.open {
		if f.KpiID != nil {
			return f, errParam("open", "open cannot be combined with kpi_id.")
		}
		f.Open = true
	}
	if in.unassigned != nil && *in.unassigned {
		if f.AssigneeID != nil {
			return f, errParam("unassigned", "unassigned cannot be combined with assignee_id.")
		}
		f.Unassigned = true
	}
	if in.due != nil {
		if !in.dueValid {
			return f, errParam("due", "due must be today, overdue, week or none.")
		}
		if f.Overdue {
			return f, errParam("due", "due cannot be combined with overdue=true.")
		}
		f.Due = *in.due
	}
	f.LabelID = in.label
	f.Followed = in.followed != nil && *in.followed
	return f, nil
}

func taskRange(ctx context.Context, pr gen.ListTasksParams) (*tasks.DateRange, bool, error) {
	withSubtasks := pr.IncludeSubtasks != nil && *pr.IncludeSubtasks
	if pr.RangeFrom == nil && pr.RangeTo == nil {
		if withSubtasks {
			return nil, false, errParam("include_subtasks", "include_subtasks requires range_from and range_to.")
		}
		return nil, false, nil
	}
	if pr.RangeFrom == nil || pr.RangeTo == nil {
		return nil, false, errParam("range_from", "range_from and range_to are required together.")
	}
	r := tasks.DateRange{From: dateIn(*pr.RangeFrom), To: dateIn(*pr.RangeTo)}
	if !r.Valid() {
		return nil, false, errParam("range_from", "The range must be 1 to 42 days.")
	}
	if (pr.Overdue != nil && *pr.Overdue) || pr.Due != nil || pr.ParentId != nil || pr.Archived != nil || pr.BoardColumnId != nil ||
		(pr.Sort != nil && *pr.Sort != gen.ListTasksParamsSortDue) {
		return nil, false, errParam("range_from", "A range cannot be combined with overdue, due, parent_id, archived, board_column_id or another sort.")
	}
	if withSubtasks {
		p, ok := caller(ctx)
		if !ok || pr.AssigneeId == nil || *pr.AssigneeId != p.UserID {
			return nil, false, errParam("include_subtasks", "include_subtasks requires assignee_id of the caller.")
		}
	}
	return &r, withSubtasks, nil
}

func (h *TaskHandlers) ListTasks(ctx context.Context, req gen.ListTasksRequestObject) (gen.ListTasksResponseObject, error) {
	lq, err := listQuery(req.Params.Cursor, req.Params.Limit)
	if err != nil {
		return nil, err
	}
	pr := req.Params
	if pr.ParentId != nil {
		if pr.KpiId != nil || pr.ProjectId != nil || pr.NoProject != nil || pr.AssigneeId != nil || pr.Standalone != nil || pr.Q != nil ||
			pr.Overdue != nil || pr.Open != nil || pr.Unassigned != nil || pr.Due != nil || pr.LabelId != nil ||
			pr.Followed != nil || pr.Archived != nil || pr.BoardColumnId != nil || (pr.Sort != nil && *pr.Sort == gen.ListTasksParamsSortBoard) {
			return nil, errParam("parent_id", "parent_id combines only with status, sort, cursor and limit.")
		}
	}
	in := taskFilterIn{divisionID: pr.DivisionId, kpiID: pr.KpiId, projectID: pr.ProjectId, assigneeID: pr.AssigneeId, label: pr.LabelId,
		noProject: pr.NoProject, standalone: pr.Standalone, overdue: pr.Overdue, open: pr.Open, unassigned: pr.Unassigned,
		followed: pr.Followed, status: pr.Status, q: pr.Q}
	if pr.Due != nil {
		d := string(*pr.Due)
		in.due, in.dueValid = &d, pr.Due.Valid()
	}
	f, err := taskFilter(in)
	if err != nil {
		return nil, err
	}
	if f.Range, f.IncludeSubtasks, err = taskRange(ctx, pr); err != nil {
		return nil, err
	}
	f.ParentID = pr.ParentId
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
	if pr.Archived != nil {
		if !f.Board {
			return nil, errParam("archived", "archived requires sort=board.")
		}
		a := *pr.Archived
		f.Archived = &a
	}
	if pr.BoardColumnId != nil {
		if f.NoProject {
			return nil, errParam("no_project", "no_project cannot be combined with board_column_id.")
		}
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
	items := tasksOut
	if f.Range != nil {
		items = rangeTasksOut
	}
	return gen.ListTasks200JSONResponse{Body: gen.TaskList{Items: items(ctx, page.Items), NextCursor: next, PrevCursor: prev},
		Headers: gen.ListTasks200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *TaskHandlers) GetTaskBoard(ctx context.Context, req gen.GetTaskBoardRequestObject) (gen.GetTaskBoardResponseObject, error) {
	pr := req.Params
	limit := tasks.MaxBoardLaneLimit
	if pr.Limit != nil {
		if *pr.Limit < 1 || *pr.Limit > tasks.MaxBoardLaneLimit {
			return nil, errParam("limit", "limit must be between 1 and 50.")
		}
		limit = int(*pr.Limit)
	}
	in := taskFilterIn{divisionID: pr.DivisionId, projectID: pr.ProjectId, assigneeID: pr.AssigneeId, label: pr.LabelId, open: pr.Open,
		unassigned: pr.Unassigned, followed: pr.Followed, status: pr.Status, q: pr.Q}
	if pr.Due != nil {
		d := string(*pr.Due)
		in.due, in.dueValid = &d, pr.Due.Valid()
	}
	f, err := taskFilter(in)
	if err != nil {
		return nil, err
	}
	var columns []uuid.UUID
	if pr.BoardColumnId != nil {
		columns = *pr.BoardColumnId
	}
	if (len(f.Statuses) == 0) == (len(columns) == 0) {
		return nil, errParam("status", "Exactly one of status and board_column_id is required.")
	}
	if len(columns) > 0 && f.ProjectID == nil {
		return nil, errParam("board_column_id", "board_column_id requires project_id.")
	}
	if len(columns) > tasks.MaxBoardLanes || repeats(columns) {
		return nil, errParam("board_column_id", "board_column_id must be 1 to 12 different columns.")
	}
	lanes, err := h.taskSvc(ctx).Board(ctx, f, columns, limit)
	if err != nil {
		return nil, err
	}
	out := make([]gen.TaskBoardLane, 0, len(lanes))
	for _, lane := range lanes {
		next, _ := pageCursors(lane.Page)
		out = append(out, gen.TaskBoardLane{Status: gen.TaskStatus(lane.Status), BoardColumnId: nullableOf(lane.ColumnID),
			Items: tasksOut(ctx, lane.Page.Items), NextCursor: next})
	}
	return gen.GetTaskBoard200JSONResponse{Body: gen.TaskBoard{Lanes: out},
		Headers: gen.GetTaskBoard200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func repeats(ids []uuid.UUID) bool {
	seen := make(map[uuid.UUID]struct{}, len(ids))
	for _, id := range ids {
		seen[id] = struct{}{}
	}
	return len(seen) < len(ids)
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
	in.Description, _ = optionalMarkdown(v, "description", b.Description, taskMaxDescription)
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
	in.ParentTaskID, _ = taskIDIn(v, "parent_task_id", b.ParentTaskId)
	if in.ParentTaskID != nil && in.BoardColumnID != nil {
		v.Add("board_column_id", "not_allowed", "A sub-task has no board column.")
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

func (h *TaskHandlers) GetTaskByKey(ctx context.Context, req gen.GetTaskByKeyRequestObject) (gen.GetTaskByKeyResponseObject, error) {
	if _, _, ok := tasknum.ParseKey(req.Params.Key); !ok {
		return nil, errParam("key", "key must be a task number such as KEU-123.")
	}
	t, err := h.taskSvc(ctx).GetByKey(ctx, req.Params.DivisionId, req.Params.Key)
	if err != nil {
		return nil, err
	}
	body, err := h.withReviewsOfAuthorizedTask(ctx, taskDetailOut(ctx, t))
	if err != nil {
		return nil, err
	}
	return gen.GetTaskByKey200JSONResponse{Body: body, Headers: gen.GetTaskByKey200ResponseHeaders{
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
		b.AssigneeIds == nil && b.ReviewerIds == nil && b.ReviewRequired == nil && !b.ParentTaskId.IsSpecified() {
		return nil, errNoFields()
	}
	v := &apperr.ValidationError{}
	var in tasks.Patch
	if b.Title != nil {
		s := requiredName(v, "title", *b.Title, taskMaxTitle)
		in.Title = &s
	}
	in.Description, in.SetDescription = optionalMarkdown(v, "description", b.Description, taskMaxDescription)
	in.Priority = taskPriorityIn(v, b.Priority)
	if b.Status != nil {
		if !b.Status.Valid() {
			v.Add("status", "not_allowed", "Only backlog, todo, in_progress and blocked can be set directly.")
		}
		s := string(*b.Status)
		in.Status = &s
	}
	in.AssigneeID, in.SetAssignee = taskIDIn(v, "assignee_id", b.AssigneeId)
	in.AssigneeIDs, in.SetAssignees = taskPeopleIn(v, "assignee_ids", b.AssigneeIds, reviewroute.MaxAssignees)
	in.ReviewerIDs, in.SetReviewers = taskPeopleIn(v, "reviewer_ids", b.ReviewerIds, reviewroute.MaxReviewers)
	in.KpiID, in.SetKpi = taskIDIn(v, "kpi_id", b.KpiId)
	in.ProjectID, in.SetProject = taskIDIn(v, "project_id", b.ProjectId)
	in.ParentTaskID, in.SetParent = taskIDIn(v, "parent_task_id", b.ParentTaskId)
	in.StartDate, in.SetStart = taskDateIn(b.StartDate)
	in.DueDate, in.SetDue = taskDateIn(b.DueDate)
	in.ReviewRequired = b.ReviewRequired
	in.UndoContextChange = b.UndoContextChange != nil && *b.UndoContextChange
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

func (h *TaskHandlers) RestoreTask(ctx context.Context, req gen.RestoreTaskRequestObject) (gen.RestoreTaskResponseObject, error) {
	t, err := h.taskSvc(ctx).Restore(ctx, req.TaskId)
	if err != nil {
		return nil, err
	}
	body, err := h.withReviewsOfAuthorizedTask(ctx, taskDetailOut(ctx, t))
	if err != nil {
		return nil, err
	}
	return gen.RestoreTask200JSONResponse{Body: body, Headers: gen.RestoreTask200ResponseHeaders{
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
