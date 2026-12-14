package objectives

import (
	"context"
	"maps"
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
	"github.com/palemo/palemo/v2/api/internal/platform/pagination"
	"github.com/palemo/palemo/v2/api/internal/progress"
)

// EqualSplit returns n integer weights totalling 100, the remainder going to
// the first KPIs by position (contract KpiCreate; n <= 50 so each >= 2).
func EqualSplit(n int) []int32 {
	if n <= 0 {
		return nil
	}
	out := make([]int32, n)
	base, rem := 100/n, 100%n
	for i := range out {
		out[i] = int32(base) //nolint:gosec // <= 100
		if i < rem {
			out[i]++
		}
	}
	return out
}

func kpiFromGet(r q.GetKpiRow, today time.Time) KPI {
	return kpiFrom(kpiRow{
		ID: r.ID, ObjectiveID: r.ObjectiveID, DivisionID: r.DivisionID, Name: r.Name, Unit: r.Unit,
		Baseline: r.Baseline, Target: r.Target, ActualSource: r.ActualSource, Actual: r.Actual,
		Direction: r.Direction, Weight: r.Weight, PicID: r.PicID, PicName: r.PicName, Position: r.Position,
		Version: r.Version, CreatedAt: r.CreatedAt, UpdatedAt: r.UpdatedAt, TasksDone: r.TasksDone, TasksTotal: r.TasksTotal,
		Frequency: r.Frequency, Aggregation: r.Aggregation, Definition: r.Definition, TrackingOnly: r.TrackingOnly,
		CheckinStarts: r.CheckinStarts, CheckinValues: r.CheckinValues, LastCheckinAt: r.LastCheckinAt,
	}, int(r.ObjectiveYear), today)
}

func (s *Service) kpiRes(p authz.Principal, r q.GetKpiRow, today time.Time) authz.Resource {
	return authz.Resource{
		DivisionID: r.DivisionID,
		IsPIC:      r.PicID != nil && *r.PicID == p.UserID,
		PastYear:   progress.IsPastYear(int(r.ObjectiveYear), today),
	}
}

// resplit sets equal weights on the SCORED KPIs of a locked objective
// (monitoring KPIs, R3, take no part in weights and keep their stored value)
// and returns the before/after weight maps of the scored KPIs for the audit
// (nil when there is none).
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

// ResplitWeightsTx sets equal weights on the scored (non-monitoring) KPIs of
// an objective inside tx (the caller holds the objective row lock, as
// CreateKPI does), bumps the objective version and audits
// objective.set_kpi_weights when they changed. For the importer after it
// created/changed KPIs of an objective. Does not authorize.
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

// ---- weights ------------------------------------------------------------

// WeightInput is one validated KpiWeightInput.
type WeightInput struct {
	KpiID  uuid.UUID
	Weight int32
}

// SetWeights replaces all KPI weights of an objective atomically (PLAN Q8):
// the objective row is locked FOR UPDATE, the list must name every scored
// (not monitoring, R3) KPI once and no monitoring KPI (422
// kpi_weights_incomplete) and total exactly 100 (422
// kpi_weights_not_100). If-Match is the objective ETag; bumps its version.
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
		// Only scored KPIs carry weights (R3): monitoring KPIs must not be listed.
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

// ---- KPI reads ----------------------------------------------------------

// ListKPIs lists the KPIs of a readable objective by position, id.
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
		out = pagination.MapPage(page, func(r kpiRow) KPI { return kpiFrom(r, int(obj.Year), today) })
		return nil
	})
	return out, err
}

// GetKPI returns a readable KPI (its PIC can always read it) with its
// periods (check-ins, expected values, actual to date) and knowledge links.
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

// loadSingleKPI builds a single-KPI response: the KPI, its periods (one
// check-in query) and its readable knowledge links (one query).
func loadSingleKPI(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, r q.GetKpiRow, today time.Time) (KPI, error) {
	k := kpiFromGet(r, today)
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

// periodsOf is every period of the KPI's year with its check-in (only for
// check-in KPIs), expected value (R1, kpiperiod.Expected; nil without
// target) and actual to date (check-in KPIs only).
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

// ---- KPI writes ---------------------------------------------------------

// KPIInput is a validated create body (numbers already rounded by Round4).
type KPIInput struct {
	Name         string
	Unit         *string  // nil = no unit
	Baseline     *float64 // nil = none (counts as 0)
	Target       *float64 // nil = none (monitoring KPI)
	Direction    progress.Direction
	PicID        *uuid.UUID
	Source       progress.Source
	Actual       *float64
	Definition   *string
	Frequency    *kpiperiod.Frequency   // nil = kpiperiod.DefaultFrequency
	Aggregation  *kpiperiod.Aggregation // nil = kpiperiod.DefaultAggregation(unit) (R10)
	TrackingOnly bool
}

// checkRules applies the KPI business rules shared by create and update
// (ValidateKPIRules) with the historical problem shapes: 422
// kpi_actual_read_only and kpi_target_equals_baseline as problem codes, the
// other violations as field errors.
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

func checkPIC(ctx context.Context, qq *q.Queries, tenantID, divisionID uuid.UUID, pic *uuid.UUID) error {
	if pic == nil {
		return nil
	}
	ok, err := qq.IsActiveDivisionMember(ctx, q.IsActiveDivisionMemberParams{TenantID: tenantID, UserID: *pic, DivisionID: divisionID})
	if err != nil {
		return err
	}
	if !ok {
		e := apperr.New(apperr.ErrValidation, CodePicNotInDivision, "The PIC must be an active member of the objective's division.")
		e.Fields = []apperr.FieldError{{Field: "pic_id", Code: "not_allowed", Message: "Not an active member of the division."}}
		return e
	}
	return nil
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

// kpiState is the stored business state of a KPI (audit before/after).
type kpiState struct {
	Name         string
	Unit         *string
	Baseline     *float64
	Target       *float64
	Source       string
	Actual       *float64
	Direction    string
	PicID        *uuid.UUID
	Frequency    string
	Aggregation  string
	Definition   *string
	TrackingOnly bool
}

func (k kpiState) audit() audit.Fields {
	f := audit.Fields{"name": k.Name, "unit": strOrNil(k.Unit), "baseline": numOrNil(k.Baseline), "target": numOrNil(k.Target),
		"actual_source": k.Source, "direction": k.Direction, "actual": numOrNil(k.Actual), "pic_id": nil,
		"frequency": k.Frequency, "aggregation": k.Aggregation, "definition": strOrNil(k.Definition),
		"tracking_only": k.TrackingOnly}
	if k.PicID != nil {
		f["pic_id"] = k.PicID.String()
	}
	return f
}

// equal reports whether two states hold the same values (pointer members
// compared by value).
func (k kpiState) equal(o kpiState) bool {
	return k.Name == o.Name && eqPtr(k.Unit, o.Unit) && eqPtr(k.Baseline, o.Baseline) && eqPtr(k.Target, o.Target) &&
		k.Source == o.Source && eqPtr(k.Actual, o.Actual) && k.Direction == o.Direction && eqPtr(k.PicID, o.PicID) &&
		k.Frequency == o.Frequency && k.Aggregation == o.Aggregation && eqPtr(k.Definition, o.Definition) &&
		k.TrackingOnly == o.TrackingOnly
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
		Source: r.ActualSource, Actual: numPtr(r.Actual), Direction: r.Direction, PicID: r.PicID,
		Frequency: r.Frequency, Aggregation: r.Aggregation, Definition: textPtr(r.Definition), TrackingOnly: r.TrackingOnly}
}

// CreateKPI adds a KPI to an objective (supervisor of the division, manager,
// admin). The objective is locked FOR UPDATE; at most 50 KPIs (422
// kpi_limit_reached); a scored KPI resets the weights of all scored KPIs to
// an equal split (a monitoring KPI leaves them); the objective version is
// bumped. Audited.
func (s *Service) CreateKPI(ctx context.Context, objectiveID uuid.UUID, in KPIInput) (KPI, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return KPI{}, err
	}
	today := s.today()
	st := kpiState{Name: in.Name, Unit: in.Unit, Baseline: in.Baseline, Target: in.Target, Source: string(in.Source),
		Actual: in.Actual, Direction: string(in.Direction), PicID: in.PicID, Frequency: string(kpiperiod.DefaultFrequency),
		Definition: in.Definition, TrackingOnly: in.TrackingOnly}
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
		// Re-check on the locked row: the year may have changed meanwhile.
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
		if err := checkPIC(ctx, qq, p.TenantID, lock.DivisionID, in.PicID); err != nil {
			return err
		}
		pos, err := qq.NextKpiPosition(ctx, q.NextKpiPositionParams{TenantID: p.TenantID, ObjectiveID: objectiveID})
		if err != nil {
			return err
		}
		id, err := qq.CreateKpi(ctx, q.CreateKpiParams{
			TenantID: p.TenantID, DivisionID: lock.DivisionID, ObjectiveID: objectiveID, Name: in.Name,
			Unit: ptrText(in.Unit), Baseline: floatPtr(in.Baseline), Target: floatPtr(in.Target), ActualSource: st.Source,
			Actual: floatPtr(st.Actual), Direction: st.Direction, PicID: in.PicID, CreatedBy: p.UserID, Position: pos,
			Frequency: st.Frequency, Aggregation: st.Aggregation, Definition: ptrText(in.Definition), TrackingOnly: in.TrackingOnly,
		})
		if err != nil {
			return err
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
		k = kpiFromGet(g, today)
		k.Periods = periodsOf(k, nil, today)
		k.KnowledgeLinks = &[]knowledgelinks.Link{} // a new KPI has no links
		after := st.audit()
		after["objective_id"] = objectiveID.String()
		after["weight"] = g.Weight
		if err := audit.Record(ctx, tx, audit.Event{Action: "kpi.create", EntityType: audit.EntityKPI, EntityID: id, After: after}); err != nil {
			return err
		}
		if wb == nil {
			return nil // monitoring KPI: weights unchanged
		}
		delete(wb, id.String()) // new KPI: no previous weight
		return recordWeights(ctx, tx, objectiveID, wb, wa, lock.Version, r.Version)
	})
	return k, err
}

// KPIPatch is a validated PATCH body: nil pointer = unchanged; the Set*
// flags report presence of the nullable members (a nil value then clears).
type KPIPatch struct {
	Name          *string
	SetUnit       bool
	Unit          *string
	SetBaseline   bool
	Baseline      *float64
	SetTarget     bool
	Target        *float64
	Direction     *progress.Direction
	SetPic        bool
	PicID         *uuid.UUID
	Source        *progress.Source
	SetActual     bool
	Actual        *float64
	SetDefinition bool
	Definition    *string
	Frequency     *kpiperiod.Frequency
	Aggregation   *kpiperiod.Aggregation
	TrackingOnly  *bool
}

// ActualOnly reports whether the patch changes only the actual value (the
// KPI PIC path, Q10).
func (in KPIPatch) ActualOnly() bool {
	return in.SetActual && in.Name == nil && !in.SetUnit && !in.SetBaseline && !in.SetTarget &&
		in.Direction == nil && !in.SetPic && in.Source == nil && !in.SetDefinition && in.Frequency == nil &&
		in.Aggregation == nil && in.TrackingOnly == nil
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
	if in.SetPic {
		n.PicID = in.PicID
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
	if progress.Source(n.Source) != progress.SourceManual {
		n.Actual = nil // automatic sources never store a value (DB CHECK)
	}
	return n
}

// UpdateKPI changes a KPI with If-Match. Any field but actual: supervisor of
// the division, manager, admin (ActionKpiWrite). Actual only: also the PIC
// (ActionKpiUpdateActual); automatic sources → 422 kpi_actual_read_only.
// Changing the frequency of a KPI with check-ins → 409 kpi_has_checkins. A
// change between scored and monitoring (R3) re-splits the scored KPIs'
// weights under the objective lock (audited, objective version bumped). A
// patch that changes nothing is a no-op (F7): no write, no audit, the
// version (ETag) stays.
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
		// Hold the objective's year until commit and re-check the past-year
		// rule on it (a concurrent year change cannot slip a write in). A
		// scored ⇄ monitoring change re-splits weights: lock the objective
		// row as create/delete do (lock order: objective, then KPI).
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
		rules.Actual = nil // only a sent actual is checked (read-only / bounds)
		if in.SetActual {
			rules.Actual = in.Actual
		}
		if err := checkRules(rules, true); err != nil {
			return err
		}
		if next.equal(before) {
			// F7: nothing changes → no write, no audit, version (ETag)
			// unchanged. Authorization, If-Match and the value rules
			// above still apply.
			k, err = loadSingleKPI(ctx, qq, p.TenantID, cur, today)
			return err
		}
		if next.Frequency != before.Frequency {
			has, err := qq.KpiHasCheckins(ctx, q.KpiHasCheckinsParams{TenantID: p.TenantID, KpiID: id})
			if err != nil {
				return err
			}
			if has {
				return apperr.New(apperr.ErrConflict, CodeKpiHasCheckins, "Delete the KPI's check-ins before changing its frequency.")
			}
		}
		if in.SetPic && next.PicID != nil && (cur.PicID == nil || *cur.PicID != *next.PicID) {
			if err := checkPIC(ctx, qq, p.TenantID, cur.DivisionID, next.PicID); err != nil {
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
		if reweigh {
			wb, wa, err := resplit(ctx, qq, p.TenantID, cur.ObjectiveID)
			if err != nil {
				return err
			}
			if wb == nil {
				wb, wa = map[string]int32{}, map[string]int32{}
			}
			if !wasMon {
				wb[id.String()] = cur.Weight // the KPI leaves the scored set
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

// DeleteKPI soft-deletes a KPI without tasks (409 kpi_has_tasks). Deleting a
// scored KPI resets the remaining scored KPIs to an equal split under the
// objective lock (as CreateKPI); deleting a monitoring KPI (R3) leaves the
// weights. The objective version is bumped either way (its KPI list
// changed). version nil = no If-Match. Audited.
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
		// Lock order: objective, then KPI (same as create and weights).
		lock, err := qq.LockObjective(ctx, q.LockObjectiveParams{TenantID: p.TenantID, ID: cur.ObjectiveID})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		// Re-check on the locked row: the year may have changed meanwhile.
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
		// Re-read under the locks: a concurrent scored ⇄ monitoring change or
		// weight edit committed after the first read must decide the
		// re-split and the audit (If-Match is optional here).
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
		// JR-1: only a scored KPI takes part in the weights; deleting a
		// monitoring KPI (R3) leaves the scored KPIs' weights as they are.
		// Deleting a scored KPI re-splits, the same rule as createKpi.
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
			return nil // monitoring KPI: weights unchanged
		}
		if wb == nil {
			wb, wa = map[string]int32{}, map[string]int32{}
		}
		wb[id.String()] = cur.Weight // the deleted KPI's weight leaves the set
		return recordWeights(ctx, tx, cur.ObjectiveID, wb, wa, lock.Version, r.Version)
	})
}
