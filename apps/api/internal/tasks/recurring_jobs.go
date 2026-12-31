package tasks

import (
	"context"
	"errors"
	"log/slog"
	"slices"
	"strconv"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/riverqueue/river"

	"github.com/palemo/palemo/api/internal/audit"
	"github.com/palemo/palemo/api/internal/collab"
	"github.com/palemo/palemo/api/internal/org"
	"github.com/palemo/palemo/api/internal/platform/db"
	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/platform/jobs"
	"github.com/palemo/palemo/api/internal/platform/reqctx"
	"github.com/palemo/palemo/api/internal/platform/tz"
	"github.com/palemo/palemo/api/internal/tasknum"
)

const (
	recurringTickEvery     = 15 * time.Minute
	recurringMaxAttempts   = 5
	recurringTenantsPage   = 200
	DueSoonLocalHour       = 6
	recurringRequestPrefix = "recurring-"
)

type RecurringTickArgs struct {
	TenantID   uuid.UUID `json:"tenant_id"`
	DivisionID uuid.UUID `json:"division_id"`
}

func (RecurringTickArgs) Kind() string { return "recurring_tick" }

func (RecurringTickArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{MaxAttempts: recurringMaxAttempts, UniqueOpts: river.UniqueOpts{ByArgs: true, ByPeriod: recurringTickEvery}}
}

type OccurrenceArgs struct {
	TenantID   uuid.UUID `json:"tenant_id"`
	DivisionID uuid.UUID `json:"division_id"`
	SeriesID   uuid.UUID `json:"series_id"`
	Date       string    `json:"date"`
}

var errNoDivision = errors.New("tasks: recurring job without division_id")

func (OccurrenceArgs) Kind() string { return "recurring_occurrence" }

func (OccurrenceArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{MaxAttempts: recurringMaxAttempts, UniqueOpts: river.UniqueOpts{ByArgs: true}}
}

type RecurringDeps struct {
	Pool   *pgxpool.Pool
	Logger *slog.Logger
	Now    func() time.Time
}

func (d RecurringDeps) now() time.Time {
	if d.Now != nil {
		return d.Now()
	}
	return time.Now()
}

type tickWorker struct {
	river.WorkerDefaults[RecurringTickArgs]
	d RecurringDeps
}

func (w *tickWorker) Work(ctx context.Context, j *river.Job[RecurringTickArgs]) error {
	client, err := river.ClientFromContextSafely[pgx.Tx](ctx)
	if err != nil {
		return err
	}
	ctx = reqctx.WithRequestID(ctx, recurringRequestPrefix+strconv.FormatInt(j.ID, 10))
	enqueue := func(tx pgx.Tx, args []river.JobArgs) error {
		if len(args) == 0 {
			return nil
		}
		params := make([]river.InsertManyParams, 0, len(args))
		for _, a := range args {
			params = append(params, river.InsertManyParams{Args: a})
		}
		_, err := client.InsertManyTx(ctx, tx, params)
		return err
	}
	switch {
	case j.Args.TenantID == uuid.Nil():
		return ForEachTenant(ctx, w.d.Pool, func(tenantID uuid.UUID) error {
			return TickTenant(ctx, w.d.Pool, tenantID, w.d.now(), enqueue)
		})
	case j.Args.DivisionID == uuid.Nil():
		return river.JobCancel(errNoDivision)
	}
	return TickDivision(ctx, w.d.Pool, j.Args.TenantID, j.Args.DivisionID, w.d.now(), enqueue)
}

type occurrenceWorker struct {
	river.WorkerDefaults[OccurrenceArgs]
	d RecurringDeps
}

func (w *occurrenceWorker) Work(ctx context.Context, j *river.Job[OccurrenceArgs]) error {
	ctx = reqctx.WithRequestID(ctx, recurringRequestPrefix+strconv.FormatInt(j.ID, 10))
	_, err := RunOccurrence(ctx, w.d.Pool, j.Args, w.d.now())
	return err
}

func RegisterRecurring(reg *jobs.Registry, d RecurringDeps) {
	jobs.AddWorker(reg, &tickWorker{d: d})
	jobs.AddWorker(reg, &occurrenceWorker{d: d})
	reg.AddPeriodic(river.NewPeriodicJob(river.PeriodicInterval(recurringTickEvery),
		func() (river.JobArgs, *river.InsertOpts) { return RecurringTickArgs{}, nil },
		&river.PeriodicJobOpts{RunOnStart: true}))
}

func ForEachTenant(ctx context.Context, pool *pgxpool.Pool, fn func(uuid.UUID) error) error {
	var after *uuid.UUID
	var errs []error
	for {
		ids, err := q.New(pool).GlobalMaintListTenants(ctx, q.GlobalMaintListTenantsParams{AfterID: after, PageSize: recurringTenantsPage})
		if err != nil {
			return errors.Join(append(errs, err)...)
		}
		for _, id := range ids {
			if err := fn(id); err != nil {
				errs = append(errs, err)
			}
		}
		if len(ids) < recurringTenantsPage {
			return errors.Join(errs...)
		}
		last := ids[len(ids)-1]
		after = &last
	}
}

func tenantLocation(ctx context.Context, qq *q.Queries, tenantID uuid.UUID) (*time.Location, error) {
	name, err := qq.GetTenantTimezone(ctx, tenantID)
	if err != nil {
		return nil, err
	}
	return tz.LoadOrDefault(name), nil
}

func TickTenant(ctx context.Context, pool *pgxpool.Pool, tenantID uuid.UUID, now time.Time,
	enqueue func(tx pgx.Tx, args []river.JobArgs) error) error {
	ctx = reqctx.WithTenantID(ctx, tenantID)
	return db.InTenantTx(ctx, pool, tenantID, func(tx pgx.Tx) error {
		qq := q.New(tx)
		loc, err := tenantLocation(ctx, qq, tenantID)
		if err != nil {
			return err
		}
		local := now.In(loc)
		today := civil(local)
		divisions, err := qq.ListRecurringDivisions(ctx, tenantID)
		if err != nil {
			return err
		}
		args := make([]river.JobArgs, 0, len(divisions))
		for _, d := range divisions {
			args = append(args, RecurringTickArgs{TenantID: tenantID, DivisionID: d})
		}
		daily, err := collab.DailyJobs(ctx, qq, tenantID, today, local.Hour() >= DueSoonLocalHour, local.Hour() >= collab.DigestLocalHour)
		if err != nil {
			return err
		}
		return enqueue(tx, append(args, daily...))
	})
}

func TickDivision(ctx context.Context, pool *pgxpool.Pool, tenantID, divisionID uuid.UUID, now time.Time,
	enqueue func(tx pgx.Tx, args []river.JobArgs) error) error {
	ctx = reqctx.WithTenantID(ctx, tenantID)
	return db.InTenantTx(ctx, pool, tenantID, func(tx pgx.Tx) error {
		qq := q.New(tx)
		loc, err := tenantLocation(ctx, qq, tenantID)
		if err != nil {
			return err
		}
		today := civil(now.In(loc))
		if err := endInactiveSeries(ctx, tx, qq, tenantID, divisionID, today); err != nil {
			return err
		}
		due, err := qq.DueRecurringSeries(ctx, q.DueRecurringSeriesParams{TenantID: tenantID, DivisionID: divisionID, Today: pgDay(today)})
		if err != nil {
			return err
		}
		args := make([]river.JobArgs, 0, len(due))
		for _, r := range due {
			rule := ruleFrom(r.Frequency, r.Weekdays, r.MonthDay, r.NonWorkingDayRule, r.StartDate, r.EndDate)
			if d, ok := rule.Due(today, datePtr(r.LastOccurrenceDate)); ok {
				args = append(args, OccurrenceArgs{TenantID: tenantID, DivisionID: divisionID, SeriesID: r.ID, Date: d.Format(time.DateOnly)})
			}
		}
		return enqueue(tx, args)
	})
}

func endInactiveSeries(ctx context.Context, tx pgx.Tx, qq *q.Queries, tenantID, divisionID uuid.UUID, today time.Time) error {
	ended := map[uuid.UUID]string{}
	projects, err := qq.EndRecurringSeriesOfClosedProjects(ctx, q.EndRecurringSeriesOfClosedProjectsParams{TenantID: tenantID, DivisionID: divisionID})
	if err != nil {
		return err
	}
	for _, r := range projects {
		ended[r.ID] = EndProjectClosed
	}
	kpis, err := qq.EndRecurringSeriesOfRemovedKpis(ctx, q.EndRecurringSeriesOfRemovedKpisParams{TenantID: tenantID, DivisionID: divisionID})
	if err != nil {
		return err
	}
	for _, id := range kpis {
		ended[id] = EndParentRemoved
	}
	divisions, err := qq.EndRecurringSeriesOfArchivedDivisions(ctx, q.EndRecurringSeriesOfArchivedDivisionsParams{TenantID: tenantID, DivisionID: divisionID})
	if err != nil {
		return err
	}
	for _, id := range divisions {
		ended[id] = EndDivisionArchived
	}
	past, err := qq.EndRecurringSeriesPastEndDate(ctx, q.EndRecurringSeriesPastEndDateParams{TenantID: tenantID, DivisionID: divisionID, Today: pgDay(today)})
	if err != nil {
		return err
	}
	for _, id := range past {
		ended[id] = EndEndDate
	}
	ids := make([]uuid.UUID, 0, len(ended))
	for id := range ended {
		ids = append(ids, id)
	}
	slices.SortFunc(ids, func(a, b uuid.UUID) int { return a.Compare(b) })
	for _, id := range ids {
		if err := audit.Record(ctx, tx, audit.Event{Action: "recurring_series.end", EntityType: audit.EntityRecurringSeries,
			EntityID: id, After: audit.Fields{"end_reason": ended[id]}, System: true}); err != nil {
			return err
		}
	}
	return nil
}

func endSeriesBySystem(ctx context.Context, tx pgx.Tx, qq *q.Queries, tenantID, id uuid.UUID, reason string) error {
	n, err := qq.EndRecurringSeries(ctx, q.EndRecurringSeriesParams{TenantID: tenantID, ID: id,
		EndReason: pgtype.Text{String: reason, Valid: true}})
	if err != nil || n == 0 {
		return err
	}
	return audit.Record(ctx, tx, audit.Event{Action: "recurring_series.end", EntityType: audit.EntityRecurringSeries,
		EntityID: id, After: audit.Fields{"end_reason": reason}, System: true})
}

func RunOccurrence(ctx context.Context, pool *pgxpool.Pool, a OccurrenceArgs, now time.Time) (bool, error) {
	if a.DivisionID == uuid.Nil() {
		return false, river.JobCancel(errNoDivision)
	}
	date, err := time.Parse(time.DateOnly, a.Date)
	if err != nil {
		return false, err
	}
	ctx = reqctx.WithTenantID(ctx, a.TenantID)
	created := false
	err = db.InTenantTx(ctx, pool, a.TenantID, func(tx pgx.Tx) error {
		qq := q.New(tx)
		loc, err := tenantLocation(ctx, qq, a.TenantID)
		if err != nil {
			return err
		}
		today := LocalDate(now, loc)
		locked, err := qq.LockDivisionRecurringSeries(ctx, q.LockDivisionRecurringSeriesParams{TenantID: a.TenantID,
			DivisionID: a.DivisionID, ID: a.SeriesID})
		if errors.Is(err, pgx.ErrNoRows) || (err == nil && locked.EndedAt.Valid) {
			return nil
		}
		if err != nil {
			return err
		}
		cur := q.LockRecurringSeriesRow(locked)
		rule := ruleFrom(cur.Frequency, cur.Weekdays, cur.MonthDay, cur.NonWorkingDayRule, cur.StartDate, cur.EndDate)
		due, ok := rule.Due(today, datePtr(cur.LastOccurrenceDate))
		if !ok || !due.Equal(civil(date)) {
			return nil
		}
		s := &Service{Today: func() time.Time { return today }}
		created, err = s.createOccurrence(ctx, tx, a.TenantID, cur, due, true)
		return err
	})
	return created, err
}

func (s *Service) createOccurrence(ctx context.Context, tx pgx.Tx, tenantID uuid.UUID, cur q.LockRecurringSeriesRow,
	date time.Time, system bool) (bool, error) {
	qq := q.New(tx)
	state, err := qq.RecurringParentState(ctx, q.RecurringParentStateParams{TenantID: tenantID, DivisionID: cur.DivisionID,
		ProjectID: cur.ProjectID, KpiID: cur.KpiID})
	if errors.Is(err, pgx.ErrNoRows) {
		return false, endSeriesBySystem(ctx, tx, qq, tenantID, cur.ID, EndDivisionArchived)
	}
	if err != nil {
		return false, err
	}
	switch {
	case !state.DivisionLive:
		return false, endSeriesBySystem(ctx, tx, qq, tenantID, cur.ID, EndDivisionArchived)
	case !state.ProjectOpen:
		return false, endSeriesBySystem(ctx, tx, qq, tenantID, cur.ID, EndProjectClosed)
	case !state.KpiLive:
		return false, endSeriesBySystem(ctx, tx, qq, tenantID, cur.ID, EndParentRemoved)
	}
	pics, dropped, err := keepEligible(ctx, qq, tenantID, cur.DivisionID, cur.AssigneeIds)
	if err != nil {
		return false, err
	}
	reviewers, droppedReviewers, err := keepEligible(ctx, qq, tenantID, cur.DivisionID, cur.ReviewerIds)
	if err != nil {
		return false, err
	}
	reviewers = slices.DeleteFunc(reviewers, func(id uuid.UUID) bool { return slices.Contains(pics, id) })
	var pos int32
	switch {
	case cur.ProjectID != nil:
		pos, err = qq.TaskNextProjectPosition(ctx, q.TaskNextProjectPositionParams{TenantID: tenantID, ProjectID: cur.ProjectID})
	case cur.KpiID != nil:
		pos, err = qq.TaskNextKpiPosition(ctx, q.TaskNextKpiPositionParams{TenantID: tenantID, KpiID: cur.KpiID})
	}
	if err != nil {
		return false, err
	}
	var reviewBy *uuid.UUID
	if cur.ReviewRequired {
		by := cur.CreatedBy
		reviewBy = &by
	}
	number, err := tasknum.Claim(ctx, qq, tenantID, cur.DivisionID, 1)
	if err != nil {
		return false, err
	}
	seriesID := cur.ID
	id, err := qq.CreateOccurrenceTask(ctx, q.CreateOccurrenceTaskParams{TenantID: tenantID, DivisionID: cur.DivisionID, Number: number,
		KpiID: cur.KpiID, ProjectID: cur.ProjectID, Title: cur.Title, Description: cur.Description,
		AssigneeID: primaryOf(pics), Priority: cur.Priority, DueDate: pgDay(date.AddDate(0, 0, int(cur.DueOffsetDays))),
		Position: min(pos, MaxTaskPosition), CreatedBy: cur.CreatedBy, ReviewRequired: cur.ReviewRequired,
		ReviewRequiredBy: reviewBy, RecurringSeriesID: &seriesID, OccurrenceDate: pgDay(date)})
	occurrence := q.SetRecurringSeriesLastOccurrenceParams{TenantID: tenantID, ID: cur.ID, OccurrenceDate: pgDay(date)}
	if errors.Is(err, pgx.ErrNoRows) {
		return false, qq.SetRecurringSeriesLastOccurrence(ctx, occurrence)
	}
	if err != nil {
		return false, err
	}
	if err := writeAssignees(ctx, qq, tenantID, id, pics); err != nil {
		return false, err
	}
	if err := writeReviewers(ctx, qq, tenantID, id, reviewers); err != nil {
		return false, err
	}
	if err := qq.SetRecurringSeriesLastOccurrence(ctx, occurrence); err != nil {
		return false, err
	}
	t, err := s.loadDetail(ctx, qq, tenantID, id)
	if err != nil {
		return false, err
	}
	after := taskFields(t)
	after["recurring_series_id"] = cur.ID.String()
	after["occurrence_date"] = date.Format(time.DateOnly)
	if len(dropped) > 0 {
		after["dropped_assignee_ids"] = idStrs(dropped)
	}
	if len(droppedReviewers) > 0 {
		after["dropped_reviewer_ids"] = idStrs(droppedReviewers)
	}
	return true, audit.Record(ctx, tx, audit.Event{Action: "task.create", EntityType: audit.EntityTask, EntityID: id,
		After: after, System: system})
}

func keepEligible(ctx context.Context, qq *q.Queries, tenantID, divisionID uuid.UUID, ids []uuid.UUID) ([]uuid.UUID, []uuid.UUID, error) {
	if len(ids) == 0 {
		return []uuid.UUID{}, nil, nil
	}
	if err := org.HoldMembership(ctx, qq, tenantID, divisionID); err != nil {
		return nil, nil, err
	}
	ok, err := qq.ProjectAssignableUsers(ctx, q.ProjectAssignableUsersParams{TenantID: tenantID, DivisionID: divisionID, UserIds: ids})
	if err != nil {
		return nil, nil, err
	}
	kept, dropped := []uuid.UUID{}, []uuid.UUID{}
	for _, id := range ids {
		if slices.Contains(ok, id) {
			kept = append(kept, id)
		} else {
			dropped = append(dropped, id)
		}
	}
	return kept, dropped, nil
}
