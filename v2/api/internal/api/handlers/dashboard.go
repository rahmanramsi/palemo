package handlers

import (
	"context"
	"errors"
	"math"
	"strings"
	"unicode/utf8"

	"github.com/oapi-codegen/nullable"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/dashboard"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
)

// DashboardHandlers implements the phase-5 dashboard operations
// (getDashboardOverview, getDashboardDivision, getDashboardWorkload,
// getDashboardDurations) on top of internal/dashboard. Owner: dashboard
// agent (wave 5).
//
// Policies (internal/authz/policies.go): overview/durations = role rule
// before the handler (staff 403) + authz.DashboardDivisions in SQL;
// division = path division decided before the handler (the service
// re-checks); workload = ResHandler: the service calls
// authz.Require(ctx, authz.ActionDashboardDivision, Resource{DivisionID})
// before reading. Rate limit class "expensive" and the route deadline are
// wired by the server; the service sets SET LOCAL statement_timeout.
//
// Queries per request (fixed, independent of row counts; see the service):
// overview 1, division 5, workload 2, durations 1 (+1 with division_id).
type DashboardHandlers struct{ *Deps }

func (h *DashboardHandlers) svc() *dashboard.Service {
	return &dashboard.Service{InTx: h.InTx, Now: h.NowTime}
}

// dashErr maps service parameter errors to 400 invalid_parameter.
func dashErr(err error) error {
	if p, ok := errors.AsType[*dashboard.ErrInvalidParameter](err); ok {
		return errParam(p.Field, p.Detail)
	}
	return err
}

// GetDashboardOverview is J-M1.
func (h *DashboardHandlers) GetDashboardOverview(ctx context.Context, req gen.GetDashboardOverviewRequestObject) (gen.GetDashboardOverviewResponseObject, error) {
	o, err := h.svc().Overview(ctx, req.Params.Year)
	if err != nil {
		return nil, dashErr(err)
	}
	body := gen.DashboardOverview{Year: i32(o.Year), AsOf: dateOut(o.AsOf), YearElapsedPercent: round1(o.YearElapsed),
		Divisions: mapItems(o.Divisions, divisionSummaryOut), Truncated: o.Truncated,
		Totals: gen.DashboardTotals{Objectives: riskCountsOut(o.Totals.Objectives), Kpis: riskCountsOut(o.Totals.KPIs),
			Projects: riskCountsOut(o.Totals.Projects)}}
	return gen.GetDashboardOverview200JSONResponse{Body: body,
		Headers: gen.GetDashboardOverview200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

// GetDashboardDivision is J-V4 for one division.
func (h *DashboardHandlers) GetDashboardDivision(ctx context.Context, req gen.GetDashboardDivisionRequestObject) (gen.GetDashboardDivisionResponseObject, error) {
	d, err := h.svc().Division(ctx, req.DivisionId, req.Params.Year)
	if err != nil {
		return nil, dashErr(err)
	}
	s := divisionSummaryOut(d.Summary)
	body := gen.DashboardDivision{Division: s.Division, Year: i32(d.Year), AsOf: dateOut(d.AsOf),
		YearElapsedPercent: round1(d.YearElapsed), ObjectiveAchievement: s.ObjectiveAchievement, KpiAchievement: s.KpiAchievement,
		Objectives: s.Objectives, Kpis: s.Kpis, Projects: s.Projects, OverdueTaskCount: i32(d.OverdueTaskCount),
		KpisNeedingCheckin: s.KpisNeedingCheckin, MeasuredKpiCount: s.MeasuredKpiCount, ScoredKpiCount: s.ScoredKpiCount,
		KpisCheckinOverdue: i32(d.KPIsCheckinOverdue),
		TopObjectives: mapItems(d.TopObjectives, func(o dashboard.ObjectiveItem) gen.DashboardObjectiveItem {
			return gen.DashboardObjectiveItem{Id: o.ID, Name: o.Name, Achievement: dashPctOut(o.Achievement), Risk: gen.Risk(o.Risk)}
		}),
		TopKpis: mapItems(d.TopKPIs, func(k dashboard.KPIItem) gen.DashboardKpiItem {
			return gen.DashboardKpiItem{Id: k.ID, Name: k.Name, ObjectiveId: k.ObjectiveID, ObjectiveName: k.ObjectiveName,
				Achievement: dashPctOut(k.Achievement), Risk: gen.Risk(k.Risk), Pic: dashPersonOut(k.PIC)}
		}),
		TopProjects: mapItems(d.TopProjects, func(p dashboard.ProjectItem) gen.DashboardProjectItem {
			return gen.DashboardProjectItem{Id: p.ID, Name: p.Name, StartDate: dateOut(p.StartDate), FinishDate: dateOut(p.Finish),
				Progress: dashPctOut(p.Progress), Risk: gen.Risk(p.Risk), TaskCount: i32(p.TaskCount), DoneCount: i32(p.DoneCount)}
		}),
		TopOverdueTasks: mapItems(d.TopOverdueTasks, func(t dashboard.TaskItem) gen.DashboardTaskItem {
			return gen.DashboardTaskItem{Id: t.ID, Title: t.Title, Assignee: dashPersonOut(t.Assignee), DueDate: dateOut(t.DueDate),
				Status: gen.TaskStatus(t.Status)}
		}),
	}
	return gen.GetDashboardDivision200JSONResponse{Body: body,
		Headers: gen.GetDashboardDivision200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

// GetDashboardWorkload is J-V3.
func (h *DashboardHandlers) GetDashboardWorkload(ctx context.Context, req gen.GetDashboardWorkloadRequestObject) (gen.GetDashboardWorkloadResponseObject, error) {
	w, err := h.svc().Workload(ctx, req.Params.DivisionId, req.Params.Week)
	if err != nil {
		return nil, dashErr(err)
	}
	body := gen.DashboardWorkload{Division: gen.DivisionRef{Id: w.Division.ID, Name: w.Division.Name}, Week: w.Week,
		WeekStart: dateOut(w.WeekStart), WeekEnd: dateOut(w.WeekEnd), Truncated: w.Truncated,
		Totals: gen.WorkloadCounts{Done: i32(w.Totals.Done), Open: i32(w.Totals.Open), Overdue: i32(w.Totals.Overdue)},
		People: mapItems(w.People, func(p dashboard.WorkloadPerson) gen.DashboardWorkloadPerson {
			return gen.DashboardWorkloadPerson{User: gen.UserSummary{Id: p.User.ID, Name: p.User.Name},
				Done: i32(p.Done), Open: i32(p.Open), Overdue: i32(p.Overdue)}
		})}
	return gen.GetDashboardWorkload200JSONResponse{Body: body,
		Headers: gen.GetDashboardWorkload200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

// GetDashboardDurations is J-M4.
func (h *DashboardHandlers) GetDashboardDurations(ctx context.Context, req gen.GetDashboardDurationsRequestObject) (gen.GetDashboardDurationsResponseObject, error) {
	pr := req.Params
	f := dashboard.DurationsFilter{DivisionID: pr.DivisionId}
	if pr.ProjectType != nil {
		t := strings.TrimSpace(*pr.ProjectType)
		if n := utf8.RuneCountInString(t); n < 1 || n > 100 {
			return nil, errParam("project_type", "project_type must be 1–100 characters.")
		}
		f.ProjectType = &t
	}
	if pr.From != nil {
		f.From = &pr.From.Time
	}
	if pr.To != nil {
		f.To = &pr.To.Time
	}
	d, err := h.svc().Durations(ctx, f)
	if err != nil {
		return nil, dashErr(err)
	}
	body := gen.DashboardDurations{From: dateOut(d.From), To: dateOut(d.To), Truncated: d.Truncated,
		Groups: mapItems(d.Groups, func(g dashboard.DurationGroup) gen.DashboardDurationGroup {
			return gen.DashboardDurationGroup{ProjectType: nullableStr(g.ProjectType), ProjectCount: i32(g.ProjectCount),
				AverageDays: round1(g.AverageDays), MedianDays: round1(g.MedianDays), MinDays: i32(g.MinDays), MaxDays: i32(g.MaxDays),
				AveragePlannedDays: round1(g.AvgPlannedDays), OnTimeCount: i32(g.OnTimeCount)}
		})}
	return gen.GetDashboardDurations200JSONResponse{Body: body,
		Headers: gen.GetDashboardDurations200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

// round1 rounds a dashboard percent or day count to 1 decimal, half away
// from zero (coordinator decision, wave 5). Applied only to the response,
// after aggregation; risk is computed in SQL from the unrounded values.
//
// x is first rounded to 6 decimals so float noise between the Go and SQL
// paths of one value (e.g. 61.45 vs 61.4499999999) cannot round it to
// different tenths on different screens.
// Adding 0 turns -0 (e.g. -0.04 rounded) into 0, which JSON writes as "0", not "-0".
func round1(x float64) float64 { return math.Round(math.Round(x*1e6)/1e6*10)/10 + 0 }

func riskCountsOut(c dashboard.RiskCounts) gen.RiskCounts {
	return gen.RiskCounts{OnTrack: i32(c.OnTrack), AtRisk: i32(c.AtRisk), Late: i32(c.Late),
		NotMeasured: i32(c.NotMeasured), Monitoring: i32(c.Monitoring), Total: i32(c.Total())}
}

func dashPctOut(v *float64) nullable.Nullable[gen.AchievementPercent] {
	if v == nil {
		return nullable.NewNullNullable[gen.AchievementPercent]()
	}
	return nullable.NewNullableWithValue(round1(*v))
}

func dashPersonOut(p *dashboard.Person) nullable.Nullable[gen.UserSummary] {
	if p == nil {
		return nullable.NewNullNullable[gen.UserSummary]()
	}
	return nullable.NewNullableWithValue(gen.UserSummary{Id: p.ID, Name: p.Name})
}

func divisionSummaryOut(s dashboard.Summary) gen.DashboardDivisionSummary {
	return gen.DashboardDivisionSummary{Division: gen.DivisionRef{Id: s.Division.ID, Name: s.Division.Name},
		ObjectiveAchievement: dashPctOut(s.ObjectiveAchievement), KpiAchievement: dashPctOut(s.KPIAchievement),
		Objectives: riskCountsOut(s.Objectives), Kpis: riskCountsOut(s.KPIs), Projects: riskCountsOut(s.Projects),
		KpisNeedingCheckin: i32(s.KPIsNeedingCheckin), MeasuredKpiCount: i32(s.MeasuredKPIs), ScoredKpiCount: i32(s.ScoredKPIs)}
}

// i32 converts a count or year from the dashboard service (database int4
// aggregates, validated years) to the contract's int32, saturating.
func i32(n int) int32 {
	return int32(min(max(n, math.MinInt32), math.MaxInt32)) //nolint:gosec // saturated above
}
