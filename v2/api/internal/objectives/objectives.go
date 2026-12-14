package objectives

import (
	"context"
	"errors"
	"math"
	"slices"
	"strconv"
	"strings"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/knowledgelinks"
	"github.com/palemo/palemo/v2/api/internal/kpiperiod"
	"github.com/palemo/palemo/v2/api/internal/org"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/platform/pagination"
	"github.com/palemo/palemo/v2/api/internal/progress"
)

// Problem codes (documented in openapi.yaml on the operations/schemas that
// raise them).
const (
	CodeObjectiveHasKpis        = "objective_has_kpis"
	CodeKpiHasTasks             = "kpi_has_tasks"
	CodeKpiLimitReached         = "kpi_limit_reached"
	CodeKpiWeightsNot100        = "kpi_weights_not_100"
	CodeKpiWeightsIncomplete    = "kpi_weights_incomplete"
	CodeKpiActualReadOnly       = "kpi_actual_read_only"
	CodeKpiTargetEqualsBaseline = "kpi_target_equals_baseline"
	// CodeKpiSumBaselineNotZero: a scored check-in KPI with aggregation sum
	// has a non-zero baseline (its actual is the year-to-date total, which
	// starts at 0, so achievement and the expected line use baseline 0).
	CodeKpiSumBaselineNotZero = "kpi_sum_baseline_not_zero"
	CodePicNotInDivision      = "pic_not_in_division"
	// CodeDivisionHasNoMissions is the 422 field code on mission_id when the
	// division has no active mission yet (the web offers "add a mission").
	CodeDivisionHasNoMissions = "division_has_no_missions"
)

// Bounds (contract + migration 000005).
const (
	MaxKPIsPerObjective = 50
	MaxPeople           = 200
)

// TxRunner runs fn in the caller's tenant transaction (handlers.Deps.InTx:
// reuses the idempotency transaction when there is one).
type TxRunner func(ctx context.Context, fn func(tx pgx.Tx) error) error

// Service implements objectives, KPIs, weights and objective people.
type Service struct {
	InTx TxRunner
	// Today is the organization calendar date (handlers.Deps.Today).
	Today func() time.Time
}

// Person is a compact user reference (UserSummary).
type Person struct {
	ID   uuid.UUID
	Name string
	Role string
}

// Assignment is one objective person (PersonAssignment).
type Assignment struct {
	User Person
	Role string // member | reviewer
}

// KPI with computed actual, achievement and risk.
type KPI struct {
	ID          uuid.UUID
	ObjectiveID uuid.UUID
	DivisionID  uuid.UUID
	Name        string
	Unit        string // "" when not set
	// Baseline / Target: nil = none (package 5). A nil baseline counts as 0
	// in the achievement; a nil target makes the KPI a monitoring KPI.
	Baseline  *float64
	Target    *float64
	Direction progress.Direction
	Weight    int32
	PicID     *uuid.UUID
	PicName   string
	// PastYear: the objective's year is before the tenant's current year
	// (read-only except admin); authz.Resource.PastYear for the flags.
	PastYear    bool
	Source      progress.Source
	Actual      *float64
	Achievement *float64
	Risk        progress.Risk
	TasksDone   int32
	TasksTotal  int32
	Position    int32
	Version     int32
	CreatedAt   time.Time
	UpdatedAt   time.Time
	// KnowledgeLinks: single-KPI responses only (getKpi, updateKpi,
	// createKpi); nil in lists and in ObjectiveDetail.kpis.
	KnowledgeLinks *[]knowledgelinks.Link

	// Package 5 (check-ins, monitoring KPIs).
	Year         int // objective year
	Frequency    kpiperiod.Frequency
	Aggregation  kpiperiod.Aggregation
	Definition   *string
	TrackingOnly bool
	// Monitoring: TrackingOnly or no target (R3, progress.Monitoring).
	Monitoring bool
	// LastCheckinAt: latest check-in change (nil without check-ins or for
	// a KPI whose source is not check-ins).
	LastCheckinAt *time.Time
	// Checkin: the check-in state; only Current is set for KPIs whose
	// source is not check-ins (kpiperiod.CheckinStatus).
	Checkin kpiperiod.Status
	// Values are the check-in values of the year (source check-ins only).
	Values []kpiperiod.Value
	// Trend: latest check-in vs the one before it (TrendOf); nil without
	// check-ins or for a KPI whose source is not check-ins.
	Trend *Trend
	// LastCheckinPeriod: the period of the latest check-in (Trend.Last);
	// nil when Trend is nil.
	LastCheckinPeriod *kpiperiod.Period
	// Periods: single-KPI responses and GET /kpis?include_periods=true
	// (nil elsewhere).
	Periods []PeriodValue
}

// PeriodValue is one period of a KPI's year (contract KpiPeriodValue).
type PeriodValue struct {
	Period       kpiperiod.Period
	Completed    bool
	Checkin      *Checkin
	Expected     *float64
	ActualToDate *float64
}

// Objective with its KPIs (all, by position) and, for the detail, people.
type Objective struct {
	ID          uuid.UUID
	DivisionID  uuid.UUID
	Year        int32
	Name        string
	Description *string
	Mission     org.Mission // always set (may be archived)
	Achievement *float64
	// Coverage of the achievement (R2): scored / measured KPIs, measured weight.
	Coverage  progress.Coverage
	Risk      progress.Risk
	KPIs      []KPI
	People    []Assignment // nil in list items
	Version   int32
	CreatedBy uuid.UUID
	// CreatedByName is the creator's display name, resolved for a whole page
	// in one statement (creatorNames); nil when the user no longer resolves.
	CreatedByName *string
	// DivisionName is the division's name (detail responses only: loadDetail
	// and CreateObjective fill it; lists leave it "").
	DivisionName string
	// ActivityVersion is the objective version plus the versions of all its
	// KPIs, deleted ones included (detail responses only): it changes with
	// every event of the objective's activity view, also when only a KPI
	// changed and Version stays the same.
	ActivityVersion int64
	// KnowledgeLinks are the direct knowledge links the caller may read
	// (detail responses only; nil elsewhere).
	KnowledgeLinks []knowledgelinks.Link
	CreatedAt      time.Time
	UpdatedAt      time.Time
}

// ErrVersionMismatch is 412 version_mismatch (stale If-Match).
var ErrVersionMismatch = apperr.New(apperr.ErrPrecondition, httpx.CodeVersionMismatch,
	"The resource was changed by someone else. Reload and retry.")

func checkVersion(want, current int32) error {
	if want != current {
		return ErrVersionMismatch
	}
	return nil
}

func notFoundIfNoRows(err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return apperr.ErrNotFound
	}
	return err
}

func fieldErr(field, code, msg string) error {
	v := &apperr.ValidationError{}
	v.Add(field, code, msg)
	return v
}

func (s *Service) today() time.Time { return s.Today() }

func textPtr(t pgtype.Text) *string {
	if !t.Valid {
		return nil
	}
	v := t.String
	return &v
}

func ptrText(s *string) pgtype.Text {
	if s == nil {
		return pgtype.Text{}
	}
	return pgtype.Text{String: *s, Valid: true}
}

func strOrNil(s *string) any {
	if s == nil {
		return nil
	}
	return *s
}

// Round4 rounds to the 4 decimals of numeric(18,4), so equality checks
// (target ≠ baseline) see what the database stores.
func Round4(v float64) float64 { return math.Round(v*1e4) / 1e4 }

// ---- rows → domain ------------------------------------------------------

// objRow is the common shape of every objective query row.
type objRow = q.GetObjectiveRow

// kpiRow is the common shape of the KPI list rows.
type kpiRow = q.ListKpisForObjectivesRow

func numPtr(n pgtype.Numeric) *float64 {
	if !n.Valid {
		return nil
	}
	f, err := n.Float64Value()
	if err != nil || !f.Valid {
		return nil
	}
	v := f.Float64
	return &v
}

func kpiFrom(r kpiRow, year int, today time.Time) KPI {
	src := progress.Source(r.ActualSource)
	freq, agg := kpiperiod.Frequency(r.Frequency), kpiperiod.Aggregation(r.Aggregation)
	baseline, target := numPtr(r.Baseline), numPtr(r.Target)
	var vals []kpiperiod.Value
	var ckActual *float64
	k := KPI{
		ID: r.ID, ObjectiveID: r.ObjectiveID, DivisionID: r.DivisionID, Name: r.Name,
		Baseline: baseline, Target: target, Direction: progress.Direction(r.Direction),
		Weight: r.Weight, PicID: r.PicID, Source: src, TasksDone: r.TasksDone, TasksTotal: r.TasksTotal,
		Position: r.Position, Version: r.Version, CreatedAt: r.CreatedAt.Time.UTC(), UpdatedAt: r.UpdatedAt.Time.UTC(),
		PastYear: progress.IsPastYear(year, today), Year: year, Frequency: freq, Aggregation: agg,
		Definition: textPtr(r.Definition), TrackingOnly: r.TrackingOnly, Monitoring: progress.Monitoring(r.TrackingOnly, target),
	}
	if src == SourceCheckins {
		vals = checkinValues(r.CheckinStarts, r.CheckinValues)
		ckActual = kpiperiod.Aggregate(agg, vals)
		starts := make([]time.Time, 0, len(vals))
		for _, v := range vals {
			starts = append(starts, v.Start)
		}
		k.Checkin = kpiperiod.CheckinStatus(freq, year, today, starts)
		k.Values = vals
		if k.Trend = TrendOf(freq, k.Direction, vals); k.Trend != nil {
			lp := k.Trend.Last
			k.LastCheckinPeriod = &lp
		}
		if r.LastCheckinAt.Valid {
			t := r.LastCheckinAt.Time.UTC()
			k.LastCheckinAt = &t
		}
	} else if cur, ok := kpiperiod.Current(freq, year, today); ok {
		k.Checkin.Current = &cur
	}
	k.Actual = progress.ActualOf(src, numPtr(r.Actual), int(r.TasksDone), int(r.TasksTotal), ckActual)
	k.Achievement = progress.KPIAchievementOf(baseline, target, k.Actual)
	k.Risk = progress.KPIRiskOf(k.Achievement, year, today, k.Monitoring, src, agg, freq)
	if r.Unit.Valid {
		k.Unit = r.Unit.String
	}
	if r.PicName.Valid {
		k.PicName = r.PicName.String
	}
	return k
}

// checkinValues pairs the check-in period starts and values of a KPI row
// (same order, from one array_agg each).
func checkinValues(starts []pgtype.Date, vals []float64) []kpiperiod.Value {
	n := min(len(starts), len(vals))
	out := make([]kpiperiod.Value, 0, n)
	for i := range n {
		if starts[i].Valid {
			out = append(out, kpiperiod.Value{Start: starts[i].Time, Value: vals[i]})
		}
	}
	return out
}

func objectiveFrom(r objRow, kpis []KPI, today time.Time) Objective {
	if kpis == nil {
		kpis = []KPI{}
	}
	ws := make([]progress.Weighted, 0, len(kpis))
	for _, k := range kpis {
		ws = append(ws, progress.Weighted{Weight: int(k.Weight), Achievement: k.Achievement, Monitoring: k.Monitoring})
	}
	ach, cov := progress.ObjectiveAchievementCoverage(ws)
	return Objective{
		ID: r.ID, DivisionID: r.DivisionID, Year: int32(r.Year), Name: r.Name, Description: textPtr(r.Description),
		Achievement: ach, Coverage: cov, Risk: progress.ObjectiveRisk(ach, int(r.Year), today), KPIs: kpis,
		Version: r.Version, CreatedBy: r.CreatedBy, CreatedAt: r.CreatedAt.Time.UTC(), UpdatedAt: r.UpdatedAt.Time.UTC(),
	}
}

// kpisOf loads the KPIs (with task counts) of a page of objectives in ONE
// query; years maps objective id → year (for KPI risk).
func kpisOf(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, years map[uuid.UUID]int, today time.Time) (map[uuid.UUID][]KPI, error) {
	out := make(map[uuid.UUID][]KPI, len(years))
	if len(years) == 0 {
		return out, nil
	}
	ids := make([]uuid.UUID, 0, len(years))
	for id := range years {
		ids = append(ids, id)
	}
	rows, err := qq.ListKpisForObjectives(ctx, q.ListKpisForObjectivesParams{TenantID: tenantID, ObjectiveIds: ids})
	if err != nil {
		return nil, err
	}
	for _, r := range rows {
		out[r.ObjectiveID] = append(out[r.ObjectiveID], kpiFrom(r, years[r.ObjectiveID], today))
	}
	return out, nil
}

// peopleOf loads the people of the given objectives (one query).
func peopleOf(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, ids []uuid.UUID) (map[uuid.UUID][]Assignment, error) {
	out := make(map[uuid.UUID][]Assignment, len(ids))
	rows, err := qq.ListObjectivePeople(ctx, q.ListObjectivePeopleParams{TenantID: tenantID, ObjectiveIds: ids})
	if err != nil {
		return nil, err
	}
	for _, r := range rows {
		if len(out[r.ObjectiveID]) >= MaxPeople {
			continue
		}
		out[r.ObjectiveID] = append(out[r.ObjectiveID], Assignment{
			User: Person{ID: r.UserID, Name: r.DisplayName, Role: r.UserRole}, Role: r.PeopleRole,
		})
	}
	return out, nil
}

// missionsOf loads the missions (active or archived) of a page of
// objectives in ONE query, keyed by mission id.
func missionsOf(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, rows []objRow) (map[uuid.UUID]org.Mission, error) {
	ids := make([]uuid.UUID, 0, len(rows))
	for _, r := range rows {
		if !slices.Contains(ids, r.MissionID) {
			ids = append(ids, r.MissionID)
		}
	}
	out := make(map[uuid.UUID]org.Mission, len(ids))
	if len(ids) == 0 {
		return out, nil
	}
	ms, err := qq.ListMissionsByIDs(ctx, q.ListMissionsByIDsParams{TenantID: tenantID, Ids: ids})
	if err != nil {
		return nil, err
	}
	for _, m := range ms {
		out[m.ID] = org.MissionFrom(m.ID, m.DivisionID, m.Position, m.Text, m.ArchivedAt)
	}
	return out, nil
}

// creatorNames resolves the display names of the creators of rows (ONE
// statement for the whole page, no N+1). Missing users are absent.
func creatorNames(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, rows []objRow) (map[uuid.UUID]string, error) {
	ids := make([]uuid.UUID, 0, len(rows))
	for _, r := range rows {
		if !slices.Contains(ids, r.CreatedBy) {
			ids = append(ids, r.CreatedBy)
		}
	}
	out := make(map[uuid.UUID]string, len(ids))
	if len(ids) == 0 {
		return out, nil
	}
	us, err := qq.UserNamesByIDs(ctx, q.UserNamesByIDsParams{TenantID: tenantID, Ids: ids})
	if err != nil {
		return nil, err
	}
	for _, u := range us {
		out[u.ID] = u.DisplayName
	}
	return out, nil
}

func nameOf(m map[uuid.UUID]string, id uuid.UUID) *string {
	if n, ok := m[id]; ok {
		return &n
	}
	return nil
}

// loadDetail builds the ObjectiveDetail of r (KPIs, people, mission, creator name, division
// name: five small queries).
func loadDetail(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, r objRow, today time.Time) (Objective, error) {
	divName, err := qq.ObjectiveDivisionName(ctx, q.ObjectiveDivisionNameParams{TenantID: tenantID, ID: r.DivisionID})
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return Objective{}, err
	}
	kpis, err := kpisOf(ctx, qq, tenantID, map[uuid.UUID]int{r.ID: int(r.Year)}, today)
	if err != nil {
		return Objective{}, err
	}
	people, err := peopleOf(ctx, qq, tenantID, []uuid.UUID{r.ID})
	if err != nil {
		return Objective{}, err
	}
	ms, err := missionsOf(ctx, qq, tenantID, []objRow{r})
	if err != nil {
		return Objective{}, err
	}
	names, err := creatorNames(ctx, qq, tenantID, []objRow{r})
	if err != nil {
		return Objective{}, err
	}
	kv, err := qq.ObjectiveKpiVersionSum(ctx, q.ObjectiveKpiVersionSumParams{TenantID: tenantID, ObjectiveID: r.ID})
	if err != nil {
		return Objective{}, err
	}
	o := objectiveFrom(r, kpis[r.ID], today)
	o.ActivityVersion = int64(r.Version) + kv
	o.Mission = ms[r.MissionID]
	o.CreatedByName = nameOf(names, r.CreatedBy)
	o.DivisionName = divName
	o.People = people[r.ID]
	if o.People == nil {
		o.People = []Assignment{}
	}
	if o.KnowledgeLinks, err = linksOf(ctx, qq, knowledgelinks.TargetObjective, r.ID); err != nil {
		return Objective{}, err
	}
	return o, nil
}

// linksOf lists the direct knowledge links of a target readable by the
// caller (one bounded query; empty without a principal).
func linksOf(ctx context.Context, qq *q.Queries, typ knowledgelinks.TargetType, id uuid.UUID) ([]knowledgelinks.Link, error) {
	p, ok := authz.PrincipalFrom(ctx)
	if !ok {
		return []knowledgelinks.Link{}, nil
	}
	return knowledgelinks.ListForTarget(ctx, qq, p, knowledgelinks.Target{Type: typ, ID: id})
}

func objectiveRes(r objRow, today time.Time, extraYears ...int32) authz.Resource {
	past := progress.IsPastYear(int(r.Year), today)
	for _, y := range extraYears {
		past = past || progress.IsPastYear(int(y), today)
	}
	return authz.Resource{DivisionID: r.DivisionID, PastYear: past}
}

// ---- list ---------------------------------------------------------------

// ListParams are the validated listObjectives parameters.
type ListParams struct {
	DivisionID *uuid.UUID
	MissionID  *uuid.UUID
	Year       *int32
	Risk       *progress.Risk
	Cursor     *string
	Limit      int
}

// sentinelYear sorts before every stored year in (-year, name, id) order.
const sentinelYear = 2101

// ListObjectives lists readable objectives (PLAN §2c: staff/supervisor only
// their divisions) by year desc, name, id, with KPI summaries, achievement
// and risk (one KPI aggregate query per page).
func (s *Service) ListObjectives(ctx context.Context, lp ListParams) (pagination.Page[Objective], error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return pagination.Page[Objective]{}, err
	}
	if err := authz.Require(ctx, authz.ActionObjectiveList, authz.Resource{}); err != nil {
		return pagination.Page[Objective]{}, err
	}
	today := s.today()
	vis := authz.ReadableDivisions(p)
	filters := pagination.Filters{}
	if lp.DivisionID != nil {
		filters["division_id"] = lp.DivisionID.String()
		vis, _ = vis.Intersect(*lp.DivisionID)
	}
	if lp.Year != nil {
		filters["year"] = strconv.Itoa(int(*lp.Year))
	}
	if lp.MissionID != nil {
		filters["mission_id"] = lp.MissionID.String()
	}
	if lp.Risk != nil {
		filters["risk"] = string(*lp.Risk)
	}
	filters["visible"] = visibilityKey(vis)
	fh := pagination.FilterHash("objectives:year_desc,name,id", filters)
	// Archived divisions (000034) are hidden unless the list is scoped to one
	// division or mission (opened directly).
	hide := lp.DivisionID == nil && lp.MissionID == nil

	var year pgtype.Int2
	if lp.Year != nil {
		year = pgtype.Int2{Int16: int16(*lp.Year), Valid: true} //nolint:gosec // validated 2000..2100
	}
	var risk pgtype.Text
	if lp.Risk != nil {
		risk = pgtype.Text{String: string(*lp.Risk), Valid: true}
	}
	visible := func(div uuid.UUID) bool { return vis.All || slices.Contains(vis.IDs, div) }

	var out pagination.Page[Objective]
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if !vis.All && len(vis.IDs) == 0 {
			_, err := pagination.Decode(lp.Cursor, fh) // still reject a bad cursor
			out = pagination.Page[Objective]{Items: []Objective{}}
			return err
		}
		// Cursors are unsigned: a boundary re-read by id must pass the list's
		// visibility predicate, or a forged id would reveal a hidden row.
		resolve := func(id uuid.UUID) ([]string, error) {
			// Includes soft-deleted rows: a boundary deleted between page loads
			// still has a valid (year, name) position.
			r, err := qq.GetObjectiveBoundary(ctx, q.GetObjectiveBoundaryParams{TenantID: p.TenantID, ID: id})
			if err != nil {
				if errors.Is(err, pgx.ErrNoRows) {
					return nil, pagination.ErrInvalidCursor
				}
				return nil, err
			}
			if !visible(r.DivisionID) {
				return nil, pagination.ErrInvalidCursor
			}
			return []string{strconv.Itoa(int(r.Year)), r.Name}, nil
		}
		fetch := func(after []string, id uuid.UUID, limit int32, backward bool) ([]objRow, error) {
			by, bn := int16(sentinelYear), ""
			if after != nil {
				if len(after) != 2 {
					return nil, pagination.ErrInvalidCursor
				}
				y, err := strconv.ParseInt(after[0], 10, 16)
				if err != nil || y < 2000 || y > sentinelYear {
					return nil, pagination.ErrInvalidCursor
				}
				by, bn = int16(y), after[1]
			}
			if lp.Risk == nil {
				// No ?risk=: plain keyset; achievement/risk of the page come from kpisOf.
				if backward {
					rs, err := qq.ListObjectivesPageBefore(ctx, q.ListObjectivesPageBeforeParams{
						TenantID: p.TenantID, Restricted: !vis.All, HideArchived: hide, DivisionIds: idsOrEmpty(vis.IDs),
						Year: year, MissionID: lp.MissionID, BeforeYear: by, BeforeName: bn, BeforeID: id, RowLimit: limit,
					})
					return convRows(rs, func(r q.ListObjectivesPageBeforeRow) objRow { return objRow(r) }), err
				}
				rs, err := qq.ListObjectivesPage(ctx, q.ListObjectivesPageParams{
					TenantID: p.TenantID, Restricted: !vis.All, HideArchived: hide, DivisionIds: idsOrEmpty(vis.IDs),
					Year: year, MissionID: lp.MissionID, AfterYear: by, AfterName: bn, AfterID: id, RowLimit: limit,
				})
				return convRows(rs, func(r q.ListObjectivesPageRow) objRow { return objRow(r) }), err
			}
			if backward {
				rs, err := qq.ListObjectivesBefore(ctx, q.ListObjectivesBeforeParams{
					Today: pgDate(today), TenantID: p.TenantID, Restricted: !vis.All, HideArchived: hide, DivisionIds: idsOrEmpty(vis.IDs), AchievementCap: progress.AchievementCapPercent,
					Year: year, MissionID: lp.MissionID, BeforeYear: by, BeforeName: bn, BeforeID: id, Risk: risk, RowLimit: limit,
				})
				return convRows(rs, func(r q.ListObjectivesBeforeRow) objRow { return objRow(r) }), err
			}
			rs, err := qq.ListObjectives(ctx, q.ListObjectivesParams{
				Today: pgDate(today), TenantID: p.TenantID, Restricted: !vis.All, HideArchived: hide, DivisionIds: idsOrEmpty(vis.IDs), AchievementCap: progress.AchievementCapPercent,
				Year: year, MissionID: lp.MissionID, AfterYear: by, AfterName: bn, AfterID: id, Risk: risk, RowLimit: limit,
			})
			return convRows(rs, func(r q.ListObjectivesRow) objRow { return objRow(r) }), err
		}
		key := func(r objRow) ([]string, uuid.UUID) { return []string{strconv.Itoa(int(r.Year)), r.Name}, r.ID }
		page, err := pagination.Keyset(lp.Cursor, lp.Limit, fh, key, resolve, fetch)
		if err != nil {
			return err
		}
		years := make(map[uuid.UUID]int, len(page.Items))
		for _, r := range page.Items {
			years[r.ID] = int(r.Year)
		}
		kpis, err := kpisOf(ctx, qq, p.TenantID, years, today)
		if err != nil {
			return err
		}
		ms, err := missionsOf(ctx, qq, p.TenantID, page.Items)
		if err != nil {
			return err
		}
		names, err := creatorNames(ctx, qq, p.TenantID, page.Items)
		if err != nil {
			return err
		}
		out = pagination.MapPage(page, func(r objRow) Objective {
			o := objectiveFrom(r, kpis[r.ID], today)
			o.Mission = ms[r.MissionID]
			o.CreatedByName = nameOf(names, r.CreatedBy)
			return o
		})
		return nil
	})
	return out, err
}

func visibilityKey(f authz.DivisionFilter) string {
	if f.All {
		return "all"
	}
	ids := make([]string, 0, len(f.IDs))
	for _, id := range f.IDs {
		ids = append(ids, id.String())
	}
	slices.Sort(ids)
	return "ids:" + strings.Join(ids, ",")
}

func idsOrEmpty(ids []uuid.UUID) []uuid.UUID {
	if ids == nil {
		return []uuid.UUID{}
	}
	return ids
}

func pgDate(t time.Time) pgtype.Date { return pgtype.Date{Time: t, Valid: true} }

func convRows[A, B any](in []A, f func(A) B) []B {
	out := make([]B, 0, len(in))
	for _, a := range in {
		out = append(out, f(a))
	}
	return out
}

// ---- get / create / update / delete --------------------------------------

// GetObjective returns a readable objective with KPIs and people.
func (s *Service) GetObjective(ctx context.Context, id uuid.UUID) (Objective, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Objective{}, err
	}
	today := s.today()
	var o Objective
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		r, err := qq.GetObjective(ctx, q.GetObjectiveParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if err := authz.Require(ctx, authz.ActionObjectiveRead, authz.Resource{DivisionID: r.DivisionID}); err != nil {
			return err
		}
		o, err = loadDetail(ctx, qq, p.TenantID, r, today)
		return err
	})
	return o, err
}

// ObjectiveInput is a validated create body.
type ObjectiveInput struct {
	DivisionID  uuid.UUID
	MissionID   *uuid.UUID // nil = missing (422 required / division_has_no_missions)
	Year        int32
	Name        string
	Description *string
}

var errDivisionNotFound = fieldErr("division_id", "not_found", "Division not found.")

// checkMission validates the mission of an objective create/update: an
// active mission of divisionID (row share-locked until commit, so it cannot
// be archived meanwhile). Errors are 422 on mission_id: required (missing),
// not_found (unknown, other tenant or other division), not_allowed
// (archived), division_has_no_missions (no active mission at all).
func checkMission(ctx context.Context, qq *q.Queries, tenantID, divisionID uuid.UUID, id *uuid.UUID) (org.Mission, error) {
	archived := false // id is an archived mission of this division
	if id != nil {
		m, err := qq.ShareMission(ctx, q.ShareMissionParams{TenantID: tenantID, ID: *id})
		switch {
		case err == nil && m.DivisionID == divisionID && !m.ArchivedAt.Valid:
			return org.MissionFrom(m.ID, m.DivisionID, m.Position, m.Text, m.ArchivedAt), nil
		case err == nil:
			archived = m.DivisionID == divisionID
		case !errors.Is(err, pgx.ErrNoRows):
			return org.Mission{}, err
		}
	}
	n, err := qq.CountActiveMissions(ctx, q.CountActiveMissionsParams{TenantID: tenantID, DivisionID: divisionID})
	if err != nil {
		return org.Mission{}, err
	}
	switch {
	case n == 0:
		return org.Mission{}, fieldErr("mission_id", CodeDivisionHasNoMissions, "The division has no active mission; add one first.")
	case id == nil:
		return org.Mission{}, fieldErr("mission_id", "required", "Required.")
	case archived:
		return org.Mission{}, fieldErr("mission_id", "not_allowed", "The mission is archived; choose an active mission.")
	}
	return org.Mission{}, fieldErr("mission_id", "not_found", "Not a mission of the objective's division.")
}

// CreateObjective creates an objective (supervisor of the division,
// manager, admin; a past year only for admins; audited).
func (s *Service) CreateObjective(ctx context.Context, in ObjectiveInput) (Objective, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Objective{}, err
	}
	today := s.today()
	res := authz.Resource{DivisionID: in.DivisionID, PastYear: progress.IsPastYear(int(in.Year), today)}
	if err := authz.Require(ctx, authz.ActionObjectiveWrite, res); err != nil {
		if errors.Is(err, apperr.ErrNotFound) {
			return Objective{}, errDivisionNotFound // body reference, not the target: 422
		}
		return Objective{}, err
	}
	var o Objective
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		div, err := qq.GetDivision(ctx, q.GetDivisionParams{TenantID: p.TenantID, ID: in.DivisionID})
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return errDivisionNotFound
			}
			return err
		}
		m, err := checkMission(ctx, qq, p.TenantID, in.DivisionID, in.MissionID)
		if err != nil {
			return err
		}
		r, err := qq.CreateObjective(ctx, q.CreateObjectiveParams{
			TenantID: p.TenantID, DivisionID: in.DivisionID, Year: int16(in.Year), //nolint:gosec // validated 2000..2100
			Name: in.Name, Description: ptrText(in.Description), MissionID: m.ID, CreatedBy: p.UserID,
		})
		if err != nil {
			return err
		}
		o = objectiveFrom(objRow(r), nil, today)
		o.Mission = m
		o.DivisionName = div.Name
		o.People = []Assignment{}
		o.ActivityVersion = int64(r.Version) // a new objective has no KPIs
		names, err := creatorNames(ctx, qq, p.TenantID, []objRow{objRow(r)})
		if err != nil {
			return err
		}
		o.CreatedByName = nameOf(names, r.CreatedBy)
		return audit.Record(ctx, tx, audit.Event{
			Action: "objective.create", EntityType: audit.EntityObjective, EntityID: r.ID,
			After: audit.Fields{"division_id": r.DivisionID.String(), "mission_id": r.MissionID.String(), "year": r.Year, "name": r.Name, "description": strOrNil(o.Description)},
		})
	})
	return o, err
}

// ObjectivePatch is a validated PATCH body (nil = unchanged; SetDescription
// false = unchanged, true = write Description, nil clears).
type ObjectivePatch struct {
	Name           *string
	MissionID      *uuid.UUID // nil = unchanged
	Year           *int32
	SetDescription bool
	Description    *string
}

// UpdateObjective changes name/year/description with If-Match (audited).
func (s *Service) UpdateObjective(ctx context.Context, id uuid.UUID, version int32, in ObjectivePatch) (Objective, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Objective{}, err
	}
	today := s.today()
	var o Objective
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		cur, err := qq.GetObjective(ctx, q.GetObjectiveParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		var years []int32
		if in.Year != nil {
			years = append(years, *in.Year)
		}
		if err := authz.Require(ctx, authz.ActionObjectiveWrite, objectiveRes(cur, today, years...)); err != nil {
			return err
		}
		if err := checkVersion(version, cur.Version); err != nil {
			return err
		}
		var year pgtype.Int2
		if in.Year != nil {
			year = pgtype.Int2{Int16: int16(*in.Year), Valid: true} //nolint:gosec // validated 2000..2100
		}
		// Check-ins belong to the periods of the objective's year: the year
		// cannot change once any KPI has one (409 kpi_has_checkins). The row
		// lock serializes with check-in writes (they share-lock the objective).
		if in.Year != nil && int16(*in.Year) != cur.Year { //nolint:gosec // validated 2000..2100
			if _, err := qq.LockObjective(ctx, q.LockObjectiveParams{TenantID: p.TenantID, ID: id}); err != nil {
				return notFoundIfNoRows(err)
			}
			has, err := qq.ObjectiveHasCheckins(ctx, q.ObjectiveHasCheckinsParams{TenantID: p.TenantID, ObjectiveID: id})
			if err != nil {
				return err
			}
			if has {
				return apperr.New(apperr.ErrConflict, CodeKpiHasCheckins, "The objective's KPIs have check-ins for this year; the year cannot change.")
			}
		}
		// A new mission must be active and of the objective's division; the
		// current one stays valid even when archived since.
		if in.MissionID != nil && *in.MissionID != cur.MissionID {
			if _, err := checkMission(ctx, qq, p.TenantID, cur.DivisionID, in.MissionID); err != nil {
				return err
			}
		}
		r, err := qq.UpdateObjective(ctx, q.UpdateObjectiveParams{
			Name: ptrText(in.Name), Year: year, SetDescription: in.SetDescription, Description: ptrText(in.Description),
			MissionID: in.MissionID, TenantID: p.TenantID, ID: id, Version: version,
		})
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrVersionMismatch
		}
		if err != nil {
			return err
		}
		o, err = loadDetail(ctx, qq, p.TenantID, objRow(r), today)
		if err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Event{
			Action: "objective.update", EntityType: audit.EntityObjective, EntityID: id,
			Before: audit.Fields{"name": cur.Name, "year": cur.Year, "mission_id": cur.MissionID.String(), "description": strOrNil(textPtr(cur.Description)), "version": cur.Version},
			After:  audit.Fields{"name": r.Name, "year": r.Year, "mission_id": r.MissionID.String(), "description": strOrNil(textPtr(r.Description)), "version": r.Version},
		})
	})
	return o, err
}

// DeleteObjective soft-deletes an objective without KPIs (409
// objective_has_kpis otherwise). version nil = no If-Match.
func (s *Service) DeleteObjective(ctx context.Context, id uuid.UUID, version *int32) error {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return err
	}
	today := s.today()
	return s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		cur, err := qq.GetObjective(ctx, q.GetObjectiveParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if err := authz.Require(ctx, authz.ActionObjectiveWrite, objectiveRes(cur, today)); err != nil {
			return err
		}
		lock, err := qq.LockObjective(ctx, q.LockObjectiveParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		// Re-check on the locked row: the year or division may have changed
		// meanwhile (If-Match is optional here).
		if err := authz.Require(ctx, authz.ActionObjectiveWrite, objectiveRes(objRow(lock), today)); err != nil {
			return err
		}
		if version != nil {
			if err := checkVersion(*version, lock.Version); err != nil {
				return err
			}
		}
		n, err := qq.CountObjectiveKpis(ctx, q.CountObjectiveKpisParams{TenantID: p.TenantID, ObjectiveID: id})
		if err != nil {
			return err
		}
		if n > 0 {
			return apperr.New(apperr.ErrConflict, CodeObjectiveHasKpis, "Delete the objective's KPIs first.")
		}
		if _, err := qq.SoftDeleteObjective(ctx, q.SoftDeleteObjectiveParams{TenantID: p.TenantID, ID: id}); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Event{
			Action: "objective.delete", EntityType: audit.EntityObjective, EntityID: id,
			Before: audit.Fields{"division_id": lock.DivisionID.String(), "year": lock.Year, "name": lock.Name, "version": lock.Version},
		})
	})
}

// ---- people ---------------------------------------------------------------

// PersonInput is one validated PeoplePut item.
type PersonInput struct {
	UserID uuid.UUID
	Role   string
}

// SetPeople replaces the objective's members and reviewers (If-Match on the
// objective; bumps its version; audited). Users must be active users of the
// tenant (422 not_found on people[i].user_id otherwise).
func (s *Service) SetPeople(ctx context.Context, id uuid.UUID, version int32, people []PersonInput) (Objective, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Objective{}, err
	}
	today := s.today()
	var o Objective
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		lock, err := qq.LockObjective(ctx, q.LockObjectiveParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if err := authz.Require(ctx, authz.ActionObjectiveWrite, objectiveRes(objRow(lock), today)); err != nil {
			return err
		}
		if err := checkVersion(version, lock.Version); err != nil {
			return err
		}
		before, err := qq.DeleteObjectivePeople(ctx, q.DeleteObjectivePeopleParams{TenantID: p.TenantID, ObjectiveID: id})
		if err != nil {
			return err
		}
		if len(people) > 0 {
			ids := make([]uuid.UUID, 0, len(people))
			roles := make([]string, 0, len(people))
			for _, pi := range people {
				ids = append(ids, pi.UserID)
				roles = append(roles, pi.Role)
			}
			got, err := qq.InsertObjectivePeople(ctx, q.InsertObjectivePeopleParams{ObjectiveID: id, UserIds: ids, Roles: roles, TenantID: p.TenantID})
			if err != nil {
				return err
			}
			if len(got) != len(ids) {
				v := &apperr.ValidationError{}
				for i, uid := range ids {
					if !slices.Contains(got, uid) {
						v.Add(apperr.Index("people", i)+".user_id", "not_found", "Not an active user of this organization.")
					}
				}
				return v
			}
			// Same predicate as project people: members and reviewers must be
			// assignable to the objective's division (reviewers decide its KPI
			// tasks in phase 3 and gain read access to the division).
			ok, err := qq.ProjectAssignableUsers(ctx, q.ProjectAssignableUsersParams{TenantID: p.TenantID, UserIds: ids, DivisionID: lock.DivisionID})
			if err != nil {
				return err
			}
			v := &apperr.ValidationError{}
			for i, uid := range ids {
				if !slices.Contains(ok, uid) {
					v.Add(apperr.Index("people", i)+".user_id", "not_allowed",
						"Must be an active member or supervisor of the objective's division, a manager or an admin.")
				}
			}
			if err := v.OrNil(); err != nil {
				return err // rolls back the insert
			}
		}
		r, err := qq.BumpObjectiveVersion(ctx, q.BumpObjectiveVersionParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return err
		}
		o, err = loadDetail(ctx, qq, p.TenantID, objRow(r), today)
		if err != nil {
			return err
		}
		prev := make([]string, 0, len(before))
		for _, b := range before {
			prev = append(prev, b.UserID.String()+":"+b.Role)
		}
		next := make([]string, 0, len(people))
		for _, pi := range people {
			next = append(next, pi.UserID.String()+":"+pi.Role)
		}
		slices.Sort(prev)
		slices.Sort(next)
		return audit.Record(ctx, tx, audit.Event{
			Action: "objective.set_people", EntityType: audit.EntityObjective, EntityID: id,
			Before: audit.Fields{"people": prev, "version": lock.Version},
			After:  audit.Fields{"people": next, "version": r.Version},
		})
	})
	return o, err
}
