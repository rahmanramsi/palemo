package kpiimport

import (
	"context"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/kpiperiod"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/intconv"
)

const (
	maxObjectivesPerYear = 500
	maxPeople            = 5000
	maxTasksLoaded       = 50000
	maxActiveMissions    = 100
	maxKPIsLoaded        = 25000
	maxCheckinsLoaded    = 300000
	maxProjectsLoaded    = 5000
)

var errTooMuchData = apperr.New(apperr.ErrValidation, CodeImportDataTooBig,
	"The division has too many records for one import or export.")

type missionState struct {
	id       uuid.UUID
	position int32
	text     string
}

type objState struct {
	id              uuid.UUID
	name            string
	desc            *string
	missionID       uuid.UUID
	missionArchived bool
	missionPos      int32
	version         int32
	kpis            []*kpiState
}

type kpiVals struct {
	Name         string
	Unit         *string
	Baseline     *float64
	Target       *float64
	Direction    string
	Source       string
	Weight       int32
	PicID        *uuid.UUID
	PicIDs       []uuid.UUID
	Frequency    kpiperiod.Frequency
	Aggregation  kpiperiod.Aggregation
	Definition   *string
	TrackingOnly bool
}

func (v kpiVals) monitoring() bool { return v.TrackingOnly || v.Target == nil }

type taskState struct {
	id       uuid.UUID
	title    string
	position int32
}

type checkinState struct {
	id    uuid.UUID
	value float64
	note  *string
}

type projectState struct {
	id     uuid.UUID
	name   string
	closed bool
	tasks  []taskState
}

type kpiState struct {
	id       uuid.UUID
	obj      *objState
	vals     kpiVals
	picName  string
	position int32
	tasks    []taskState
	checkins map[time.Time]checkinState
}

type person struct {
	id    uuid.UUID
	email string
	name  string
}

type state struct {
	tenantID   uuid.UUID
	divisionID uuid.UUID
	divName    string
	vision     *string
	missions   []missionState
	objectives []*objState
	people     []person
	projects   map[string]*projectState
}

func numPtr(n pgtype.Numeric) *float64 {
	if !n.Valid {
		return nil
	}
	f, err := n.Float64Value()
	if err != nil || !f.Valid {
		return nil
	}
	v := kpiperiod.Round4(f.Float64)
	return &v
}

func textPtr(t pgtype.Text) *string {
	if !t.Valid {
		return nil
	}
	v := t.String
	return &v
}

func pgText(s *string) pgtype.Text {
	if s == nil {
		return pgtype.Text{}
	}
	return pgtype.Text{String: *s, Valid: true}
}

func pgFloat(f *float64) pgtype.Float8 {
	if f == nil {
		return pgtype.Float8{}
	}
	return pgtype.Float8{Float64: *f, Valid: true}
}

func loadState(ctx context.Context, qq *q.Queries, tenantID, divisionID uuid.UUID, year int, lock bool) (*state, error) {
	st := &state{tenantID: tenantID, divisionID: divisionID}
	if lock {
		d, err := qq.ImportLockDivision(ctx, q.ImportLockDivisionParams{TenantID: tenantID, ID: divisionID})
		if err != nil {
			return nil, err
		}
		st.divName, st.vision = d.Name, textPtr(d.Vision)
		if _, err := qq.ImportLockObjectives(ctx, q.ImportLockObjectivesParams{TenantID: tenantID, DivisionID: divisionID, Year: intconv.SaturateInt16(year)}); err != nil {
			return nil, err
		}
	} else {
		d, err := qq.ImportGetDivision(ctx, q.ImportGetDivisionParams{TenantID: tenantID, ID: divisionID})
		if err != nil {
			return nil, err
		}
		st.divName, st.vision = d.Name, textPtr(d.Vision)
	}
	ms, err := qq.ImportListActiveMissions(ctx, q.ImportListActiveMissionsParams{TenantID: tenantID, DivisionID: divisionID})
	if err != nil {
		return nil, err
	}
	if len(ms) > maxActiveMissions {
		return nil, errTooMuchData
	}
	for _, r := range ms {
		st.missions = append(st.missions, missionState{id: r.ID, position: r.Position, text: r.Text})
	}
	os, err := qq.ImportListObjectives(ctx, q.ImportListObjectivesParams{TenantID: tenantID, DivisionID: divisionID, Year: intconv.SaturateInt16(year)})
	if err != nil {
		return nil, err
	}
	if len(os) > maxObjectivesPerYear {
		return nil, errTooMuchData
	}
	byID := make(map[uuid.UUID]*objState, len(os))
	ids := make([]uuid.UUID, 0, len(os))
	for _, r := range os {
		o := &objState{id: r.ID, name: r.Name, desc: textPtr(r.Description), missionID: r.MissionID,
			missionArchived: r.MissionArchived, missionPos: r.MissionPosition, version: r.Version}
		st.objectives = append(st.objectives, o)
		byID[o.id] = o
		ids = append(ids, o.id)
	}
	ks, err := qq.ImportListKpis(ctx, q.ImportListKpisParams{TenantID: tenantID, DivisionID: divisionID, ObjectiveIds: ids})
	if err != nil {
		return nil, err
	}
	if len(ks) > maxKPIsLoaded {
		return nil, errTooMuchData
	}
	kByID := make(map[uuid.UUID]*kpiState, len(ks))
	kIDs := make([]uuid.UUID, 0, len(ks))
	for _, r := range ks {
		o := byID[r.ObjectiveID]
		if o == nil {
			continue
		}
		k := &kpiState{id: r.ID, obj: o, position: r.Position, checkins: map[time.Time]checkinState{},
			vals: kpiVals{
				Name: r.Name, Unit: textPtr(r.Unit), Baseline: numPtr(r.Baseline), Target: numPtr(r.Target),
				Direction: r.Direction, Source: r.ActualSource, Weight: r.Weight,
				PicID: r.PicID, Frequency: kpiperiod.Frequency(r.Frequency), Aggregation: kpiperiod.Aggregation(r.Aggregation),
				Definition: textPtr(r.Definition), TrackingOnly: r.TrackingOnly,
			}}
		if r.PicName.Valid {
			k.picName = r.PicName.String
		}
		o.kpis = append(o.kpis, k)
		kByID[k.id] = k
		kIDs = append(kIDs, k.id)
	}
	pics, err := qq.KpiPicsFor(ctx, q.KpiPicsForParams{TenantID: tenantID, KpiIds: kIDs})
	if err != nil {
		return nil, err
	}
	for _, r := range pics {
		if k := kByID[r.KpiID]; k != nil {
			k.vals.PicIDs = append(k.vals.PicIDs, r.UserID)
		}
	}
	ts, err := qq.ImportListTasks(ctx, q.ImportListTasksParams{TenantID: tenantID, DivisionID: divisionID, KpiIds: kIDs})
	if err != nil {
		return nil, err
	}
	if len(ts) > maxTasksLoaded {
		return nil, errTooMuchData
	}
	for _, r := range ts {
		if r.KpiID == nil || kByID[*r.KpiID] == nil {
			continue
		}
		k := kByID[*r.KpiID]
		k.tasks = append(k.tasks, taskState{id: r.ID, title: r.Title, position: r.Position})
	}
	cs, err := qq.ImportListCheckins(ctx, q.ImportListCheckinsParams{TenantID: tenantID, DivisionID: divisionID, KpiIds: kIDs})
	if err != nil {
		return nil, err
	}
	if len(cs) > maxCheckinsLoaded {
		return nil, errTooMuchData
	}
	for _, r := range cs {
		k := kByID[r.KpiID]
		if k == nil || !r.PeriodStart.Valid {
			continue
		}
		v := 0.0
		if p := numPtr(r.Value); p != nil {
			v = *p
		}
		d := r.PeriodStart.Time
		k.checkins[kpiperiod.Date(d.Year(), d.Month(), d.Day())] = checkinState{id: r.ID, value: v, note: textPtr(r.Note)}
	}
	ps, err := qq.ImportListDivisionPeople(ctx, q.ImportListDivisionPeopleParams{TenantID: tenantID, DivisionID: divisionID})
	if err != nil {
		return nil, err
	}
	if len(ps) > maxPeople {
		ps = ps[:maxPeople]
	}
	for _, r := range ps {
		st.people = append(st.people, person{id: r.ID, email: r.Email, name: r.DisplayName})
	}
	return st, nil
}

func projectYear(year int) (start, finish time.Time) {
	return kpiperiod.Date(year, time.January, 1), kpiperiod.Date(year, time.December, 31)
}

func pgDate(t time.Time) pgtype.Date { return pgtype.Date{Time: t, Valid: true} }

func loadProjects(ctx context.Context, qq *q.Queries, st *state, year int, names map[string]bool, lock bool) error {
	start, finish := projectYear(year)
	rows, err := qq.ImportListProjects(ctx, q.ImportListProjectsParams{
		TenantID: st.tenantID, DivisionID: st.divisionID, YearEnd: pgDate(finish), YearStart: pgDate(start)})
	if err != nil {
		return err
	}
	if len(rows) > maxProjectsLoaded {
		return errTooMuchData
	}
	st.projects = map[string]*projectState{}
	byID := map[uuid.UUID]*projectState{}
	ids := []uuid.UUID{}
	for _, r := range rows {
		key := norm(r.Name)
		if !names[key] || st.projects[key] != nil {
			continue
		}
		pr := &projectState{id: r.ID, name: r.Name, closed: authz.ProjectStatusClosed(r.Status)}
		st.projects[key], byID[r.ID] = pr, pr
		ids = append(ids, r.ID)
	}
	if len(ids) == 0 {
		return nil
	}
	if lock {
		held, err := qq.ImportShareProjects(ctx, q.ImportShareProjectsParams{TenantID: st.tenantID, DivisionID: st.divisionID, Ids: ids})
		if err != nil {
			return err
		}
		if len(held) != len(ids) {
			return errStale
		}
		for _, r := range held {
			byID[r.ID].closed = authz.ProjectStatusClosed(r.Status)
		}
	}
	ts, err := qq.ImportListProjectTasks(ctx, q.ImportListProjectTasksParams{TenantID: st.tenantID, DivisionID: st.divisionID, ProjectIds: ids})
	if err != nil {
		return err
	}
	if len(ts) > maxTasksLoaded {
		return errTooMuchData
	}
	for _, r := range ts {
		if r.ProjectID == nil || byID[*r.ProjectID] == nil {
			continue
		}
		pr := byID[*r.ProjectID]
		pr.tasks = append(pr.tasks, taskState{id: r.ID, title: r.Title, position: r.Position})
	}
	return nil
}
