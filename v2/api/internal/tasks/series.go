package tasks

import (
	"context"
	"errors"
	"slices"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/org"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
)

const (
	CodeRecurringSeriesLimit = "recurring_series_limit"
	CodeRecurringSeriesEnded = "recurring_series_ended"

	MaxActiveSeriesPerTenant = 500
	MaxDueOffsetDays         = 31

	EndStopped          = "stopped"
	EndProjectClosed    = "project_closed"
	EndParentRemoved    = "parent_removed"
	EndDivisionArchived = "division_archived"
	EndEndDate          = "end_date"
)

var (
	errSeriesLimit = apperr.New(apperr.ErrConflict, CodeRecurringSeriesLimit,
		"The organization already has 500 active recurring series. Stop one first.")
	errSeriesEnded = apperr.New(apperr.ErrConflict, CodeRecurringSeriesEnded,
		"The recurring series has ended.")
)

type Series struct {
	ID             uuid.UUID
	DivisionID     uuid.UUID
	KpiID          *uuid.UUID
	ProjectID      *uuid.UUID
	ParentName     *string
	Title          string
	Description    *string
	Priority       string
	Assignees      []org.Person
	Reviewers      []org.Person
	ReviewRequired bool
	Rule           Rule
	DueOffsetDays  int
	NextOccurrence *time.Time
	LastOccurrence *time.Time
	LatestTaskID   *uuid.UUID
	EndedAt        *time.Time
	EndReason      *string
	CanManage      bool
	CreatedBy      uuid.UUID
	CreatedAt      time.Time
	UpdatedAt      time.Time
	Version        int32
}

type Recurrence struct {
	SeriesID       uuid.UUID
	OccurrenceDate time.Time
	Rule           Rule
	Active         bool
}

type SeriesInput struct {
	DivisionID     uuid.UUID
	KpiID          *uuid.UUID
	ProjectID      *uuid.UUID
	Title          string
	Description    *string
	Priority       string
	AssigneeIDs    []uuid.UUID
	ReviewerIDs    []uuid.UUID
	ReviewRequired bool
	Rule           Rule
	DueOffsetDays  int
}

type SeriesPatch struct {
	Title          *string
	Description    *string
	SetDescription bool
	Priority       *string
	AssigneeIDs    []uuid.UUID
	SetAssignees   bool
	ReviewerIDs    []uuid.UUID
	SetReviewers   bool
	ReviewRequired *bool
	Frequency      *string
	Weekdays       []int
	SetWeekdays    bool
	MonthDay       *int
	SetMonthDay    bool
	NonWorkingDay  *string
	EndDate        *time.Time
	SetEndDate     bool
	DueOffsetDays  *int
}

func NormalizeRule(r Rule) (Rule, error) {
	v := &apperr.ValidationError{}
	switch r.Frequency {
	case FrequencyDaily, FrequencyWeekly, FrequencyMonthly:
	default:
		v.Add("frequency", "not_allowed", "Unknown frequency.")
	}
	switch r.NonWorkingDay {
	case "":
		r.NonWorkingDay = NonWorkingDayNone
	case NonWorkingDayNone, NonWorkingDayNext:
	default:
		v.Add("non_working_day_rule", "not_allowed", "Unknown rule.")
	}
	days := []int{}
	if r.Frequency == FrequencyWeekly {
		for _, d := range r.Weekdays {
			if d < 1 || d > 7 {
				v.Add("weekdays", "out_of_range", "Weekdays are 1 (Monday) to 7 (Sunday).")
				break
			}
			if !slices.Contains(days, d) {
				days = append(days, d)
			}
		}
		if len(days) == 0 {
			v.Add("weekdays", "required", "Pick at least one weekday.")
		}
		slices.Sort(days)
	}
	r.Weekdays = days
	if r.Frequency == FrequencyMonthly {
		if r.MonthDay < 1 || r.MonthDay > 31 {
			v.Add("month_day", "required", "Pick a day of the month from 1 to 31.")
		}
	} else {
		r.MonthDay = 0
	}
	r.Start = civil(r.Start)
	if r.End != nil {
		e := civil(*r.End)
		r.End = &e
		if e.Before(r.Start) {
			v.Add("end_date", "not_allowed", "The end date must be on or after the start date.")
		}
	}
	return r, v.OrNil()
}

func dateOf(d pgtype.Date) time.Time { return civil(d.Time) }

func pgDay(t time.Time) pgtype.Date { return pgtype.Date{Time: civil(t), Valid: true} }

func pgDayPtr(t *time.Time) pgtype.Date {
	if t == nil {
		return pgtype.Date{}
	}
	return pgDay(*t)
}

func weekdaysIn(ws []int16) []int {
	out := make([]int, 0, len(ws))
	for _, w := range ws {
		out = append(out, int(w))
	}
	return out
}

func weekdaysOut(ws []int) []int16 {
	out := make([]int16, 0, len(ws))
	for _, w := range ws {
		out = append(out, int16(min(max(w, 0), 7)))
	}
	return out
}

func monthDayOut(d int) pgtype.Int2 {
	if d == 0 {
		return pgtype.Int2{}
	}
	return pgtype.Int2{Int16: int16(min(max(d, 1), 31)), Valid: true}
}

func ruleFrom(freq string, ws []int16, md pgtype.Int2, nwd string, start, end pgtype.Date) Rule {
	r := Rule{Frequency: freq, Weekdays: weekdaysIn(ws), NonWorkingDay: nwd, Start: dateOf(start)}
	if md.Valid {
		r.MonthDay = int(md.Int16)
	}
	if end.Valid {
		e := dateOf(end)
		r.End = &e
	}
	return r
}

type seriesRow = q.GetRecurringSeriesRow

func (s *Service) seriesFrom(p authz.Principal, r seriesRow, names map[uuid.UUID]org.Person) Series {
	out := Series{ID: r.ID, DivisionID: r.DivisionID, KpiID: r.KpiID, ProjectID: r.ProjectID, Title: r.Title,
		Description: textPtr(r.Description), Priority: r.Priority, ReviewRequired: r.ReviewRequired,
		Rule:          ruleFrom(r.Frequency, r.Weekdays, r.MonthDay, r.NonWorkingDayRule, r.StartDate, r.EndDate),
		DueOffsetDays: int(r.DueOffsetDays), LastOccurrence: datePtr(r.LastOccurrenceDate), EndedAt: tsPtr(r.EndedAt),
		EndReason: textPtr(r.EndReason), CreatedBy: r.CreatedBy, CreatedAt: r.CreatedAt.Time.UTC(),
		UpdatedAt: r.UpdatedAt.Time.UTC(), Version: r.Version, Assignees: []org.Person{}, Reviewers: []org.Person{}}
	if r.KpiName.Valid {
		out.ParentName = &r.KpiName.String
	} else if r.ProjectName.Valid {
		out.ParentName = &r.ProjectName.String
	}
	if r.LatestTaskID != uuid.Nil() {
		id := r.LatestTaskID
		out.LatestTaskID = &id
	}
	for _, id := range r.AssigneeIds {
		if n, ok := names[id]; ok {
			out.Assignees = append(out.Assignees, n)
		}
	}
	for _, id := range r.ReviewerIds {
		if n, ok := names[id]; ok {
			out.Reviewers = append(out.Reviewers, n)
		}
	}
	out.CanManage = authz.Decide(p, authz.ActionTaskManage, authz.Resource{DivisionID: r.DivisionID,
		IsCreator: r.CreatedBy == p.UserID}).Allowed()
	if out.EndedAt == nil {
		from := s.Today()
		if out.LastOccurrence != nil && !out.LastOccurrence.Before(civil(from)) {
			from = out.LastOccurrence.AddDate(0, 0, 1)
		}
		if next, ok := out.Rule.Next(from); ok {
			out.NextOccurrence = &next
		}
	}
	return out
}

func seriesNames(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, rows []seriesRow) (map[uuid.UUID]org.Person, error) {
	ids := []uuid.UUID{}
	for _, r := range rows {
		for _, id := range slices.Concat(r.AssigneeIds, r.ReviewerIds) {
			if !slices.Contains(ids, id) {
				ids = append(ids, id)
			}
		}
	}
	out := map[uuid.UUID]org.Person{}
	if len(ids) == 0 {
		return out, nil
	}
	people, err := qq.CollabUserNames(ctx, q.CollabUserNamesParams{TenantID: tenantID, Ids: ids})
	if err != nil {
		return nil, err
	}
	for _, u := range people {
		out[u.ID] = person(u.ID, u.DisplayName, u.TenantRole)
	}
	return out, nil
}

func (s *Service) loadSeries(ctx context.Context, qq *q.Queries, p authz.Principal, id uuid.UUID) (Series, error) {
	r, err := qq.GetRecurringSeries(ctx, q.GetRecurringSeriesParams{TenantID: p.TenantID, ID: id})
	if err != nil {
		return Series{}, notFoundIfNoRows(err)
	}
	names, err := seriesNames(ctx, qq, p.TenantID, []seriesRow{r})
	if err != nil {
		return Series{}, err
	}
	return s.seriesFrom(p, r, names), nil
}

func seriesFields(r Series) audit.Fields {
	ids := func(ps []org.Person) []string {
		out := make([]string, 0, len(ps))
		for _, p := range ps {
			out = append(out, p.ID.String())
		}
		return out
	}
	f := audit.Fields{
		"division_id": r.DivisionID.String(), "kpi_id": idStr(r.KpiID), "project_id": idStr(r.ProjectID),
		"title": r.Title, "priority": r.Priority, "assignee_ids": ids(r.Assignees), "reviewer_ids": ids(r.Reviewers),
		"review_required": r.ReviewRequired, "frequency": r.Rule.Frequency, "weekdays": r.Rule.Weekdays,
		"month_day": r.Rule.MonthDay, "non_working_day_rule": r.Rule.NonWorkingDay,
		"start_date": dateStr(&r.Rule.Start), "end_date": dateStr(r.Rule.End), "due_offset_days": r.DueOffsetDays,
		"version": r.Version,
	}
	audit.PutText(f, "description", r.Description)
	if r.EndReason != nil {
		f["end_reason"] = *r.EndReason
	}
	return f
}

func (s *Service) requireSeriesRead(ctx context.Context, p authz.Principal, divisionID uuid.UUID) error {
	if !p.CanReadDivision(divisionID) {
		return apperr.ErrNotFound
	}
	return authz.Require(ctx, authz.ActionTaskRead, authz.Resource{DivisionID: divisionID})
}

func (s *Service) GetSeries(ctx context.Context, id uuid.UUID) (Series, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Series{}, err
	}
	var out Series
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		r, err := qq.GetRecurringSeries(ctx, q.GetRecurringSeriesParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if err := s.requireSeriesRead(ctx, p, r.DivisionID); err != nil {
			return err
		}
		names, err := seriesNames(ctx, qq, p.TenantID, []seriesRow{r})
		if err != nil {
			return err
		}
		out = s.seriesFrom(p, r, names)
		return nil
	})
	return out, err
}

type SeriesFilter struct {
	DivisionID uuid.UUID
	ProjectID  *uuid.UUID
	KpiID      *uuid.UUID
}

func (s *Service) ListSeries(ctx context.Context, f SeriesFilter) ([]Series, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return nil, err
	}
	sc, ok := authz.ScopeFrom(ctx)
	if !ok || sc.DivisionID != f.DivisionID {
		return nil, apperr.ErrNotFound
	}
	if err := authz.Require(ctx, authz.ActionTaskList, authz.Resource{DivisionID: sc.DivisionID}); err != nil {
		return nil, err
	}
	var out []Series
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := liveDivision(ctx, qq, p.TenantID, sc.DivisionID); err != nil {
			return err
		}
		rows, err := qq.ListActiveRecurringSeries(ctx, q.ListActiveRecurringSeriesParams{TenantID: p.TenantID,
			DivisionID: sc.DivisionID, ProjectID: f.ProjectID, KpiID: f.KpiID})
		if err != nil {
			return err
		}
		conv := make([]seriesRow, 0, len(rows))
		for _, r := range rows {
			conv = append(conv, seriesRow(r))
		}
		names, err := seriesNames(ctx, qq, p.TenantID, conv)
		if err != nil {
			return err
		}
		out = make([]Series, 0, len(conv))
		for _, r := range conv {
			out = append(out, s.seriesFrom(p, r, names))
		}
		return nil
	})
	return out, err
}

func (s *Service) checkSeriesPeople(ctx context.Context, qq *q.Queries, p authz.Principal, divisionID uuid.UUID,
	creator bool, pics, reviewers, current []uuid.UUID, reviewersChanged bool) error {
	if err := checkAssignees(ctx, qq, p.TenantID, divisionID, pics, "assignee_ids"); err != nil {
		return err
	}
	if len(reviewers) == 0 || !reviewersChanged {
		return nil
	}
	if err := authz.Require(ctx, authz.ActionSeriesSetReviewers, authz.Resource{DivisionID: divisionID, IsCreator: creator,
		IsAssignee: slices.Contains(pics, p.UserID)}); err != nil {
		return asForbidden(err)
	}
	return checkReviewers(ctx, qq, p, divisionID, reviewers, current, pics)
}

func (s *Service) CreateSeries(ctx context.Context, in SeriesInput) (Series, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Series{}, err
	}
	if in.KpiID != nil && in.ProjectID != nil {
		return Series{}, errParentConflict
	}
	rule, err := NormalizeRule(in.Rule)
	if err != nil {
		return Series{}, err
	}
	today := civil(s.Today())
	if rule.Start.Before(today) {
		return Series{}, ruleErr(apperr.ErrValidation, CodeDateRangeInvalid, "start_date", "The start date cannot be in the past.")
	}
	if _, err := authz.DivisionScope(ctx, in.DivisionID); err != nil {
		return Series{}, err
	}
	var out Series
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if in.KpiID != nil {
			if err := s.requireKpiTaskCreate(ctx, qq, p, *in.KpiID, &in.DivisionID); err != nil {
				return err
			}
		} else if err := authz.Require(ctx, authz.ActionTaskCreate, authz.Resource{DivisionID: in.DivisionID}); err != nil {
			return asForbidden(err)
		}
		if _, err := qq.GetDivision(ctx, q.GetDivisionParams{TenantID: p.TenantID, ID: in.DivisionID}); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return fieldNotFound("division_id")
			}
			return err
		}
		if in.ProjectID != nil {
			if err := checkProject(ctx, qq, p, *in.ProjectID, in.DivisionID); err != nil {
				return err
			}
		}
		if err := s.checkSeriesPeople(ctx, qq, p, in.DivisionID, true, in.AssigneeIDs, in.ReviewerIDs, nil, true); err != nil {
			return err
		}
		n, err := qq.CountActiveRecurringSeries(ctx, p.TenantID)
		if err != nil {
			return err
		}
		if n >= MaxActiveSeriesPerTenant {
			return errSeriesLimit
		}
		id, err := qq.InsertRecurringSeries(ctx, q.InsertRecurringSeriesParams{TenantID: p.TenantID,
			DivisionID: in.DivisionID, KpiID: in.KpiID, ProjectID: in.ProjectID, Title: in.Title,
			Description: ptrText(in.Description), Priority: in.Priority, AssigneeIds: nonNilIDs(in.AssigneeIDs),
			ReviewerIds: nonNilIDs(in.ReviewerIDs), ReviewRequired: in.ReviewRequired, Frequency: rule.Frequency,
			Weekdays: weekdaysOut(rule.Weekdays), MonthDay: monthDayOut(rule.MonthDay), NonWorkingDayRule: rule.NonWorkingDay,
			StartDate: pgDay(rule.Start), EndDate: pgDayPtr(rule.End), DueOffsetDays: int16(min(max(in.DueOffsetDays, 0), MaxDueOffsetDays)),
			CreatedBy: p.UserID})
		if err != nil {
			return err
		}
		created, err := s.loadSeries(ctx, qq, p, id)
		if err != nil {
			return err
		}
		if err := audit.Record(ctx, tx, audit.Event{Action: "recurring_series.create", EntityType: audit.EntityRecurringSeries,
			EntityID: id, After: seriesFields(created)}); err != nil {
			return err
		}
		if d, ok := rule.Due(today, nil); ok && d.Equal(today) {
			locked, err := qq.LockRecurringSeries(ctx, q.LockRecurringSeriesParams{TenantID: p.TenantID, ID: id})
			if err != nil {
				return err
			}
			if _, err := s.createOccurrence(ctx, tx, p.TenantID, locked, today, false); err != nil {
				return err
			}
		}
		out, err = s.loadSeries(ctx, qq, p, id)
		return err
	})
	return out, err
}

func nonNilIDs(ids []uuid.UUID) []uuid.UUID {
	if ids == nil {
		return []uuid.UUID{}
	}
	return ids
}

func (s *Service) lockManagedSeries(ctx context.Context, qq *q.Queries, p authz.Principal, id uuid.UUID) (q.LockRecurringSeriesRow, error) {
	cur, err := qq.LockRecurringSeries(ctx, q.LockRecurringSeriesParams{TenantID: p.TenantID, ID: id})
	if err != nil {
		return cur, notFoundIfNoRows(err)
	}
	if err := s.requireSeriesRead(ctx, p, cur.DivisionID); err != nil {
		return cur, err
	}
	return cur, asForbidden(authz.Require(ctx, authz.ActionTaskManage, authz.Resource{DivisionID: cur.DivisionID,
		IsCreator: cur.CreatedBy == p.UserID}))
}

func (s *Service) UpdateSeries(ctx context.Context, id uuid.UUID, version int32, in SeriesPatch) (Series, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Series{}, err
	}
	var out Series
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		cur, err := s.lockManagedSeries(ctx, qq, p, id)
		if err != nil {
			return err
		}
		if cur.Version != version {
			return ErrVersionMismatch
		}
		if cur.EndedAt.Valid {
			return errSeriesEnded
		}
		before, err := s.loadSeries(ctx, qq, p, id)
		if err != nil {
			return err
		}
		rule := ruleFrom(cur.Frequency, cur.Weekdays, cur.MonthDay, cur.NonWorkingDayRule, cur.StartDate, cur.EndDate)
		if in.Frequency != nil {
			rule.Frequency = *in.Frequency
		}
		if in.SetWeekdays {
			rule.Weekdays = in.Weekdays
		}
		if in.SetMonthDay {
			rule.MonthDay = 0
			if in.MonthDay != nil {
				rule.MonthDay = *in.MonthDay
			}
		}
		if in.NonWorkingDay != nil {
			rule.NonWorkingDay = *in.NonWorkingDay
		}
		if in.SetEndDate {
			rule.End = in.EndDate
		}
		if rule, err = NormalizeRule(rule); err != nil {
			return err
		}
		title, desc, prio := cur.Title, textPtr(cur.Description), cur.Priority
		if in.Title != nil {
			title = *in.Title
		}
		if in.SetDescription {
			desc = in.Description
		}
		if in.Priority != nil {
			prio = *in.Priority
		}
		pics, reviewers := cur.AssigneeIds, cur.ReviewerIds
		if in.SetAssignees {
			pics = nonNilIDs(in.AssigneeIDs)
		}
		if in.SetReviewers {
			reviewers = nonNilIDs(in.ReviewerIDs)
		}
		if in.SetAssignees || in.SetReviewers {
			if err := s.checkSeriesPeople(ctx, qq, p, cur.DivisionID, cur.CreatedBy == p.UserID, pics, reviewers, cur.ReviewerIds,
				in.SetReviewers || in.SetAssignees); err != nil {
				return err
			}
		}
		reviewRequired := cur.ReviewRequired
		if in.ReviewRequired != nil {
			reviewRequired = *in.ReviewRequired
		}
		offset := int(cur.DueOffsetDays)
		if in.DueOffsetDays != nil {
			offset = min(max(*in.DueOffsetDays, 0), MaxDueOffsetDays)
		}
		if err := qq.UpdateRecurringSeries(ctx, q.UpdateRecurringSeriesParams{TenantID: p.TenantID, ID: id, Title: title,
			Description: ptrText(desc), Priority: prio, AssigneeIds: pics, ReviewerIds: reviewers,
			ReviewRequired: reviewRequired, Frequency: rule.Frequency, Weekdays: weekdaysOut(rule.Weekdays),
			MonthDay: monthDayOut(rule.MonthDay), NonWorkingDayRule: rule.NonWorkingDay, EndDate: pgDayPtr(rule.End),
			DueOffsetDays: int16(offset)}); err != nil {
			return err
		}
		if out, err = s.loadSeries(ctx, qq, p, id); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Event{Action: "recurring_series.update", EntityType: audit.EntityRecurringSeries,
			EntityID: id, Before: seriesFields(before), After: seriesFields(out)})
	})
	return out, err
}

func (s *Service) EndSeries(ctx context.Context, id uuid.UUID) (Series, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Series{}, err
	}
	var out Series
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		cur, err := s.lockManagedSeries(ctx, qq, p, id)
		if err != nil {
			return err
		}
		if cur.EndedAt.Valid {
			out, err = s.loadSeries(ctx, qq, p, id)
			return err
		}
		before, err := s.loadSeries(ctx, qq, p, id)
		if err != nil {
			return err
		}
		if _, err := qq.EndRecurringSeries(ctx, q.EndRecurringSeriesParams{TenantID: p.TenantID, ID: id, EndedBy: &p.UserID,
			EndReason: pgtype.Text{String: EndStopped, Valid: true}}); err != nil {
			return err
		}
		if out, err = s.loadSeries(ctx, qq, p, id); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Event{Action: "recurring_series.end", EntityType: audit.EntityRecurringSeries,
			EntityID: id, Before: seriesFields(before), After: seriesFields(out)})
	})
	return out, err
}

func taskRecurrence(ctx context.Context, qq *q.Queries, tenantID, taskID uuid.UUID) (*Recurrence, error) {
	r, err := qq.TaskRecurrence(ctx, q.TaskRecurrenceParams{TenantID: tenantID, TaskID: taskID})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	rule := Rule{Frequency: r.Frequency, Weekdays: weekdaysIn(r.Weekdays), NonWorkingDay: r.NonWorkingDayRule}
	if r.MonthDay.Valid {
		rule.MonthDay = int(r.MonthDay.Int16)
	}
	return &Recurrence{SeriesID: r.ID, OccurrenceDate: dateOf(r.OccurrenceDate), Rule: rule, Active: r.Active}, nil
}
