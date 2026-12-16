package objectives

import (
	"context"
	"maps"
	"slices"
	"strconv"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/knowledgelinks"
	"github.com/palemo/palemo/v2/api/internal/kpiperiod"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/intconv"
	"github.com/palemo/palemo/v2/api/internal/platform/pagination"
	"github.com/palemo/palemo/v2/api/internal/progress"
)

func EqualSplit(n int) []int32 {
	if n <= 0 {
		return nil
	}
	out := make([]int32, n)
	base, rem := 100/n, 100%n
	for i := range out {
		out[i] = intconv.SaturateInt32(base)
		if i < rem {
			out[i]++
		}
	}
	return out
}

func kpiFromGet(r q.GetKpiRow, today time.Time, loc *time.Location) KPI {
	return kpiFrom(kpiRow{
		ID: r.ID, ObjectiveID: r.ObjectiveID, DivisionID: r.DivisionID, Name: r.Name, Unit: r.Unit,
		Baseline: r.Baseline, Target: r.Target, ActualSource: r.ActualSource, Actual: r.Actual,
		Direction: r.Direction, Weight: r.Weight, PicID: r.PicID, PicName: r.PicName, Position: r.Position,
		Version: r.Version, CreatedAt: r.CreatedAt, UpdatedAt: r.UpdatedAt, TasksDone: r.TasksDone, TasksTotal: r.TasksTotal,
		Frequency: r.Frequency, Aggregation: r.Aggregation, Definition: r.Definition, TrackingOnly: r.TrackingOnly,
		EvidenceRequired: r.EvidenceRequired, CheckinStarts: r.CheckinStarts, CheckinValues: r.CheckinValues, LastCheckinAt: r.LastCheckinAt,
	}, int(r.ObjectiveYear), today, loc)
}

func (s *Service) kpiRes(p authz.Principal, r q.GetKpiRow, today time.Time) authz.Resource {
	return authz.Resource{
		DivisionID: r.DivisionID,
		IsPIC:      slices.Contains(r.PicIds, p.UserID) || (r.PicID != nil && *r.PicID == p.UserID),
		PastYear:   progress.IsPastYear(int(r.ObjectiveYear), today),
	}
}

func resplit(ctx context.Context, qq *q.Queries, tenantID, objectiveID uuid.UUID) (before, after map[string]int32, err error) {
	cur, err := qq.ListObjectiveKpiWeights(ctx, q.ListObjectiveKpiWeightsParams{TenantID: tenantID, ObjectiveID: objectiveID})
	if err != nil {
		return nil, nil, err
	}
	ids := make([]uuid.UUID, 0, len(cur))
	before = map[string]int32{}
	for _, k := range cur {
		if !k.Monitoring {
			ids = append(ids, k.ID)
			before[k.ID.String()] = k.Weight
		}
	}
	if len(ids) == 0 {
		return nil, nil, nil
	}
	split := EqualSplit(len(ids))
	after = make(map[string]int32, len(ids))
	for i, id := range ids {
		after[id.String()] = split[i]
	}
	if _, err := qq.SetKpiWeights(ctx, q.SetKpiWeightsParams{Ids: ids, Weights: split, TenantID: tenantID, ObjectiveID: objectiveID}); err != nil {
		return nil, nil, err
	}
	return before, after, nil
}

func recordWeights(ctx context.Context, tx pgx.Tx, objectiveID uuid.UUID, before, after map[string]int32, vBefore, vAfter int32) error {
	return audit.Record(ctx, tx, audit.Event{
		Action: "objective.set_kpi_weights", EntityType: audit.EntityObjective, EntityID: objectiveID,
		Before: audit.Fields{"kpi_weights": before, "version": vBefore},
		After:  audit.Fields{"kpi_weights": after, "version": vAfter},
	})
}

func ResplitWeightsTx(ctx context.Context, tx pgx.Tx, tenantID, objectiveID uuid.UUID) error {
	qq := q.New(tx)
	lock, err := qq.LockObjective(ctx, q.LockObjectiveParams{TenantID: tenantID, ID: objectiveID})
	if err != nil {
		return notFoundIfNoRows(err)
	}
	wb, wa, err := resplit(ctx, qq, tenantID, objectiveID)
	if err != nil || maps.Equal(wb, wa) {
		return err
	}
	r, err := qq.BumpObjectiveVersion(ctx, q.BumpObjectiveVersionParams{TenantID: tenantID, ID: objectiveID})
	if err != nil {
		return err
	}
	return recordWeights(ctx, tx, objectiveID, wb, wa, lock.Version, r.Version)
}

type WeightInput struct {
	KpiID  uuid.UUID
	Weight int32
}

func (s *Service) SetWeights(ctx context.Context, objectiveID uuid.UUID, version int32, ws []WeightInput) (Objective, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Objective{}, err
	}
	today := s.today()
	var o Objective
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		lock, err := qq.LockObjective(ctx, q.LockObjectiveParams{TenantID: p.TenantID, ID: objectiveID})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if err := authz.Require(ctx, authz.ActionKpiWrite, objectiveRes(objRow(lock), today)); err != nil {
			return err
		}
		if err := checkVersion(version, lock.Version); err != nil {
			return err
		}
		cur, err := qq.ListObjectiveKpiWeights(ctx, q.ListObjectiveKpiWeightsParams{TenantID: p.TenantID, ObjectiveID: objectiveID})
		if err != nil {
			return err
		}
		before := make(map[string]int32, len(cur))
		for _, k := range cur {
			if !k.Monitoring {
				before[k.ID.String()] = k.Weight
			}
		}
		after := make(map[string]int32, len(ws))
		ids := make([]uuid.UUID, 0, len(ws))
		weights := make([]int32, 0, len(ws))
		total := 0
		for _, w := range ws {
			if _, ok := before[w.KpiID.String()]; !ok {
				return apperr.New(apperr.ErrValidation, CodeKpiWeightsIncomplete, "List every scored (not monitoring) KPI of the objective exactly once.")
			}
			after[w.KpiID.String()] = w.Weight
			ids = append(ids, w.KpiID)
			weights = append(weights, w.Weight)
			total += int(w.Weight)
		}
		if len(after) != len(before) || len(ws) != len(before) {
			return apperr.New(apperr.ErrValidation, CodeKpiWeightsIncomplete, "List every scored (not monitoring) KPI of the objective exactly once.")
		}
		if total != 100 {
			return apperr.New(apperr.ErrValidation, CodeKpiWeightsNot100, "KPI weights must total 100.")
		}
		if _, err := qq.SetKpiWeights(ctx, q.SetKpiWeightsParams{Ids: ids, Weights: weights, TenantID: p.TenantID, ObjectiveID: objectiveID}); err != nil {
			return err
		}
		r, err := qq.BumpObjectiveVersion(ctx, q.BumpObjectiveVersionParams{TenantID: p.TenantID, ID: objectiveID})
		if err != nil {
			return err
		}
		if o, err = loadDetail(ctx, qq, p.TenantID, objRow(r), today); err != nil {
			return err
		}
		return recordWeights(ctx, tx, objectiveID, before, after, lock.Version, r.Version)
	})
	return o, err
}

func (s *Service) ListKPIs(ctx context.Context, objectiveID uuid.UUID, cursor *string, limit int) (pagination.Page[KPI], error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return pagination.Page[KPI]{}, err
	}
	today := s.today()
	fh := pagination.FilterHash("kpis:position,id", pagination.Filters{"objective_id": objectiveID.String()})
	var out pagination.Page[KPI]
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		obj, err := qq.GetObjective(ctx, q.GetObjectiveParams{TenantID: p.TenantID, ID: objectiveID})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if err := authz.Require(ctx, authz.ActionKpiRead, authz.Resource{DivisionID: obj.DivisionID}); err != nil {
			return err
		}
		fetch := func(after []string, id uuid.UUID, limit int32, backward bool) ([]kpiRow, error) {
			pos := int32(-1)
			if after != nil {
				if len(after) != 1 {
					return nil, pagination.ErrInvalidCursor
				}
				n, err := strconv.ParseInt(after[0], 10, 32)
				if err != nil {
					return nil, pagination.ErrInvalidCursor
				}
				pos = int32(n)
			}
			if backward {
				rs, err := qq.ListObjectiveKpisBefore(ctx, q.ListObjectiveKpisBeforeParams{TenantID: p.TenantID, ObjectiveID: objectiveID,
					BeforePosition: pos, BeforeID: id, RowLimit: limit})
				return convRows(rs, func(r q.ListObjectiveKpisBeforeRow) kpiRow { return kpiRow(r) }), err
			}
			rs, err := qq.ListObjectiveKpis(ctx, q.ListObjectiveKpisParams{TenantID: p.TenantID, ObjectiveID: objectiveID,
				AfterPosition: pos, AfterID: id, RowLimit: limit})
			return convRows(rs, func(r q.ListObjectiveKpisRow) kpiRow { return kpiRow(r) }), err
		}
		key := func(r kpiRow) ([]string, uuid.UUID) { return []string{strconv.Itoa(int(r.Position))}, r.ID }
		page, err := pagination.Keyset(cursor, limit, fh, key, nil, fetch)
		if err != nil {
			return err
		}
		out = pagination.MapPage(page, func(r kpiRow) KPI { return kpiFrom(r, int(obj.Year), today, p.Loc()) })
		ptrs := make([]*KPI, 0, len(out.Items))
		for i := range out.Items {
			ptrs = append(ptrs, &out.Items[i])
		}
		return attachKpiPics(ctx, qq, p.TenantID, ptrs)
	})
	return out, err
}

func (s *Service) GetKPI(ctx context.Context, id uuid.UUID) (KPI, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return KPI{}, err
	}
	today := s.today()
	var k KPI
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		r, err := qq.GetKpi(ctx, q.GetKpiParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if err := authz.Require(ctx, authz.ActionKpiRead, s.kpiRes(p, r, today)); err != nil {
			return err
		}
		k, err = loadSingleKPI(ctx, qq, p.TenantID, r, today)
		return err
	})
	return k, err
}

func loadSingleKPI(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, r q.GetKpiRow, today time.Time) (KPI, error) {
	k := kpiFromGet(r, today, principalLocation(ctx))
	if err := attachKpiPics(ctx, qq, tenantID, []*KPI{&k}); err != nil {
		return KPI{}, err
	}
	cs, err := qq.ListKpiCheckins(ctx, q.ListKpiCheckinsParams{TenantID: tenantID, KpiID: k.ID})
	if err != nil {
		return KPI{}, err
	}
	checkins := make([]Checkin, 0, len(cs))
	for _, c := range cs {
		checkins = append(checkins, checkinFromList(q.ListKpiCheckinsForKpisRow(c), k.Frequency))
	}
	k.Periods = periodsOf(k, checkins, today)
	links, err := linksOf(ctx, qq, knowledgelinks.TargetKpi, k.ID)
	k.KnowledgeLinks = &links
	return k, err
}

func periodsOf(k KPI, checkins []Checkin, today time.Time) []PeriodValue {
	ps := kpiperiod.Periods(k.Frequency, k.Year)
	exp := kpiperiod.Expected(k.Aggregation, k.Frequency, k.Year, k.Baseline, k.Target)
	var toDate []*float64
	byStart := map[string]*Checkin{}
	if k.Source == SourceCheckins {
		toDate = kpiperiod.ToDate(k.Aggregation, k.Frequency, k.Year, k.Values)
		for i := range checkins {
			byStart[checkins[i].Period.StartString()] = &checkins[i]
		}
	}
	completed := kpiperiod.Completed(k.Frequency, k.Year, today)
	out := make([]PeriodValue, 0, len(ps))
	for i, pd := range ps {
		v := PeriodValue{Period: pd, Completed: pd.Index <= completed, Expected: exp[i], Checkin: byStart[pd.StartString()]}
		if toDate != nil {
			v.ActualToDate = toDate[i]
		}
		out = append(out, v)
	}
	return out
}

type KPIInput struct {
	Name             string
	Unit             *string
	Baseline         *float64
	Target           *float64
	Direction        progress.Direction
	PicID            *uuid.UUID
	PicIDs           []uuid.UUID
	Source           progress.Source
	Actual           *float64
	Definition       *string
	Frequency        *kpiperiod.Frequency
	Aggregation      *kpiperiod.Aggregation
	TrackingOnly     bool
	EvidenceRequired bool
}

func checkRules(r KPIRules, actualSent bool) error {
	if !actualSent {
		r.Actual = nil
	}
	fes := ValidateKPIRules(r)
	for _, code := range []string{CodeKpiActualReadOnly, CodeKpiTargetEqualsBaseline} {
		for _, fe := range fes {
			if fe.Code == code {
				return apperr.New(apperr.ErrValidation, code, fe.Message)
			}
		}
	}
	if len(fes) == 0 {
		return nil
	}
	v := &apperr.ValidationError{}
	for _, fe := range fes {
		v.Add(fe.Field, fe.Code, fe.Message)
	}
	return v
}

func floatPtr(f *float64) pgtype.Float8 {
	if f == nil {
		return pgtype.Float8{}
	}
	return pgtype.Float8{Float64: *f, Valid: true}
}

func numOrNil(f *float64) any {
	if f == nil {
		return nil
	}
	return *f
}

type kpiState struct {
	Name             string
	Unit             *string
	Baseline         *float64
	Target           *float64
	Source           string
	Actual           *float64
	Direction        string
	PicID            *uuid.UUID
	PicIDs           []uuid.UUID
	Frequency        string
	Aggregation      string
	Definition       *string
	TrackingOnly     bool
	EvidenceRequired bool
}

func (k kpiState) audit() audit.Fields {
	f := audit.Fields{"name": k.Name, "unit": strOrNil(k.Unit), "baseline": numOrNil(k.Baseline), "target": numOrNil(k.Target),
		"actual_source": k.Source, "direction": k.Direction, "actual": numOrNil(k.Actual), "pic_id": nil,
		"frequency": k.Frequency, "aggregation": k.Aggregation, "definition": strOrNil(k.Definition),
		"tracking_only": k.TrackingOnly, "evidence_required": k.EvidenceRequired}
	if k.PicID != nil {
		f["pic_id"] = k.PicID.String()
	}
	ids := make([]string, 0, len(k.PicIDs))
	for _, id := range k.PicIDs {
		ids = append(ids, id.String())
	}
	f["pic_ids"] = ids
	return f
}

func (k kpiState) equal(o kpiState) bool {
	return k.Name == o.Name && eqPtr(k.Unit, o.Unit) && eqPtr(k.Baseline, o.Baseline) && eqPtr(k.Target, o.Target) &&
		k.Source == o.Source && eqPtr(k.Actual, o.Actual) && k.Direction == o.Direction && eqPtr(k.PicID, o.PicID) && slices.Equal(k.PicIDs, o.PicIDs) &&
		k.Frequency == o.Frequency && k.Aggregation == o.Aggregation && eqPtr(k.Definition, o.Definition) &&
		k.TrackingOnly == o.TrackingOnly && k.EvidenceRequired == o.EvidenceRequired
}

func eqPtr[T comparable](a, b *T) bool {
	if a == nil || b == nil {
		return a == b
	}
	return *a == *b
}

func (k kpiState) rules() KPIRules {
	unit := ""
	if k.Unit != nil {
		unit = *k.Unit
	}
	return KPIRules{Unit: unit, Baseline: k.Baseline, Target: k.Target, Direction: progress.Direction(k.Direction),
		Source: progress.Source(k.Source), Frequency: kpiperiod.Frequency(k.Frequency),
		Aggregation: kpiperiod.Aggregation(k.Aggregation), TrackingOnly: k.TrackingOnly, Actual: k.Actual}
}

func stateOf(r q.GetKpiRow) kpiState {
	return kpiState{Name: r.Name, Unit: textPtr(r.Unit), Baseline: numPtr(r.Baseline), Target: numPtr(r.Target),
		Source: r.ActualSource, Actual: numPtr(r.Actual), Direction: r.Direction, PicID: r.PicID, PicIDs: r.PicIds,
		Frequency: r.Frequency, Aggregation: r.Aggregation, Definition: textPtr(r.Definition), TrackingOnly: r.TrackingOnly,
		EvidenceRequired: r.EvidenceRequired}
}

func (s *Service) CreateKPI(ctx context.Context, objectiveID uuid.UUID, in KPIInput) (KPI, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return KPI{}, err
	}
	today := s.today()
	st := kpiState{Name: in.Name, Unit: in.Unit, Baseline: in.Baseline, Target: in.Target, Source: string(in.Source),
		Actual: in.Actual, Direction: string(in.Direction), PicID: in.PicID, PicIDs: kpiPicList(in.PicID, in.PicIDs), Frequency: string(kpiperiod.DefaultFrequency),
		Definition: in.Definition, TrackingOnly: in.TrackingOnly, EvidenceRequired: in.EvidenceRequired}
	if in.Frequency != nil {
		st.Frequency = string(*in.Frequency)
	}
	unit := ""
	if in.Unit != nil {
		unit = *in.Unit
	}
	st.Aggregation = string(kpiperiod.DefaultAggregation(unit))
	if in.Aggregation != nil {
		st.Aggregation = string(*in.Aggregation)
	}
	var k KPI
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		obj, err := qq.GetObjective(ctx, q.GetObjectiveParams{TenantID: p.TenantID, ID: objectiveID})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if err := authz.Require(ctx, authz.ActionKpiWrite, objectiveRes(obj, today)); err != nil {
			return err
		}
		lock, err := qq.LockObjective(ctx, q.LockObjectiveParams{TenantID: p.TenantID, ID: objectiveID})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if err := authz.Require(ctx, authz.ActionKpiWrite, objectiveRes(objRow(lock), today)); err != nil {
			return err
		}
		n, err := qq.CountObjectiveKpis(ctx, q.CountObjectiveKpisParams{TenantID: p.TenantID, ObjectiveID: objectiveID})
		if err != nil {
			return err
		}
		if n >= MaxKPIsPerObjective {
			return apperr.New(apperr.ErrValidation, CodeKpiLimitReached, "An objective holds at most 50 KPIs.")
		}
		if err := checkRules(st.rules(), true); err != nil {
			return err
		}
		st.PicID = primaryPic(st.PicIDs)
		if err := checkPICs(ctx, qq, p.TenantID, lock.DivisionID, st.PicIDs, in.PicIDs != nil); err != nil {
			return err
		}
		pos, err := qq.NextKpiPosition(ctx, q.NextKpiPositionParams{TenantID: p.TenantID, ObjectiveID: objectiveID})
		if err != nil {
			return err
		}
		id, err := qq.CreateKpi(ctx, q.CreateKpiParams{
			TenantID: p.TenantID, DivisionID: lock.DivisionID, ObjectiveID: objectiveID, Name: in.Name,
			Unit: ptrText(in.Unit), Baseline: floatPtr(in.Baseline), Target: floatPtr(in.Target), ActualSource: st.Source,
			Actual: floatPtr(st.Actual), Direction: st.Direction, PicID: st.PicID, CreatedBy: p.UserID, Position: pos,
			Frequency: st.Frequency, Aggregation: st.Aggregation, Definition: ptrText(in.Definition), TrackingOnly: in.TrackingOnly,
		})
		if err != nil {
			return err
		}
		if err := writeKpiPics(ctx, qq, p.TenantID, id, st.PicIDs); err != nil {
			return err
		}
		if in.EvidenceRequired {
			if err := qq.SetKpiEvidenceRequired(ctx, q.SetKpiEvidenceRequiredParams{TenantID: p.TenantID, ID: id, EvidenceRequired: true}); err != nil {
				return err
			}
		}
		var wb, wa map[string]int32
		if !progress.Monitoring(in.TrackingOnly, in.Target) {
			if wb, wa, err = resplit(ctx, qq, p.TenantID, objectiveID); err != nil {
				return err
			}
		}
		r, err := qq.BumpObjectiveVersion(ctx, q.BumpObjectiveVersionParams{TenantID: p.TenantID, ID: objectiveID})
		if err != nil {
			return err
		}
		g, err := qq.GetKpi(ctx, q.GetKpiParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return err
		}
		k = kpiFromGet(g, today, p.Loc())
		one := []*KPI{&k}
		if err := attachKpiPics(ctx, qq, p.TenantID, one); err != nil {
			return err
		}
		k.Periods = periodsOf(k, nil, today)
		k.KnowledgeLinks = &[]knowledgelinks.Link{}
		after := st.audit()
		after["objective_id"] = objectiveID.String()
		after["weight"] = g.Weight
		if err := audit.Record(ctx, tx, audit.Event{Action: "kpi.create", EntityType: audit.EntityKPI, EntityID: id, After: after}); err != nil {
			return err
		}
		if wb == nil {
			return nil
		}
		delete(wb, id.String())
		return recordWeights(ctx, tx, objectiveID, wb, wa, lock.Version, r.Version)
	})
	return k, err
}

type KPIPatch struct {
	Name             *string
	SetUnit          bool
	Unit             *string
	SetBaseline      bool
	Baseline         *float64
	SetTarget        bool
	Target           *float64
	Direction        *progress.Direction
	SetPic           bool
	PicID            *uuid.UUID
	SetPics          bool
	PicIDs           []uuid.UUID
	Source           *progress.Source
	SetActual        bool
	Actual           *float64
	SetDefinition    bool
	Definition       *string
	Frequency        *kpiperiod.Frequency
	Aggregation      *kpiperiod.Aggregation
	TrackingOnly     *bool
	EvidenceRequired *bool
}

func (in KPIPatch) ActualOnly() bool {
	return in.SetActual && in.Name == nil && !in.SetUnit && !in.SetBaseline && !in.SetTarget &&
		in.Direction == nil && !in.SetPic && !in.SetPics && in.Source == nil && !in.SetDefinition && in.Frequency == nil &&
		in.Aggregation == nil && in.TrackingOnly == nil && in.EvidenceRequired == nil
}

func (in KPIPatch) apply(cur kpiState) kpiState {
	n := cur
	if in.Name != nil {
		n.Name = *in.Name
	}
	if in.SetUnit {
		n.Unit = in.Unit
	}
	if in.SetBaseline {
		n.Baseline = in.Baseline
	}
	if in.SetTarget {
		n.Target = in.Target
	}
	if in.Direction != nil {
		n.Direction = string(*in.Direction)
	}
	switch {
	case in.SetPics:
		n.PicIDs = in.PicIDs
		n.PicID = primaryPic(in.PicIDs)
	case in.SetPic:
		n.PicID = in.PicID
		n.PicIDs = kpiPicList(in.PicID, nil)
		if in.PicID != nil {
			for i, id := range cur.PicIDs {
				if i > 0 && id != *in.PicID {
					n.PicIDs = append(n.PicIDs, id)
				}
			}
		}
	}
	if in.Source != nil {
		n.Source = string(*in.Source)
	}
	if in.SetActual {
		n.Actual = in.Actual
	}
	if in.SetDefinition {
		n.Definition = in.Definition
	}
	if in.Frequency != nil {
		n.Frequency = string(*in.Frequency)
	}
	if in.Aggregation != nil {
		n.Aggregation = string(*in.Aggregation)
	}
	if in.TrackingOnly != nil {
		n.TrackingOnly = *in.TrackingOnly
	}
	if in.EvidenceRequired != nil {
		n.EvidenceRequired = *in.EvidenceRequired
	}
	if progress.Source(n.Source) != progress.SourceManual {
		n.Actual = nil
	}
	return n
}

func (s *Service) UpdateKPI(ctx context.Context, id uuid.UUID, version int32, in KPIPatch) (KPI, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return KPI{}, err
	}
	today := s.today()
	var k KPI
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		cur, err := qq.GetKpi(ctx, q.GetKpiParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		action := authz.ActionKpiWrite
		if in.ActualOnly() {
			action = authz.ActionKpiUpdateActual
		}
		if err := authz.Require(ctx, action, s.kpiRes(p, cur, today)); err != nil {
			return err
		}
		before := stateOf(cur)
		next := in.apply(before)
		wasMon := progress.Monitoring(before.TrackingOnly, before.Target)
		isMon := progress.Monitoring(next.TrackingOnly, next.Target)
		reweigh := wasMon != isMon
		var year int16
		var objVersion int32
		if reweigh {
			lock, err := qq.LockObjective(ctx, q.LockObjectiveParams{TenantID: p.TenantID, ID: cur.ObjectiveID})
			if err != nil {
				return notFoundIfNoRows(err)
			}
			year, objVersion = lock.Year, lock.Version
		} else if year, err = qq.ShareObjectiveYear(ctx, q.ShareObjectiveYearParams{TenantID: p.TenantID, ID: cur.ObjectiveID}); err != nil {
			return notFoundIfNoRows(err)
		}
		if year != cur.ObjectiveYear {
			res := s.kpiRes(p, cur, today)
			res.PastYear = progress.IsPastYear(int(year), today)
			if err := authz.Require(ctx, action, res); err != nil {
				return err
			}
		}
		if err := checkVersion(version, cur.Version); err != nil {
			return err
		}
		rules := next.rules()
		rules.Actual = nil
		if in.SetActual {
			rules.Actual = in.Actual
		}
		if err := checkRules(rules, true); err != nil {
			return err
		}
		if unchangedPatchIsNoOpWithoutWriteOrAudit := next.equal(before); unchangedPatchIsNoOpWithoutWriteOrAudit {
			k, err = loadSingleKPI(ctx, qq, p.TenantID, cur, today)
			return err
		}
		if next.Frequency != before.Frequency {
			has, err := qq.KpiHasCheckins(ctx, q.KpiHasCheckinsParams{TenantID: p.TenantID, KpiID: id})
			if err != nil {
				return err
			}
			if has {
				return apperr.New(apperr.ErrConflict, CodeKpiHasCheckins, "Delete the KPI's period actuals before changing its frequency.")
			}
		}
		if in.SetPic || in.SetPics {
			added := make([]uuid.UUID, 0, len(next.PicIDs))
			for _, id := range next.PicIDs {
				if !slices.Contains(before.PicIDs, id) {
					added = append(added, id)
				}
			}
			if err := checkPICs(ctx, qq, p.TenantID, cur.DivisionID, added, in.SetPics); err != nil {
				return err
			}
		}
		n, err := qq.UpdateKpi(ctx, q.UpdateKpiParams{
			Name: next.Name, Unit: ptrText(next.Unit), Baseline: floatPtr(next.Baseline), Target: floatPtr(next.Target),
			ActualSource: next.Source, Actual: floatPtr(next.Actual), Direction: next.Direction, PicID: next.PicID,
			Frequency: next.Frequency, Aggregation: next.Aggregation, Definition: ptrText(next.Definition),
			TrackingOnly: next.TrackingOnly, TenantID: p.TenantID, ID: id, Version: version,
		})
		if err != nil {
			return err
		}
		if n == 0 {
			return ErrVersionMismatch
		}
		if next.EvidenceRequired != before.EvidenceRequired {
			if err := qq.SetKpiEvidenceRequired(ctx, q.SetKpiEvidenceRequiredParams{TenantID: p.TenantID, ID: id,
				EvidenceRequired: next.EvidenceRequired}); err != nil {
				return err
			}
		}
		if !slices.Equal(next.PicIDs, before.PicIDs) {
			if err := writeKpiPics(ctx, qq, p.TenantID, id, next.PicIDs); err != nil {
				return err
			}
		}
		if reweigh {
			wb, wa, err := resplit(ctx, qq, p.TenantID, cur.ObjectiveID)
			if err != nil {
				return err
			}
			if wb == nil {
				wb, wa = map[string]int32{}, map[string]int32{}
			}
			if !wasMon {
				wb[id.String()] = cur.Weight
			}
			r, err := qq.BumpObjectiveVersion(ctx, q.BumpObjectiveVersionParams{TenantID: p.TenantID, ID: cur.ObjectiveID})
			if err != nil {
				return err
			}
			if err := recordWeights(ctx, tx, cur.ObjectiveID, wb, wa, objVersion, r.Version); err != nil {
				return err
			}
		}
		g, err := qq.GetKpi(ctx, q.GetKpiParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return err
		}
		if k, err = loadSingleKPI(ctx, qq, p.TenantID, g, today); err != nil {
			return err
		}
		b := before.audit()
		b["version"] = cur.Version
		a := next.audit()
		a["version"] = g.Version
		return audit.Record(ctx, tx, audit.Event{Action: "kpi.update", EntityType: audit.EntityKPI, EntityID: id, Before: b, After: a})
	})
	return k, err
}

func (s *Service) DeleteKPI(ctx context.Context, id uuid.UUID, version *int32) error {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return err
	}
	today := s.today()
	return s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		cur, err := qq.GetKpi(ctx, q.GetKpiParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if err := authz.Require(ctx, authz.ActionKpiWrite, s.kpiRes(p, cur, today)); err != nil {
			return err
		}
		lock, err := qq.LockObjective(ctx, q.LockObjectiveParams{TenantID: p.TenantID, ID: cur.ObjectiveID})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if err := authz.Require(ctx, authz.ActionKpiWrite, objectiveRes(objRow(lock), today)); err != nil {
			return err
		}
		kl, err := qq.LockKpi(ctx, q.LockKpiParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if version != nil {
			if err := checkVersion(*version, kl.Version); err != nil {
				return err
			}
		}
		if cur, err = qq.GetKpi(ctx, q.GetKpiParams{TenantID: p.TenantID, ID: id}); err != nil {
			return notFoundIfNoRows(err)
		}
		has, err := qq.KpiHasTasks(ctx, q.KpiHasTasksParams{TenantID: p.TenantID, KpiID: &id})
		if err != nil {
			return err
		}
		if has {
			return apperr.New(apperr.ErrConflict, CodeKpiHasTasks, "Move or delete the KPI's tasks first.")
		}
		if _, err := qq.SoftDeleteKpi(ctx, q.SoftDeleteKpiParams{TenantID: p.TenantID, ID: id}); err != nil {
			return err
		}
		scored := !progress.Monitoring(cur.TrackingOnly, numPtr(cur.Target))
		var wb, wa map[string]int32
		if scored {
			if wb, wa, err = resplit(ctx, qq, p.TenantID, cur.ObjectiveID); err != nil {
				return err
			}
		}
		r, err := qq.BumpObjectiveVersion(ctx, q.BumpObjectiveVersionParams{TenantID: p.TenantID, ID: cur.ObjectiveID})
		if err != nil {
			return err
		}
		before := stateOf(cur).audit()
		before["objective_id"] = cur.ObjectiveID.String()
		before["weight"] = cur.Weight
		before["version"] = kl.Version
		if err := audit.Record(ctx, tx, audit.Event{Action: "kpi.delete", EntityType: audit.EntityKPI, EntityID: id, Before: before}); err != nil {
			return err
		}
		if !scored {
			return nil
		}
		if wb == nil {
			wb, wa = map[string]int32{}, map[string]int32{}
		}
		wb[id.String()] = cur.Weight
		return recordWeights(ctx, tx, cur.ObjectiveID, wb, wa, lock.Version, r.Version)
	})
}
