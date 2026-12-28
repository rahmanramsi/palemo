package personalscore

import (
	"context"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/intconv"
)

type PersonRow struct {
	Person         Ref
	KPIAverage     *float64
	ProjectPoints  float64
	Score          *float64
	MissingPeriods int
	SetAt          *time.Time
}

type DivisionPeople struct {
	Division       Ref
	Year           int
	AsOf           time.Time
	People         []PersonRow
	Truncated      bool
	KPIsWithoutPIC int
}

func (s *Service) ListDivision(ctx context.Context, divisionID uuid.UUID, year *int32) (DivisionPeople, error) {
	c, y, err := s.divisionRead(ctx, divisionID, year)
	if err != nil {
		return DivisionPeople{}, err
	}
	var out DivisionPeople
	err = s.inTx(ctx, func(tx pgx.Tx) error {
		out, err = divisionPeople(ctx, q.New(tx), c, divisionID, y)
		return err
	})
	return out, err
}

func (s *Service) divisionRead(ctx context.Context, divisionID uuid.UUID, year *int32) (clock, int, error) {
	c, err := s.clock(ctx)
	if err != nil {
		return clock{}, 0, err
	}
	y, err := c.yearOf(year)
	if err != nil {
		return clock{}, 0, err
	}
	return c, y, authz.Require(ctx, authz.ActionDashboardDivision, authz.Resource{DivisionID: divisionID})
}

func divisionPeople(ctx context.Context, qs *q.Queries, c clock, divisionID uuid.UUID, year int) (DivisionPeople, error) {
	out := DivisionPeople{Year: year, AsOf: c.today, People: []PersonRow{}}
	tenant, y16 := c.p.TenantID, intconv.SaturateInt16(year)
	d, err := qs.DashboardGetDivision(ctx, q.DashboardGetDivisionParams{TenantID: tenant, ID: divisionID})
	if err != nil {
		return out, notFoundIfNoRows(err)
	}
	out.Division = Ref{d.ID, d.Name}
	people, err := qs.ListPersonalScorePeople(ctx, q.ListPersonalScorePeopleParams{TenantID: tenant, DivisionID: divisionID,
		Year: y16, Tz: c.p.Loc().String(), Today: pgDate(c.today), IncludeFormer: c.p.SeesAllDivisions(), RowLimit: MaxPeople + 1})
	if err != nil {
		return out, err
	}
	if len(people) > MaxPeople {
		people, out.Truncated = people[:MaxPeople], true
	}
	ids := make([]uuid.UUID, 0, len(people))
	for _, p := range people {
		ids = append(ids, p.ID)
	}
	kpis, err := loadKPIs(ctx, qs, c, year, rowScope{people: ids})
	if err != nil {
		return out, err
	}
	projects, err := loadProjects(ctx, qs, c, year, rowScope{people: ids})
	if err != nil {
		return out, err
	}
	locked, err := loadLocked(ctx, qs, tenant, year, ids)
	if err != nil {
		return out, err
	}
	withoutPIC, err := qs.CountYearKpisWithoutPic(ctx, q.CountYearKpisWithoutPicParams{TenantID: tenant, DivisionID: divisionID, Year: y16})
	if err != nil {
		return out, err
	}
	out.KPIsWithoutPIC = int(withoutPIC)
	kpisOf, projectsOf := map[uuid.UUID][]KPI{}, map[uuid.UUID][]Project{}
	for _, k := range kpis {
		for _, id := range k.pics {
			kpisOf[id] = append(kpisOf[id], k)
		}
	}
	for _, p := range projects {
		for _, id := range p.workers {
			projectsOf[id] = append(projectsOf[id], p)
		}
	}
	for _, p := range people {
		row := PersonRow{Person: Ref{p.ID, p.DisplayName}}
		if l, ok := locked[p.ID]; ok {
			row.KPIAverage, row.ProjectPoints, row.Score = &l.KPIAverage, l.ProjectPoints, &l.FinalScore
			row.MissingPeriods, row.SetAt = l.MissingPeriods, &l.SetAt
		} else {
			calc := calculate(p.ID, kpisOf[p.ID], projectsOf[p.ID], c.entryClosed(year))
			if p.Deactivated && len(calc.KPIs) == 0 && len(calc.Projects) == 0 {
				continue
			}
			row.KPIAverage, row.ProjectPoints, row.Score = calc.KPIAverage, calc.ProjectPoints, calc.Score
			row.MissingPeriods = calc.MissingPeriods
		}
		out.People = append(out.People, row)
	}
	return out, nil
}
