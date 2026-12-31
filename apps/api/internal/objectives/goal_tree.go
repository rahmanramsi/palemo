package objectives

import (
	"cmp"
	"context"
	"slices"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/org"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/platform/intconv"
	"github.com/palemo/palemo/api/internal/progress"
)

const (
	MaxTreeDivisions  = 500
	MaxTreeObjectives = 500
	MaxTreeKPIs       = 1000
)

type GoalDivision struct {
	ID             uuid.UUID
	Name           string
	TaskPrefix     string
	Vision         *string
	ArchivedAt     *time.Time
	ObjectiveCount int32
	KPICount       int32
	Loaded         bool
	Truncated      bool
	Achievement    *float64
	Missions       []org.MissionSummaryItem
	Objectives     []Objective
}

type GoalTree struct {
	Year      int32
	Truncated bool
	Divisions []GoalDivision
}

func requireGoalTree(ctx context.Context, p authz.Principal, divisionID *uuid.UUID) error {
	if divisionID != nil {
		if !p.CanReadDivision(*divisionID) {
			return apperr.ErrNotFound
		}
		return authz.Require(ctx, authz.ActionObjectiveList, authz.Resource{DivisionID: *divisionID})
	}
	if !p.SeesAllDivisions() {
		return authz.Decision{Effect: authz.Deny}.Err()
	}
	return authz.Require(ctx, authz.ActionObjectiveList, authz.Resource{})
}

func (s *Service) GoalTree(ctx context.Context, year int32, divisionID *uuid.UUID) (GoalTree, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return GoalTree{}, err
	}
	if err := requireGoalTree(ctx, p, divisionID); err != nil {
		return GoalTree{}, err
	}
	today := s.today()
	out := GoalTree{Year: year, Divisions: []GoalDivision{}}
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		y := intconv.SaturateInt16(int(year))
		rows, err := qq.ListGoalTreeDivisions(ctx, q.ListGoalTreeDivisionsParams{TenantID: p.TenantID, Year: y,
			DivisionID: divisionID, RowLimit: MaxTreeDivisions + 1})
		if err != nil {
			return err
		}
		if divisionID != nil && len(rows) == 0 {
			return apperr.ErrNotFound
		}
		if len(rows) > MaxTreeDivisions {
			rows, out.Truncated = rows[:MaxTreeDivisions], true
		}
		load := make([]uuid.UUID, 0, len(rows))
		roomObjectives, roomKPIs := int32(MaxTreeObjectives), int32(MaxTreeKPIs)
		for _, r := range rows {
			d := GoalDivision{ID: r.ID, Name: r.Name, TaskPrefix: r.TaskPrefix, Vision: textPtr(r.Vision),
				ObjectiveCount: r.ObjectiveCount, KPICount: r.KpiCount, Missions: []org.MissionSummaryItem{}, Objectives: []Objective{}}
			if r.ArchivedAt.Valid {
				at := r.ArchivedAt.Time.UTC()
				d.ArchivedAt = &at
			}
			fits := r.ObjectiveCount <= roomObjectives && r.KpiCount <= roomKPIs
			d.Loaded = fits || divisionID != nil
			d.Truncated = d.Loaded && !fits
			if d.Loaded {
				load = append(load, d.ID)
				roomObjectives -= r.ObjectiveCount
				roomKPIs -= r.KpiCount
			}
			out.Divisions = append(out.Divisions, d)
		}
		return s.fillGoalTree(ctx, qq, p.TenantID, y, today, load, out.Divisions)
	})
	return out, err
}

func (s *Service) fillGoalTree(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, year int16, today time.Time, load []uuid.UUID, divisions []GoalDivision) error {
	if len(load) == 0 {
		return nil
	}
	found, err := qq.ListGoalTreeObjectives(ctx, q.ListGoalTreeObjectivesParams{TenantID: tenantID, DivisionIds: load, Year: year,
		RowLimit: MaxTreeObjectives})
	if err != nil {
		return err
	}
	rows := make([]objRow, 0, len(found))
	years := make(map[uuid.UUID]int, len(found))
	var kpiTotal int32
	for _, r := range found {
		if kpiTotal += r.KpiCount; kpiTotal > MaxTreeKPIs {
			break
		}
		rows = append(rows, objRow{ID: r.ID, DivisionID: r.DivisionID, Year: r.Year, Name: r.Name,
			MissionID: r.MissionID, CreatedBy: r.CreatedBy, CreatedAt: r.CreatedAt, UpdatedAt: r.UpdatedAt, Version: r.Version})
		years[r.ID] = int(r.Year)
	}
	kpis, err := kpisOf(ctx, qq, tenantID, years, today)
	if err != nil {
		return err
	}
	used, err := missionsOf(ctx, qq, tenantID, rows)
	if err != nil {
		return err
	}
	names, err := creatorNames(ctx, qq, tenantID, rows)
	if err != nil {
		return err
	}
	active, err := qq.ListActiveMissionsForDivisions(ctx, q.ListActiveMissionsForDivisionsParams{TenantID: tenantID, DivisionIds: load})
	if err != nil {
		return err
	}
	missions := make(map[uuid.UUID][]org.Mission, len(load))
	for _, m := range active {
		missions[m.DivisionID] = append(missions[m.DivisionID], org.MissionFrom(m.ID, m.DivisionID, m.Position, m.Text, m.ArchivedAt))
	}
	for _, m := range used {
		if m.ArchivedAt != nil {
			missions[m.DivisionID] = append(missions[m.DivisionID], m)
		}
	}
	objectives := make(map[uuid.UUID][]Objective, len(load))
	for _, r := range rows {
		o := objectiveFrom(r, kpis[r.ID], today)
		o.Mission = used[r.MissionID]
		o.CreatedByName = nameOf(names, r.CreatedBy)
		objectives[r.DivisionID] = append(objectives[r.DivisionID], o)
	}
	for i := range divisions {
		d := &divisions[i]
		if !d.Loaded {
			continue
		}
		if os := objectives[d.ID]; os != nil {
			d.Objectives = os
		}
		if d.Truncated {
			if d.Missions, err = org.MissionSummaryOf(ctx, qq, tenantID, d.ID, year, today); err != nil {
				return err
			}
			continue
		}
		d.Missions = summarizeMissions(missions[d.ID], d.Objectives)
		d.Achievement = averageAchievement(d.Objectives)
	}
	return nil
}

func averageAchievement(os []Objective) *float64 {
	var sum float64
	n := 0
	for _, o := range os {
		if o.Achievement != nil {
			sum += *o.Achievement
			n++
		}
	}
	if n == 0 {
		return nil
	}
	mean := sum / float64(n)
	return &mean
}

func summarizeMissions(ms []org.Mission, os []Objective) []org.MissionSummaryItem {
	slices.SortFunc(ms, func(a, b org.Mission) int {
		switch {
		case a.ArchivedAt == nil && b.ArchivedAt != nil:
			return -1
		case a.ArchivedAt != nil && b.ArchivedAt == nil:
			return 1
		}
		c := cmp.Compare(a.Position, b.Position)
		if c == 0 && a.ArchivedAt != nil {
			c = a.ArchivedAt.Compare(*b.ArchivedAt)
		}
		return cmp.Or(c, a.ID.Compare(b.ID))
	})
	by := make(map[uuid.UUID][]Objective, len(ms))
	for _, o := range os {
		by[o.Mission.ID] = append(by[o.Mission.ID], o)
	}
	out := make([]org.MissionSummaryItem, 0, len(ms))
	for _, m := range ms {
		it := org.MissionSummaryItem{Mission: m, ObjectiveCount: intconv.SaturateInt32(len(by[m.ID])), Achievement: averageAchievement(by[m.ID])}
		for _, o := range by[m.ID] {
			switch o.Risk {
			case progress.OnTrack:
				it.OnTrack++
			case progress.Late:
				it.Late++
			default:
				it.NotMeasured++
			}
			it.KPIs += intconv.SaturateInt32(len(o.KPIs))
			it.ScoredKPIs += intconv.SaturateInt32(o.Coverage.Scored)
			it.MeasuredKPIs += intconv.SaturateInt32(o.Coverage.Measured)
		}
		out = append(out, it)
	}
	return out
}
