package dashboard

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/progress"
)

// Bounds of the dashboard responses (contract maxItems).
const (
	MaxDivisions = 500  // DashboardOverview.divisions
	TopN         = 10   // DashboardDivision.top_*
	MaxPeople    = 500  // DashboardWorkload.people
	MaxGroups    = 200  // DashboardDurations.groups
	MaxRangeDays = 1830 // durations from..to
	MinYear      = 2000 // DashboardYear
	MaxYear      = 2100
)

// StatementTimeout is the SET LOCAL statement_timeout of every dashboard
// transaction (PLAN §2c G4/G5): above the 5 s default for the aggregates,
// below the 15 s transaction_timeout and the 20 s route deadline.
const StatementTimeout = 10 * time.Second

// TxRunner runs fn in the caller's tenant transaction (handlers.Deps.InTx).
type TxRunner func(ctx context.Context, fn func(tx pgx.Tx) error) error

// Service computes the phase-5 dashboard. Tenant, role and visible divisions
// come only from the session principal; every query filters tenant_id and
// runs under RLS inside InTx. Route policies (authz) decide before the
// service; the service applies the same rule in SQL (DashboardDivisions).
type Service struct {
	InTx TxRunner
	// Now is the clock (time.Now when nil).
	Now func() time.Time
}

func (s *Service) now() time.Time {
	if s.Now != nil {
		return s.Now()
	}
	return time.Now()
}

// RiskCounts are counts per progress.Risk value (NotMeasured is always 0
// for projects). Monitoring (KPIs only, R3) is a subset of NotMeasured.
type RiskCounts struct{ OnTrack, AtRisk, Late, NotMeasured, Monitoring int }

// Total is on_track + at_risk + late + not_measured (every item).
func (c RiskCounts) Total() int { return c.OnTrack + c.AtRisk + c.Late + c.NotMeasured }

// DivisionRef is a division id and name.
type DivisionRef struct {
	ID   uuid.UUID
	Name string
}

// Summary is one division's achievement and risk counts for a year.
type Summary struct {
	Division                             DivisionRef
	ObjectiveAchievement, KPIAchievement *float64
	Objectives, KPIs, Projects           RiskCounts
	// Package 5: scored (non-monitoring) and measured scored KPIs (R2),
	// KPIs needing a check-in (due or overdue) and overdue ones (R4/R5).
	ScoredKPIs, MeasuredKPIs, KPIsNeedingCheckin, KPIsCheckinOverdue int
}

// Totals are the risk counts over every visible division.
type Totals struct{ Objectives, KPIs, Projects RiskCounts }

// Overview is J-M1.
type Overview struct {
	Year        int
	AsOf        time.Time
	YearElapsed float64
	Divisions   []Summary
	Truncated   bool
	Totals      Totals
}

// Person is a user reference (id, display name).
type Person struct {
	ID   uuid.UUID
	Name string
}

// ObjectiveItem is a J-V4 top-list item (KPIItem, ProjectItem and TaskItem
// are the other top lists).
type ObjectiveItem struct {
	ID          uuid.UUID
	Name        string
	Achievement *float64
	Risk        progress.Risk
}

type KPIItem struct {
	ID            uuid.UUID
	Name          string
	ObjectiveID   uuid.UUID
	ObjectiveName string
	Achievement   *float64
	Risk          progress.Risk
	PIC           *Person
}

type ProjectItem struct {
	ID                   uuid.UUID
	Name                 string
	StartDate, Finish    time.Time
	Progress             *float64
	Risk                 progress.Risk
	TaskCount, DoneCount int
}

type TaskItem struct {
	ID       uuid.UUID
	Title    string
	Assignee *Person
	DueDate  time.Time
	Status   string
}

// Division is J-V4 (one division's dashboard).
type Division struct {
	Summary
	Year             int
	AsOf             time.Time
	YearElapsed      float64
	OverdueTaskCount int
	TopObjectives    []ObjectiveItem
	TopKPIs          []KPIItem
	TopProjects      []ProjectItem
	TopOverdueTasks  []TaskItem
}

// WorkloadCounts are done/open/overdue task counts.
type WorkloadCounts struct{ Done, Open, Overdue int }

// WorkloadPerson is one person's weekly counts.
type WorkloadPerson struct {
	User Person
	WorkloadCounts
}

// Workload is J-V3.
type Workload struct {
	Division           DivisionRef
	Week               string
	WeekStart, WeekEnd time.Time
	People             []WorkloadPerson
	Truncated          bool
	Totals             WorkloadCounts
}

// DurationGroup is one project type's completed-project durations.
type DurationGroup struct {
	ProjectType                             *string
	ProjectCount                            int
	AverageDays, MedianDays, AvgPlannedDays float64
	MinDays, MaxDays                        int
	OnTimeCount                             int
}

// Durations is J-M4.
type Durations struct {
	From, To  time.Time
	Groups    []DurationGroup
	Truncated bool
}

// ---- helpers ------------------------------------------------------------

// ErrInvalidParameter wraps a bad query parameter (handler maps it to 400
// invalid_parameter with the field name).
type ErrInvalidParameter struct{ Field, Detail string }

func (e *ErrInvalidParameter) Error() string { return e.Field + ": " + e.Detail }

func badParam(field, detail string) error { return &ErrInvalidParameter{Field: field, Detail: detail} }

type ctxInfo struct {
	p     authz.Principal
	loc   *time.Location
	today time.Time // progress.DateOf in the tenant time zone
}

func (s *Service) info(ctx context.Context) (ctxInfo, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return ctxInfo{}, err
	}
	loc := p.Loc()
	return ctxInfo{p: p, loc: loc, today: progress.DateOf(s.now(), loc)}, nil
}

// inTx runs fn in the tenant transaction with the dashboard statement timeout
// and JIT off.
// fn builds q.New(tx) itself: a *q.Queries passed through a func value
// escapes to the heap, which makes the linker keep the type's method table
// (every query name, including the devlogin-only ones) in the production
// binary (securitytest.TestProductionBinaryHasNoDevLogin).
func (s *Service) inTx(ctx context.Context, fn func(tx pgx.Tx) error) error {
	return s.InTx(ctx, func(tx pgx.Tx) error {
		if err := db.SetLocalStatementTimeout(ctx, tx, StatementTimeout); err != nil {
			return err
		}
		// JIT emission alone was ~50 ms of a ~115 ms overview query.
		if err := db.SetLocalJITOff(ctx, tx); err != nil {
			return err
		}
		return fn(tx)
	})
}

// year16 converts a year validated by yearOf (MinYear..MaxYear).
func year16(y int) int16 { return int16(y) } //nolint:gosec // validated 2000..2100 by yearOf

func pgDate(t time.Time) pgtype.Date { return pgtype.Date{Time: t, Valid: true} }

func pgTS(t time.Time) pgtype.Timestamptz { return pgtype.Timestamptz{Time: t, Valid: true} }

// clamp bounds an achievement to the contract range (progress.MaxAchievement),
// as progress.KPIAchievement does; the SQL mirror is not clamped.
func clamp(v float64) float64 {
	return max(-progress.MaxAchievement, min(progress.MaxAchievement, v))
}

func optF(v pgtype.Float8) *float64 {
	if !v.Valid {
		return nil
	}
	c := clamp(v.Float64)
	return &c
}

func measured(ok bool, v float64) *float64 {
	if !ok {
		return nil
	}
	c := clamp(v)
	return &c
}

func filterArgs(f authz.DivisionFilter) (restricted bool, ids []uuid.UUID) {
	if f.All {
		return false, []uuid.UUID{}
	}
	if f.IDs == nil {
		return true, []uuid.UUID{}
	}
	return true, f.IDs
}

// Year validates ?year= (nil = current year in the tenant time zone).
func yearOf(y *int32, today time.Time) (int, error) {
	if y == nil {
		return today.Year(), nil
	}
	if *y < MinYear || *y > MaxYear {
		return 0, badParam("year", "year must be between 2000 and 2100.")
	}
	return int(*y), nil
}

func summaryOf(r q.DashboardDivisionSummariesRow) Summary {
	return Summary{
		Division:             DivisionRef{ID: r.ID, Name: r.Name},
		ObjectiveAchievement: optF(r.ObjectiveAchievement),
		KPIAchievement:       optF(r.KpiAchievement),
		Objectives:           RiskCounts{int(r.ObjOnTrack), int(r.ObjAtRisk), int(r.ObjLate), int(r.ObjNotMeasured), 0},
		KPIs:                 RiskCounts{int(r.KpiOnTrack), int(r.KpiAtRisk), int(r.KpiLate), int(r.KpiNotMeasured), int(r.KpiMonitoring)},
		Projects:             RiskCounts{int(r.PrjOnTrack), int(r.PrjAtRisk), int(r.PrjLate), 0, 0},
		ScoredKPIs:           int(r.KpiScored),
		MeasuredKPIs:         int(r.KpiMeasured),
		KPIsNeedingCheckin:   int(r.KpiNeedsCheckin),
		KPIsCheckinOverdue:   int(r.KpiCheckinOverdue),
	}
}

// ---- J-M1 overview ------------------------------------------------------

// Overview returns every visible division's summary for year (nil = current
// year). Queries: 1 (DashboardDivisionSummaries; totals and truncation are
// window aggregates in the same statement) + SET LOCAL.
func (s *Service) Overview(ctx context.Context, year *int32) (Overview, error) {
	ci, err := s.info(ctx)
	if err != nil {
		return Overview{}, err
	}
	y, err := yearOf(year, ci.today)
	if err != nil {
		return Overview{}, err
	}
	restricted, ids := filterArgs(authz.DashboardDivisions(ci.p))
	out := Overview{Year: y, AsOf: ci.today, YearElapsed: progress.YearElapsed(y, ci.today),
		Divisions: []Summary{}}
	err = s.inTx(ctx, func(tx pgx.Tx) error {
		qs := q.New(tx)
		rows, err := qs.DashboardDivisionSummaries(ctx, q.DashboardDivisionSummariesParams{
			TenantID: ci.p.TenantID, Restricted: restricted, DivisionIds: ids, AchievementCap: progress.AchievementCapPercent,
			HideArchived: true, // archived divisions are not in the overview (opened directly: Division)
			RowLimit:     MaxDivisions + 1, Year: year16(y), Today: pgDate(ci.today)})
		if err != nil {
			return err
		}
		if len(rows) > 0 {
			r := rows[0]
			out.Totals = Totals{
				Objectives: RiskCounts{int(r.TotObjOnTrack), int(r.TotObjAtRisk), int(r.TotObjLate), int(r.TotObjNotMeasured), 0},
				KPIs:       RiskCounts{int(r.TotKpiOnTrack), int(r.TotKpiAtRisk), int(r.TotKpiLate), int(r.TotKpiNotMeasured), int(r.TotKpiMonitoring)},
				Projects:   RiskCounts{int(r.TotPrjOnTrack), int(r.TotPrjAtRisk), int(r.TotPrjLate), 0, 0},
			}
		}
		if len(rows) > MaxDivisions {
			rows, out.Truncated = rows[:MaxDivisions], true
		}
		for _, r := range rows {
			out.Divisions = append(out.Divisions, summaryOf(r))
		}
		return nil
	})
	return out, err
}

// ---- J-V4 one division --------------------------------------------------

// Division returns one division's dashboard. The route policy already
// decided ActionDashboardDivision on the path division (404/403); this
// re-checks it and answers 404 for an unknown or deleted division.
// Queries: 5 (summary, top objectives, top KPIs, top projects, overdue
// tasks with the overdue count as a window) + SET LOCAL.
func (s *Service) Division(ctx context.Context, divisionID uuid.UUID, year *int32) (Division, error) {
	ci, err := s.info(ctx)
	if err != nil {
		return Division{}, err
	}
	y, err := yearOf(year, ci.today)
	if err != nil {
		return Division{}, err
	}
	if err := authz.Require(ctx, authz.ActionDashboardDivision, authz.Resource{DivisionID: divisionID}); err != nil {
		return Division{}, err
	}
	out := Division{Year: y, AsOf: ci.today, YearElapsed: progress.YearElapsed(y, ci.today),
		TopObjectives: []ObjectiveItem{}, TopKPIs: []KPIItem{}, TopProjects: []ProjectItem{},
		TopOverdueTasks: []TaskItem{}}
	today := pgDate(ci.today)
	err = s.inTx(ctx, func(tx pgx.Tx) error {
		qs := q.New(tx)
		sum, err := qs.DashboardDivisionSummaries(ctx, q.DashboardDivisionSummariesParams{
			TenantID: ci.p.TenantID, Restricted: true, DivisionIds: []uuid.UUID{divisionID}, AchievementCap: progress.AchievementCapPercent,
			RowLimit: 1, Year: year16(y), Today: today})
		if err != nil {
			return err
		}
		if len(sum) == 0 {
			return apperr.ErrNotFound
		}
		out.Summary = summaryOf(sum[0])

		objs, err := qs.DashboardTopObjectives(ctx, q.DashboardTopObjectivesParams{
			TenantID: ci.p.TenantID, DivisionID: divisionID, Year: year16(y), Today: today, RowLimit: TopN,
			AchievementCap: progress.AchievementCapPercent})
		if err != nil {
			return err
		}
		for _, r := range objs {
			out.TopObjectives = append(out.TopObjectives, ObjectiveItem{ID: r.ID, Name: r.Name,
				Achievement: measured(r.Measured, r.Achievement), Risk: progress.Risk(r.Risk)})
		}

		kpis, err := qs.DashboardTopKpis(ctx, q.DashboardTopKpisParams{
			TenantID: ci.p.TenantID, DivisionID: divisionID, Year: year16(y), Today: today, RowLimit: TopN})
		if err != nil {
			return err
		}
		for _, r := range kpis {
			it := KPIItem{ID: r.ID, Name: r.Name, ObjectiveID: r.ObjectiveID, ObjectiveName: r.ObjectiveName,
				Achievement: measured(r.Measured, r.Achievement), Risk: progress.Risk(r.Risk)}
			if r.PicID != nil && r.PicName.Valid {
				it.PIC = &Person{ID: *r.PicID, Name: r.PicName.String}
			}
			out.TopKPIs = append(out.TopKPIs, it)
		}

		prjs, err := qs.DashboardTopProjects(ctx, q.DashboardTopProjectsParams{
			TenantID: ci.p.TenantID, DivisionID: divisionID, Today: today, RowLimit: TopN})
		if err != nil {
			return err
		}
		for _, r := range prjs {
			it := ProjectItem{ID: r.ID, Name: r.Name, StartDate: r.StartDate.Time, Finish: r.FinishDate.Time,
				Risk: progress.Risk(r.Risk), TaskCount: int(r.TaskCount), DoneCount: int(r.DoneCount)}
			if r.TaskCount > 0 {
				v := r.Progress
				it.Progress = &v
			}
			out.TopProjects = append(out.TopProjects, it)
		}

		tasks, err := qs.DashboardOverdueTasks(ctx, q.DashboardOverdueTasksParams{
			TenantID: ci.p.TenantID, DivisionID: divisionID, Today: today, RowLimit: TopN})
		if err != nil {
			return err
		}
		for i, r := range tasks {
			if i == 0 {
				out.OverdueTaskCount = int(r.OverdueTotal)
			}
			it := TaskItem{ID: r.ID, Title: r.Title, DueDate: r.DueDate.Time, Status: r.Status}
			if r.AssigneeID != nil && r.AssigneeName.Valid {
				it.Assignee = &Person{ID: *r.AssigneeID, Name: r.AssigneeName.String}
			}
			out.TopOverdueTasks = append(out.TopOverdueTasks, it)
		}
		return nil
	})
	return out, err
}

// ---- J-V3 workload ------------------------------------------------------

var weekRE = regexp.MustCompile(`^([0-9]{4})-W([0-9]{2})$`)

// ParseISOWeek returns the Monday (calendar date, 00:00 UTC) of an ISO 8601
// week "YYYY-Www"; the week must exist in that year (W53 only when the
// year has 53 weeks).
func ParseISOWeek(s string) (time.Time, error) {
	m := weekRE.FindStringSubmatch(s)
	if m == nil {
		return time.Time{}, errors.New("week must look like 2026-W50")
	}
	y, _ := strconv.Atoi(m[1])
	w, _ := strconv.Atoi(m[2])
	if y < MinYear || y > MaxYear || w < 1 || w > 53 {
		return time.Time{}, errors.New("week out of range")
	}
	jan4 := progress.Date(y, time.January, 4)
	monday := jan4.AddDate(0, 0, -((int(jan4.Weekday())+6)%7)+(w-1)*7)
	if gy, gw := monday.ISOWeek(); gy != y || gw != w {
		return time.Time{}, fmt.Errorf("%d has no week %d", y, w)
	}
	return monday, nil
}

// FormatISOWeek is the "YYYY-Www" of a calendar date.
func FormatISOWeek(d time.Time) string {
	y, w := d.ISOWeek()
	return fmt.Sprintf("%04d-W%02d", y, w)
}

// Workload returns the J-V3 weekly workload of one division (week nil =
// current week in the tenant time zone). Authorization: ActionDashboardDivision
// on the division (404 unreadable, 403 e.g. staff member) before any read.
// Queries: 2 (DashboardGetDivision, DashboardWorkload with totals as window
// aggregates) + SET LOCAL.
func (s *Service) Workload(ctx context.Context, divisionID uuid.UUID, week *string) (Workload, error) {
	ci, err := s.info(ctx)
	if err != nil {
		return Workload{}, err
	}
	if err := authz.Require(ctx, authz.ActionDashboardDivision, authz.Resource{DivisionID: divisionID}); err != nil {
		return Workload{}, err
	}
	var monday time.Time
	if week == nil {
		monday = ci.today.AddDate(0, 0, -((int(ci.today.Weekday()) + 6) % 7))
	} else if monday, err = ParseISOWeek(*week); err != nil {
		return Workload{}, badParam("week", "week must be an existing ISO week YYYY-Www (e.g. 2026-W50).")
	}
	sunday := monday.AddDate(0, 0, 6)
	// Monday 00:00 → next Monday 00:00 in the tenant time zone.
	from := time.Date(monday.Year(), monday.Month(), monday.Day(), 0, 0, 0, 0, ci.loc)
	to := time.Date(monday.Year(), monday.Month(), monday.Day()+7, 0, 0, 0, 0, ci.loc)
	out := Workload{Week: FormatISOWeek(monday), WeekStart: monday, WeekEnd: sunday, People: []WorkloadPerson{}}
	err = s.inTx(ctx, func(tx pgx.Tx) error {
		qs := q.New(tx)
		d, err := qs.DashboardGetDivision(ctx, q.DashboardGetDivisionParams{TenantID: ci.p.TenantID, ID: divisionID})
		if errors.Is(err, pgx.ErrNoRows) {
			return apperr.ErrNotFound
		}
		if err != nil {
			return err
		}
		out.Division = DivisionRef{ID: d.ID, Name: d.Name}
		rows, err := qs.DashboardWorkload(ctx, q.DashboardWorkloadParams{
			TenantID: ci.p.TenantID, DivisionID: divisionID, RowLimit: MaxPeople + 1,
			DoneFrom: pgTS(from), DoneTo: pgTS(to), WeekStart: pgDate(monday), WeekEnd: pgDate(sunday),
			Today: pgDate(ci.today)})
		if err != nil {
			return err
		}
		if len(rows) > 0 {
			out.Totals = WorkloadCounts{int(rows[0].TotalDone), int(rows[0].TotalOpen), int(rows[0].TotalOverdue)}
		}
		if len(rows) > MaxPeople {
			rows, out.Truncated = rows[:MaxPeople], true
		}
		for _, r := range rows {
			out.People = append(out.People, WorkloadPerson{User: Person{ID: r.ID, Name: r.DisplayName},
				WorkloadCounts: WorkloadCounts{int(r.Done), int(r.Open), int(r.Overdue)}})
		}
		return nil
	})
	return out, err
}

// ---- J-M4 durations -----------------------------------------------------

// DurationsFilter holds the getDashboardDurations parameters (nil = absent).
type DurationsFilter struct {
	ProjectType *string // trimmed, 1–100 characters
	DivisionID  *uuid.UUID
	From, To    *time.Time // calendar dates
}

// Durations returns completed-project durations per project type within
// the visible divisions (or the one ?division_id=, 404 when not visible or
// unknown). Queries: 1 (DashboardDurations; group count as a window) +
// 1 when division_id is given (DashboardGetDivision) + SET LOCAL.
func (s *Service) Durations(ctx context.Context, f DurationsFilter) (Durations, error) {
	ci, err := s.info(ctx)
	if err != nil {
		return Durations{}, err
	}
	from, to := progress.Date(ci.today.Year(), time.January, 1), ci.today
	if f.From != nil {
		from = progress.DateOf(*f.From, time.UTC)
	}
	if f.To != nil {
		to = progress.DateOf(*f.To, time.UTC)
	}
	switch d := progress.Days(from, to); {
	case d < 0:
		return Durations{}, badParam("to", "to must be on or after from.")
	case d > MaxRangeDays:
		return Durations{}, badParam("to", "The range may span at most 1830 days.")
	}
	vis := authz.DashboardDivisions(ci.p)
	if f.DivisionID != nil {
		var ok bool
		if vis, ok = vis.Intersect(*f.DivisionID); !ok {
			return Durations{}, apperr.ErrNotFound
		}
	}
	restricted, ids := filterArgs(vis)
	var pt pgtype.Text
	if f.ProjectType != nil {
		pt = pgtype.Text{String: *f.ProjectType, Valid: true}
	}
	out := Durations{From: from, To: to, Groups: []DurationGroup{}}
	err = s.inTx(ctx, func(tx pgx.Tx) error {
		qs := q.New(tx)
		if f.DivisionID != nil {
			if _, err := qs.DashboardGetDivision(ctx, q.DashboardGetDivisionParams{TenantID: ci.p.TenantID, ID: *f.DivisionID}); err != nil {
				if errors.Is(err, pgx.ErrNoRows) {
					return apperr.ErrNotFound
				}
				return err
			}
		}
		rows, err := qs.DashboardDurations(ctx, q.DashboardDurationsParams{
			Tz: ci.loc.String(), TenantID: ci.p.TenantID,
			DoneFrom:   pgTS(time.Date(from.Year(), from.Month(), from.Day(), 0, 0, 0, 0, ci.loc)),
			DoneTo:     pgTS(time.Date(to.Year(), to.Month(), to.Day()+1, 0, 0, 0, 0, ci.loc)),
			Restricted: restricted, DivisionIds: ids, ProjectType: pt, RowLimit: MaxGroups + 1,
			HideArchived: f.DivisionID == nil})
		if err != nil {
			return err
		}
		if len(rows) > MaxGroups {
			rows, out.Truncated = rows[:MaxGroups], true
		}
		for _, r := range rows {
			g := DurationGroup{ProjectCount: int(r.ProjectCount), AverageDays: r.AverageDays, MedianDays: r.MedianDays,
				AvgPlannedDays: r.AveragePlannedDays, MinDays: int(r.MinDays), MaxDays: int(r.MaxDays),
				OnTimeCount: int(r.OnTimeCount)}
			if r.ProjectType.Valid {
				t := r.ProjectType.String
				g.ProjectType = &t
			}
			out.Groups = append(out.Groups, g)
		}
		return nil
	})
	return out, err
}
