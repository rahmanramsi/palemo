package dashboard

import (
	"context"
	"errors"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/kpiperiod"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/intconv"
	"github.com/palemo/palemo/v2/api/internal/progress"
)

var errTooManyYearRows = errors.New("dashboard: more objectives, KPIs or projects in a year than one page may read")

func loadYear(ctx context.Context, qs *q.Queries, ci ctxInfo, divisionID uuid.UUID, out *Division) error {
	kpis, err := loadYearKPIs(ctx, qs, ci, divisionID, out.Year)
	if err != nil {
		return err
	}
	out.Months = monthPoints(kpis, out.Year, ci.today)
	objectives, err := qs.YearObjectives(ctx, q.YearObjectivesParams{TenantID: ci.p.TenantID, DivisionID: divisionID,
		Year: year16(out.Year), RowLimit: MaxYearRows + 1})
	if err != nil {
		return err
	}
	if len(objectives) > MaxYearRows {
		return errTooManyYearRows
	}
	kpisOf := map[uuid.UUID][]yearKPI{}
	for _, k := range kpis {
		kpisOf[k.ObjectiveID] = append(kpisOf[k.ObjectiveID], k)
		if k.CountedFromTasks && k.scoredAndMeasured() {
			out.KPIsFromTasks++
		}
	}
	for _, o := range objectives {
		item := YearObjective{ID: o.ID, Name: o.Name, KPIs: []YearKPI{},
			Achievement: divisionAverage(kpisOf[o.ID], func(k yearKPI) *float64 { return k.Achievement }),
			Expected:    divisionAverage(kpisOf[o.ID], func(k yearKPI) *float64 { return k.expectedNow(out.Year, ci.today) })}
		for _, k := range kpisOf[o.ID] {
			item.KPIs = append(item.KPIs, YearKPI{ID: k.ID, Name: k.Name, Monitoring: k.Monitoring,
				Achievement: k.Achievement, Expected: k.expectedNow(out.Year, ci.today)})
		}
		out.YearObjectives = append(out.YearObjectives, item)
	}
	projects, err := qs.YearProjectResults(ctx, q.YearProjectResultsParams{TenantID: ci.p.TenantID, Year: intconv.SaturateInt32(out.Year),
		Today: pgDate(ci.today), Tz: ci.loc.String(), DivisionID: &divisionID, RowLimit: MaxYearRows + 1})
	if err != nil {
		return err
	}
	if len(projects) > MaxYearRows {
		return errTooManyYearRows
	}
	for _, r := range projects {
		p := YearProject{ID: r.ID, Name: r.Name, DueDate: r.DueDate.Time, OnTime: r.OnTime}
		if r.CompletedOn.Valid {
			p.CompletedOn = &r.CompletedOn.Time
		}
		out.YearProjects = append(out.YearProjects, p)
	}
	return nil
}

func loadYearKPIs(ctx context.Context, qs *q.Queries, ci ctxInfo, divisionID uuid.UUID, year int) ([]yearKPI, error) {
	rows, err := qs.YearKpiResults(ctx, q.YearKpiResultsParams{TenantID: ci.p.TenantID, Year: year16(year),
		DivisionID: &divisionID, RowLimit: MaxYearRows + 1})
	if err != nil {
		return nil, err
	}
	if len(rows) > MaxYearRows {
		return nil, errTooManyYearRows
	}
	out := make([]yearKPI, 0, len(rows))
	for _, r := range rows {
		k := yearKPI{ID: r.ID, Name: r.Name, ObjectiveID: r.ObjectiveID, Weight: int(r.Weight), Monitoring: r.Monitoring,
			Achievement: measured(r.Measured, r.Achievement), Baseline: present(r.HasBaseline, r.Baseline), Target: present(r.HasTarget, r.Target),
			Aggregation: kpiperiod.Aggregation(r.Aggregation), Frequency: kpiperiod.Frequency(r.Frequency),
			CountedFromTasks: progress.Source(r.ActualSource) != progress.SourceCheckins}
		for i, d := range r.CheckinStarts {
			k.Values = append(k.Values, kpiperiod.Value{Start: d.Time, Value: r.CheckinValues[i]})
		}
		out = append(out, k)
	}
	return out, nil
}

func present(ok bool, v float64) *float64 {
	if !ok {
		return nil
	}
	return &v
}
