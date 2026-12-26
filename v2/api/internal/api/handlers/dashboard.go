package handlers

import (
	"context"
	"errors"

	"github.com/oapi-codegen/nullable"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/dashboard"
	"github.com/palemo/palemo/v2/api/internal/platform/intconv"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
	"github.com/palemo/palemo/v2/api/internal/progress"
)

type DashboardHandlers struct{ *Deps }

func (h *DashboardHandlers) svc() *dashboard.Service {
	return &dashboard.Service{InTx: h.InTx, Now: h.NowTime}
}

func dashErr(err error) error {
	if p, ok := errors.AsType[*dashboard.ErrInvalidParameter](err); ok {
		return errParam(p.Field, p.Detail)
	}
	return err
}

func (h *DashboardHandlers) GetDashboardOverview(ctx context.Context, req gen.GetDashboardOverviewRequestObject) (gen.GetDashboardOverviewResponseObject, error) {
	o, err := h.svc().Overview(ctx, req.Params.Year)
	if err != nil {
		return nil, dashErr(err)
	}
	body := gen.DashboardOverview{Year: i32(o.Year), AsOf: dateOut(o.AsOf),
		Divisions: mapItems(o.Divisions, divisionSummaryOut), Truncated: o.Truncated}
	return gen.GetDashboardOverview200JSONResponse{Body: body,
		Headers: gen.GetDashboardOverview200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *DashboardHandlers) GetDashboardDivision(ctx context.Context, req gen.GetDashboardDivisionRequestObject) (gen.GetDashboardDivisionResponseObject, error) {
	d, err := h.svc().Division(ctx, req.DivisionId, req.Params.Year)
	if err != nil {
		return nil, dashErr(err)
	}
	s := divisionSummaryOut(d.Summary)
	body := gen.DashboardDivision{Division: s.Division, Year: i32(d.Year), AsOf: dateOut(d.AsOf),
		ObjectiveAchievement: s.ObjectiveAchievement,
		Objectives:           s.Objectives, Kpis: s.Kpis, Projects: s.Projects, OverdueTaskCount: i32(d.OverdueTaskCount),
		KpisNeedingCheckin: s.KpisNeedingCheckin, MeasuredKpiCount: s.MeasuredKpiCount, ScoredKpiCount: s.ScoredKpiCount,
		KpisCheckinOverdue: i32(d.KPIsCheckinOverdue),
		Score:              s.Score, ProjectPoints: s.ProjectPoints, ProjectsOnTime: s.ProjectsOnTime, ProjectsCounted: s.ProjectsCounted,
		KpisCountedFromTasks: i32(d.KPIsFromTasks),
		Months: mapItems(d.Months, func(p dashboard.MonthPoint) gen.DashboardMonth {
			return gen.DashboardMonth{Month: i32(p.Month), Achievement: dashPctOut(p.Achievement), Expected: dashPctOut(p.Expected)}
		}),
		YearObjectives: mapItems(d.YearObjectives, func(o dashboard.YearObjective) gen.DashboardYearObjective {
			return gen.DashboardYearObjective{Id: o.ID, Name: o.Name, Achievement: dashPctOut(o.Achievement), Expected: dashPctOut(o.Expected),
				Kpis: mapItems(o.KPIs, func(k dashboard.YearKPI) gen.DashboardYearKpi {
					return gen.DashboardYearKpi{Id: k.ID, Name: k.Name, Monitoring: k.Monitoring,
						Achievement: dashPctOut(k.Achievement), Expected: dashPctOut(k.Expected)}
				})}
		}),
		YearProjects: mapItems(d.YearProjects, func(p dashboard.YearProject) gen.DashboardYearProject {
			return gen.DashboardYearProject{Id: p.ID, Name: p.Name, DueDate: dateOut(p.DueDate),
				CompletedOn: nullableDateOut(p.CompletedOn), OnTime: p.OnTime}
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

func riskCountsOut(c dashboard.RiskCounts) gen.RiskCounts {
	return gen.RiskCounts{OnTrack: i32(c.OnTrack), Late: i32(c.Late),
		NotMeasured: i32(c.NotMeasured), Monitoring: i32(c.Monitoring), Total: i32(c.Total())}
}

func dashPctOut(v *float64) nullable.Nullable[gen.AchievementPercent] {
	if v == nil {
		return nullable.NewNullNullable[gen.AchievementPercent]()
	}
	return nullable.NewNullableWithValue(progress.Round1(*v))
}

func dashPersonOut(p *dashboard.Person) nullable.Nullable[gen.UserSummary] {
	if p == nil {
		return nullable.NewNullNullable[gen.UserSummary]()
	}
	return nullable.NewNullableWithValue(gen.UserSummary{Id: p.ID, Name: p.Name})
}

func divisionSummaryOut(s dashboard.Summary) gen.DashboardDivisionSummary {
	return gen.DashboardDivisionSummary{Division: gen.DivisionRef{Id: s.Division.ID, Name: s.Division.Name},
		ObjectiveAchievement: dashPctOut(s.ObjectiveAchievement),
		Objectives:           riskCountsOut(s.Objectives), Kpis: riskCountsOut(s.KPIs), Projects: riskCountsOut(s.Projects),
		KpisNeedingCheckin: i32(s.KPIsNeedingCheckin), MeasuredKpiCount: i32(s.MeasuredKPIs), ScoredKpiCount: i32(s.ScoredKPIs),
		Score: divisionScoreOut(s), ProjectPoints: progress.Round1(progress.ProjectPoints(s.ProjectsOnTime, s.ProjectsCounted)),
		ProjectsOnTime: i32(s.ProjectsOnTime), ProjectsCounted: i32(s.ProjectsCounted)}
}

func divisionScoreOut(s dashboard.Summary) nullable.Nullable[gen.AchievementPercent] {
	return dashPctOut(progress.DivisionScore(s.ObjectiveAchievement, s.ProjectsOnTime, s.ProjectsCounted))
}

func i32(n int) int32 {
	return intconv.SaturateInt32(n)
}
