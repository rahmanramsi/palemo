package handlers

import (
	"context"
	"uuid"

	"github.com/oapi-codegen/nullable"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
	"github.com/palemo/palemo/v2/api/internal/reviewroute"
	"github.com/palemo/palemo/v2/api/internal/tasks"
)

func seriesLocation(id uuid.UUID) string { return apiBase + "/recurring-series/" + id.String() }

func weekdaysOut(ws []int) gen.RecurrenceWeekdays {
	out := make(gen.RecurrenceWeekdays, 0, len(ws))
	for _, w := range ws {
		out = append(out, int32(min(max(w, 1), 7)))
	}
	return out
}

func monthDayOut(d int) nullable.Nullable[int32] {
	if d == 0 {
		return nullable.NewNullNullable[int32]()
	}
	return nullable.NewNullableWithValue(int32(min(max(d, 1), 31)))
}

func recurrenceOut(r *tasks.Recurrence) nullable.Nullable[gen.RecurrenceSummary] {
	if r == nil {
		return nullable.NewNullNullable[gen.RecurrenceSummary]()
	}
	return nullable.NewNullableWithValue(gen.RecurrenceSummary{SeriesId: r.SeriesID, OccurrenceDate: dateOut(r.OccurrenceDate),
		Frequency: gen.RecurrenceFrequency(r.Rule.Frequency), Weekdays: weekdaysOut(r.Rule.Weekdays),
		MonthDay: monthDayOut(r.Rule.MonthDay), NonWorkingDayRule: gen.NonWorkingDayRule(r.Rule.NonWorkingDay), Active: r.Active})
}

func seriesOut(s tasks.Series) gen.RecurringSeries {
	out := gen.RecurringSeries{Id: s.ID, DivisionId: s.DivisionID, KpiId: nullableOf(s.KpiID), ProjectId: nullableOf(s.ProjectID),
		ParentName: nullableStr(s.ParentName), Title: s.Title, Description: nullableStr(s.Description),
		Priority: gen.TaskPriority(s.Priority), Assignees: peopleOut(s.Assignees, 10), Reviewers: peopleOut(s.Reviewers, 5),
		ReviewRequired: s.ReviewRequired, Frequency: gen.RecurrenceFrequency(s.Rule.Frequency),
		Weekdays: weekdaysOut(s.Rule.Weekdays), MonthDay: monthDayOut(s.Rule.MonthDay),
		NonWorkingDayRule: gen.NonWorkingDayRule(s.Rule.NonWorkingDay), StartDate: dateOut(s.Rule.Start),
		EndDate: nullableDateOut(s.Rule.End), DueOffsetDays: int32(min(max(s.DueOffsetDays, 0), tasks.MaxDueOffsetDays)),
		NextOccurrenceDate: nullableDateOut(s.NextOccurrence), LastOccurrenceDate: nullableDateOut(s.LastOccurrence),
		LatestTaskId: nullableOf(s.LatestTaskID), EndedAt: nullableOf(s.EndedAt),
		EndReason: nullable.NewNullNullable[gen.RecurringSeriesEndReason](), CanManage: s.CanManage,
		CreatedBy: s.CreatedBy, CreatedAt: s.CreatedAt, UpdatedAt: s.UpdatedAt, Version: s.Version}
	if s.EndReason != nil {
		out.EndReason = nullable.NewNullableWithValue(gen.RecurringSeriesEndReason(*s.EndReason))
	}
	return out
}

func frequencyIn(v *apperr.ValidationError, f gen.RecurrenceFrequency) string {
	if !f.Valid() {
		v.Add("frequency", "not_allowed", "Unknown frequency.")
	}
	return string(f)
}

func nonWorkingDayIn(v *apperr.ValidationError, r *gen.NonWorkingDayRule) string {
	if r == nil {
		return ""
	}
	if !r.Valid() {
		v.Add("non_working_day_rule", "not_allowed", "Unknown rule.")
	}
	return string(*r)
}

func weekdaysIn(v *apperr.ValidationError, ws *gen.RecurrenceWeekdays) []int {
	if ws == nil {
		return nil
	}
	if len(*ws) > 7 {
		v.Add("weekdays", "too_many", "At most 7 weekdays.")
		return nil
	}
	out := make([]int, 0, len(*ws))
	for _, w := range *ws {
		out = append(out, int(w))
	}
	return out
}

func monthDayIn(n nullable.Nullable[int32]) (*int, bool) {
	d, set := nullableIn(n)
	if d == nil {
		return nil, set
	}
	x := int(*d)
	return &x, set
}

func dueOffsetIn(v *apperr.ValidationError, d *int32) *int {
	if d == nil {
		return nil
	}
	if *d < 0 || *d > tasks.MaxDueOffsetDays {
		v.Add("due_offset_days", "out_of_range", "Must be between 0 and 31.")
	}
	x := int(*d)
	return &x
}

func (h *TaskHandlers) ListRecurringSeries(ctx context.Context, req gen.ListRecurringSeriesRequestObject) (gen.ListRecurringSeriesResponseObject, error) {
	items, err := h.taskSvc(ctx).ListSeries(ctx, tasks.SeriesFilter{DivisionID: req.Params.DivisionId,
		ProjectID: req.Params.ProjectId, KpiID: req.Params.KpiId})
	if err != nil {
		return nil, err
	}
	return gen.ListRecurringSeries200JSONResponse{Body: gen.RecurringSeriesList{Items: mapItems(items, seriesOut)},
		Headers: gen.ListRecurringSeries200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *TaskHandlers) CreateRecurringSeries(ctx context.Context, req gen.CreateRecurringSeriesRequestObject) (gen.CreateRecurringSeriesResponseObject, error) {
	if req.Body == nil {
		return nil, errEmptyBody
	}
	b := req.Body
	v := &apperr.ValidationError{}
	in := tasks.SeriesInput{DivisionID: b.DivisionId, Title: requiredName(v, "title", b.Title, taskMaxTitle), Priority: "normal"}
	if in.DivisionID == uuid.Nil() {
		v.Add("division_id", "required", "Required.")
	}
	in.KpiID, _ = taskIDIn(v, "kpi_id", b.KpiId)
	in.ProjectID, _ = taskIDIn(v, "project_id", b.ProjectId)
	in.AssigneeIDs, _ = taskPeopleIn(v, "assignee_ids", b.AssigneeIds, reviewroute.MaxAssignees)
	in.ReviewerIDs, _ = taskPeopleIn(v, "reviewer_ids", b.ReviewerIds, reviewroute.MaxReviewers)
	in.Description, _ = optionalText(v, "description", b.Description, taskMaxDescription)
	if p := taskPriorityIn(v, b.Priority); p != nil {
		in.Priority = *p
	}
	if b.ReviewRequired != nil {
		in.ReviewRequired = *b.ReviewRequired
	}
	in.Rule = tasks.Rule{Frequency: frequencyIn(v, b.Frequency), Weekdays: weekdaysIn(v, b.Weekdays),
		NonWorkingDay: nonWorkingDayIn(v, b.NonWorkingDayRule), Start: dateIn(b.StartDate)}
	if d, _ := monthDayIn(b.MonthDay); d != nil {
		in.Rule.MonthDay = *d
	}
	in.Rule.End, _ = taskDateIn(b.EndDate)
	if d := dueOffsetIn(v, b.DueOffsetDays); d != nil {
		in.DueOffsetDays = *d
	}
	if err := v.OrNil(); err != nil {
		return nil, err
	}
	s, err := h.taskSvc(ctx).CreateSeries(ctx, in)
	if err != nil {
		return nil, err
	}
	return gen.CreateRecurringSeries201JSONResponse{Body: seriesOut(s), Headers: gen.CreateRecurringSeries201ResponseHeaders{
		ETag: ETag(s.Version), Location: seriesLocation(s.ID), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *TaskHandlers) GetRecurringSeries(ctx context.Context, req gen.GetRecurringSeriesRequestObject) (gen.GetRecurringSeriesResponseObject, error) {
	s, err := h.taskSvc(ctx).GetSeries(ctx, req.SeriesId)
	if err != nil {
		return nil, err
	}
	return gen.GetRecurringSeries200JSONResponse{Body: seriesOut(s), Headers: gen.GetRecurringSeries200ResponseHeaders{
		ETag: ETag(s.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *TaskHandlers) UpdateRecurringSeries(ctx context.Context, req gen.UpdateRecurringSeriesRequestObject) (gen.UpdateRecurringSeriesResponseObject, error) {
	version, err := ParseIfMatch(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	if req.Body == nil {
		return nil, errEmptyBody
	}
	b := req.Body
	if b.Title == nil && !b.Description.IsSpecified() && b.Priority == nil && b.AssigneeIds == nil && b.ReviewerIds == nil &&
		b.ReviewRequired == nil && b.Frequency == nil && b.Weekdays == nil && !b.MonthDay.IsSpecified() &&
		b.NonWorkingDayRule == nil && !b.EndDate.IsSpecified() && b.DueOffsetDays == nil {
		return nil, errNoFields()
	}
	v := &apperr.ValidationError{}
	var in tasks.SeriesPatch
	if b.Title != nil {
		s := requiredName(v, "title", *b.Title, taskMaxTitle)
		in.Title = &s
	}
	in.Description, in.SetDescription = optionalText(v, "description", b.Description, taskMaxDescription)
	in.Priority = taskPriorityIn(v, b.Priority)
	in.AssigneeIDs, in.SetAssignees = taskPeopleIn(v, "assignee_ids", b.AssigneeIds, reviewroute.MaxAssignees)
	in.ReviewerIDs, in.SetReviewers = taskPeopleIn(v, "reviewer_ids", b.ReviewerIds, reviewroute.MaxReviewers)
	in.ReviewRequired = b.ReviewRequired
	if b.Frequency != nil {
		f := frequencyIn(v, *b.Frequency)
		in.Frequency = &f
	}
	in.Weekdays, in.SetWeekdays = weekdaysIn(v, b.Weekdays), b.Weekdays != nil
	in.MonthDay, in.SetMonthDay = monthDayIn(b.MonthDay)
	if b.NonWorkingDayRule != nil {
		r := nonWorkingDayIn(v, b.NonWorkingDayRule)
		in.NonWorkingDay = &r
	}
	in.EndDate, in.SetEndDate = taskDateIn(b.EndDate)
	in.DueOffsetDays = dueOffsetIn(v, b.DueOffsetDays)
	if err := v.OrNil(); err != nil {
		return nil, err
	}
	s, err := h.taskSvc(ctx).UpdateSeries(ctx, req.SeriesId, version, in)
	if err != nil {
		return nil, err
	}
	return gen.UpdateRecurringSeries200JSONResponse{Body: seriesOut(s), Headers: gen.UpdateRecurringSeries200ResponseHeaders{
		ETag: ETag(s.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *TaskHandlers) EndRecurringSeries(ctx context.Context, req gen.EndRecurringSeriesRequestObject) (gen.EndRecurringSeriesResponseObject, error) {
	s, err := h.taskSvc(ctx).EndSeries(ctx, req.SeriesId)
	if err != nil {
		return nil, err
	}
	return gen.EndRecurringSeries200JSONResponse{Body: seriesOut(s), Headers: gen.EndRecurringSeries200ResponseHeaders{
		ETag: ETag(s.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}
