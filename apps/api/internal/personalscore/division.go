package personalscore

import (
	"context"
	"slices"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/platform/intconv"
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
		out, err = divisionPeople(ctx, tx, c, divisionID, y)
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

const sqlLockedScoresCountingDivision = `
SELECT s.user_id
FROM personal_scores s
WHERE s.tenant_id = $1 AND s.id = ANY($2::uuid[])
  AND (EXISTS (SELECT 1 FROM personal_score_kpis k
               WHERE k.tenant_id = s.tenant_id AND k.score_id = s.id AND k.division_id = $3)
    OR EXISTS (SELECT 1 FROM personal_score_projects p
               WHERE p.tenant_id = s.tenant_id AND p.score_id = s.id AND p.division_id = $3))`

func lockedPeopleCountedIn(ctx context.Context, tx pgx.Tx, tenantID, divisionID uuid.UUID, locked map[uuid.UUID]Locked) ([]uuid.UUID, error) {
	if len(locked) == 0 {
		return nil, nil
	}
	ids := make([]uuid.UUID, 0, len(locked))
	for _, l := range locked {
		ids = append(ids, l.ID)
	}
	rows, err := tx.Query(ctx, sqlLockedScoresCountingDivision, tenantID, ids, divisionID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
}

func divisionPeople(ctx context.Context, tx pgx.Tx, c clock, divisionID uuid.UUID, year int) (DivisionPeople, error) {
	qs := q.New(tx)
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
	seesEveryone := c.p.SeesAllDivisions()
	var lockedHere []uuid.UUID
	if !seesEveryone {
		if lockedHere, err = lockedPeopleCountedIn(ctx, tx, tenant, divisionID, locked); err != nil {
			return out, err
		}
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
		visible := seesEveryone || p.ID == c.p.UserID
		if l, ok := locked[p.ID]; ok {
			if !visible && !slices.Contains(lockedHere, p.ID) {
				continue
			}
			row.KPIAverage, row.ProjectPoints, row.Score = &l.KPIAverage, l.ProjectPoints, &l.FinalScore
			row.MissingPeriods, row.SetAt = l.MissingPeriods, &l.SetAt
		} else {
			calc := calculate(p.ID, kpisOf[p.ID], projectsOf[p.ID], c.entryClosed(year))
			if !visible && !countsIn(divisionID, calc.KPIs, calc.Projects) {
				continue
			}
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
