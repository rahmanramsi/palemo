package objectives

import (
	"context"
	"errors"
	"math"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/kpiperiod"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/progress"
)

const MaxCheckinNoteLen = 1000

func checkinFromList(r q.ListKpiCheckinsRow, f kpiperiod.Frequency) Checkin {
	pd, _ := kpiperiod.PeriodOf(f, r.PeriodStart.Time)
	c := Checkin{ID: r.ID, KpiID: r.KpiID, Period: pd, Value: r.Value, Note: textPtr(r.Note), CreatedBy: r.CreatedBy,
		UpdatedBy: r.UpdatedBy, CreatedAt: r.CreatedAt.Time.UTC(), UpdatedAt: r.UpdatedAt.Time.UTC(), Version: r.Version,
		EvidenceCount: r.EvidenceCount, FeedbackCount: r.FeedbackCount}
	if r.CreatedByName.Valid {
		c.CreatedByName = r.CreatedByName.String
	}
	return c
}

func checkinAudit(freqAtWrite kpiperiod.Frequency, periodStart time.Time, value float64, note *string) audit.Fields {
	f := audit.Fields{"period_start": periodStart.Format(time.DateOnly), "value": value, "frequency": string(freqAtWrite)}
	audit.PutText(f, "note", note)
	return audit.Fields{"checkin": f}
}

type checkinAuthorizer func(locked q.GetKpiRow, year int) (authz.Resource, error)

type checkinKPI struct {
	ID, ObjectiveID  uuid.UUID
	Year             int
	Frequency        kpiperiod.Frequency
	EvidenceRequired bool
	Resource         authz.Resource
}

func (k checkinKPI) requireOpenPeriod(ctx context.Context, periodStart, today time.Time) error {
	r := k.Resource
	pd, ok := kpiperiod.PeriodOf(k.Frequency, periodStart)
	r.PastYear = !ok || !kpiperiod.OpenForActuals(k.Frequency, k.Year, pd, today)
	return authz.Require(ctx, authz.ActionKpiUpdateActual, r)
}

func lockCheckinKPI(ctx context.Context, qq *q.Queries, tenantID, kpiID uuid.UUID, authorizeAfterLocking checkinAuthorizer) (checkinKPI, error) {
	g, err := qq.GetKpi(ctx, q.GetKpiParams{TenantID: tenantID, ID: kpiID})
	if err != nil {
		return checkinKPI{}, notFoundIfNoRows(err)
	}
	year, err := qq.ShareObjectiveYear(ctx, q.ShareObjectiveYearParams{TenantID: tenantID, ID: g.ObjectiveID})
	if err != nil {
		return checkinKPI{}, notFoundIfNoRows(err)
	}
	l, err := qq.LockKpiForCheckin(ctx, q.LockKpiForCheckinParams{TenantID: tenantID, ID: kpiID})
	if err != nil {
		return checkinKPI{}, notFoundIfNoRows(err)
	}
	var res authz.Resource
	if authorizeAfterLocking != nil {
		locked, err := qq.GetKpi(ctx, q.GetKpiParams{TenantID: tenantID, ID: kpiID})
		if err != nil {
			return checkinKPI{}, notFoundIfNoRows(err)
		}
		if res, err = authorizeAfterLocking(locked, int(year)); err != nil {
			return checkinKPI{}, err
		}
	}
	k, err := checkinKPIOf(l, int(year))
	k.Resource = res
	return k, err
}

func checkinKPIOf(l q.LockKpiForCheckinRow, year int) (checkinKPI, error) {
	if progress.Source(l.ActualSource) != SourceCheckins {
		return checkinKPI{}, apperr.New(apperr.ErrValidation, CodeKpiNotCheckinSource,
			"This KPI's actual does not come from period actuals (actual_source must be checkins).")
	}
	return checkinKPI{ID: l.ID, ObjectiveID: l.ObjectiveID, Year: year, Frequency: kpiperiod.Frequency(l.Frequency),
		EvidenceRequired: l.EvidenceRequired}, nil
}

func checkValueNote(value float64, note *string) (float64, error) {
	v := &apperr.ValidationError{}
	if math.IsNaN(value) || math.IsInf(value, 0) || math.Abs(value) > MaxNumber {
		v.Add("value", "out_of_range", "Must be between -1e12 and 1e12.")
	}
	if note != nil && len([]rune(*note)) > MaxCheckinNoteLen {
		v.Add("note", "too_long", "At most 1000 characters.")
	}
	return Round4(value), v.OrNil()
}

func upsertCheckin(ctx context.Context, tx pgx.Tx, in CheckinInput, today time.Time, authorize checkinAuthorizer) (Checkin, bool, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Checkin{}, false, err
	}
	drafts, err := normalizeDrafts(in.Evidence)
	if err != nil {
		return Checkin{}, false, err
	}
	qq := q.New(tx)
	k, err := lockCheckinKPI(ctx, qq, p.TenantID, in.KpiID, authorize)
	if err != nil {
		return Checkin{}, false, err
	}
	if authorize != nil {
		if err := k.requireOpenPeriod(ctx, in.PeriodStart, today); err != nil {
			return Checkin{}, false, err
		}
	}
	id, created, before, after, err := writeCheckin(ctx, qq, p, k, in, today)
	if err != nil {
		return Checkin{}, false, err
	}
	if err := addDrafts(ctx, tx, qq, p, k.ID, id, drafts); err != nil {
		return Checkin{}, false, err
	}
	if err := requireEvidence(ctx, qq, p.TenantID, k, id); err != nil {
		return Checkin{}, false, err
	}
	c, err := finishCheckinWrite(ctx, tx, qq, p.TenantID, k, id, "kpi.checkin_upsert", before, after)
	return c, created, err
}

func validateCheckin(k checkinKPI, in CheckinInput, today time.Time) (kpiperiod.Period, float64, error) {
	pd, ok := kpiperiod.ParseStart(k.Frequency, k.Year, in.PeriodStart)
	if !ok {
		return pd, 0, fieldErr("period_start", "invalid_period",
			"Must be the first day of a period of the KPI's frequency within the objective's year.")
	}
	if pd.Start.After(today) {
		return pd, 0, fieldErr("period_start", "out_of_range", "The period has not started yet.")
	}
	value, err := checkValueNote(in.Value, in.Note)
	return pd, value, err
}

func writeCheckin(ctx context.Context, qq *q.Queries, p authz.Principal, k checkinKPI, in CheckinInput, today time.Time) (
	id uuid.UUID, created bool, before, after audit.Fields, err error) {
	pd, value, err := validateCheckin(k, in, today)
	if err != nil {
		return id, false, nil, nil, err
	}
	start := pgtype.Date{Time: pd.Start, Valid: true}
	cur, err := qq.GetKpiCheckinForPeriod(ctx, q.GetKpiCheckinForPeriodParams{TenantID: p.TenantID, KpiID: k.ID, PeriodStart: start})
	created = errors.Is(err, pgx.ErrNoRows)
	if err != nil && !created {
		return id, false, nil, nil, err
	}
	if !created && in.CreateOnly {
		return id, false, nil, nil, errCheckinExists
	}
	if created {
		if id, err = qq.InsertKpiCheckin(ctx, q.InsertKpiCheckinParams{TenantID: p.TenantID, KpiID: k.ID, PeriodStart: start,
			Value: value, Note: ptrText(in.Note), ActorID: p.UserID}); err != nil {
			return id, false, nil, nil, err
		}
	} else {
		id = cur.ID
		before = checkinAudit(k.Frequency, pd.Start, cur.Value, textPtr(cur.Note))
		if _, err := qq.UpdateKpiCheckin(ctx, q.UpdateKpiCheckinParams{TenantID: p.TenantID, ID: id, Value: value,
			Note: ptrText(in.Note), ActorID: p.UserID}); err != nil {
			return id, false, nil, nil, err
		}
	}
	return id, created, before, checkinAudit(k.Frequency, pd.Start, value, in.Note), nil
}

type CheckinWrite struct {
	ID      uuid.UUID
	Created bool
}

func UpsertKpiCheckinsLockedTx(ctx context.Context, tx pgx.Tx, year int, items []CheckinInput, today time.Time) ([]CheckinWrite, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return nil, err
	}
	if len(items) == 0 {
		return nil, nil
	}
	qq := q.New(tx)
	var ids []uuid.UUID
	seen := map[uuid.UUID]bool{}
	for _, in := range items {
		if !seen[in.KpiID] {
			seen[in.KpiID] = true
			ids = append(ids, in.KpiID)
		}
	}
	locked, err := qq.LockKpisForCheckin(ctx, q.LockKpisForCheckinParams{TenantID: p.TenantID, Ids: ids})
	if err != nil {
		return nil, err
	}
	kpis := make(map[uuid.UUID]checkinKPI, len(locked))
	for _, l := range locked {
		k, err := checkinKPIOf(q.LockKpiForCheckinRow(l), year)
		if err != nil {
			return nil, err
		}
		kpis[l.ID] = k
	}
	type key struct {
		kpi             uuid.UUID
		periodStartUnix int64
	}
	arg := q.UpsertKpiCheckinsBatchParams{TenantID: p.TenantID, ActorID: p.UserID}
	afters := make(map[key]audit.Fields, len(items))
	for _, in := range items {
		k, ok := kpis[in.KpiID]
		if !ok {
			return nil, apperr.ErrNotFound
		}
		pd, value, err := validateCheckin(k, in, today)
		if err != nil {
			return nil, err
		}
		kk := key{in.KpiID, pd.Start.Unix()}
		if _, dup := afters[kk]; dup {
			return nil, errors.New("objectives: duplicate check-in period in batch")
		}
		afters[kk] = checkinAudit(k.Frequency, pd.Start, value, in.Note)
		note := ""
		if in.Note != nil {
			note = *in.Note
		}
		arg.KpiIds = append(arg.KpiIds, in.KpiID)
		arg.PeriodStarts = append(arg.PeriodStarts, pgtype.Date{Time: pd.Start, Valid: true})
		arg.Vals = append(arg.Vals, value)
		arg.Notes = append(arg.Notes, note)
	}
	rows, err := qq.UpsertKpiCheckinsBatch(ctx, arg)
	if err != nil {
		return nil, err
	}
	written := make(map[key]CheckinWrite, len(rows))
	evs := make([]audit.Event, 0, len(rows))
	for _, r := range rows {
		kk := key{r.KpiID, r.PeriodStart.Time.Unix()}
		var before audit.Fields
		if r.Replaced {
			before = checkinAudit(kpis[r.KpiID].Frequency, r.PeriodStart.Time, r.OldValue, textPtr(r.OldNote))
		}
		written[kk] = CheckinWrite{ID: r.ID, Created: !r.Replaced}
		evs = append(evs, audit.Event{Action: "kpi.checkin_upsert", EntityType: audit.EntityKPI, EntityID: r.KpiID,
			Before: before, After: afters[kk]})
	}
	if n, err := qq.BumpKpiVersions(ctx, q.BumpKpiVersionsParams{TenantID: p.TenantID, Ids: ids}); err != nil {
		return nil, err
	} else if int(n) != len(ids) {
		return nil, apperr.ErrNotFound
	}
	if err := audit.RecordMany(ctx, tx, evs); err != nil {
		return nil, err
	}
	out := make([]CheckinWrite, 0, len(items))
	for i := range items {
		w, ok := written[key{arg.KpiIds[i], arg.PeriodStarts[i].Time.Unix()}]
		if !ok {
			return nil, errors.New("objectives: check-in batch returned fewer rows")
		}
		out = append(out, w)
	}
	return out, nil
}

func finishCheckinWrite(ctx context.Context, tx pgx.Tx, qq *q.Queries, tenantID uuid.UUID, k checkinKPI, id uuid.UUID,
	action string, before, after audit.Fields) (Checkin, error) {
	if _, err := qq.BumpKpiVersion(ctx, q.BumpKpiVersionParams{TenantID: tenantID, ID: k.ID}); err != nil {
		return Checkin{}, err
	}
	if err := audit.Record(ctx, tx, audit.Event{Action: action, EntityType: audit.EntityKPI, EntityID: k.ID,
		Before: before, After: after}); err != nil {
		return Checkin{}, err
	}
	if id == uuid.Nil() {
		return Checkin{}, nil
	}
	rows, err := qq.ListKpiCheckins(ctx, q.ListKpiCheckinsParams{TenantID: tenantID, KpiID: k.ID})
	if err != nil {
		return Checkin{}, err
	}
	for _, r := range rows {
		if r.ID == id {
			return checkinFromList(q.ListKpiCheckinsRow(r), k.Frequency), nil
		}
	}
	return Checkin{}, apperr.ErrNotFound
}

func (s *Service) authorizeCheckin(ctx context.Context, qq *q.Queries, p authz.Principal, kpiID uuid.UUID, today time.Time) (checkinAuthorizer, error) {
	g, err := qq.GetKpi(ctx, q.GetKpiParams{TenantID: p.TenantID, ID: kpiID})
	if err != nil {
		return nil, notFoundIfNoRows(err)
	}
	authorizeWithoutCapturingQueries := func(row q.GetKpiRow, year int) (authz.Resource, error) {
		r := s.kpiRes(p, row, today)
		r.PastYear = !kpiperiod.AnyOpenForActuals(kpiperiod.Frequency(row.Frequency), year, today)
		return r, authz.Require(ctx, authz.ActionKpiUpdateActual, r)
	}
	if _, err := authorizeWithoutCapturingQueries(g, int(g.ObjectiveYear)); err != nil {
		return nil, err
	}
	return authorizeWithoutCapturingQueries, nil
}

func (s *Service) ListCheckins(ctx context.Context, kpiID uuid.UUID) ([]Checkin, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return nil, err
	}
	today := s.today()
	var out []Checkin
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		g, err := qq.GetKpi(ctx, q.GetKpiParams{TenantID: p.TenantID, ID: kpiID})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if err := authz.Require(ctx, authz.ActionKpiRead, s.kpiRes(p, g, today)); err != nil {
			return err
		}
		rows, err := qq.ListKpiCheckins(ctx, q.ListKpiCheckinsParams{TenantID: p.TenantID, KpiID: kpiID})
		if err != nil {
			return err
		}
		out = make([]Checkin, 0, len(rows))
		for _, r := range rows {
			out = append(out, checkinFromList(r, kpiperiod.Frequency(g.Frequency)))
		}
		return nil
	})
	return out, err
}

func (s *Service) UpsertCheckin(ctx context.Context, in CheckinInput) (Checkin, bool, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Checkin{}, false, err
	}
	today := s.today()
	var c Checkin
	var created bool
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		auth, err := s.authorizeCheckin(ctx, q.New(tx), p, in.KpiID, today)
		if err != nil {
			return err
		}
		c, created, err = upsertCheckin(ctx, tx, in, today, auth)
		return err
	})
	return c, created, err
}

type CheckinPatch struct {
	Value   *float64
	SetNote bool
	Note    *string
}

func (s *Service) UpdateCheckin(ctx context.Context, kpiID, checkinID uuid.UUID, version int32, in CheckinPatch) (Checkin, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Checkin{}, err
	}
	today := s.today()
	var c Checkin
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		auth, err := s.authorizeCheckin(ctx, qq, p, kpiID, today)
		if err != nil {
			return err
		}
		k, err := lockCheckinKPI(ctx, qq, p.TenantID, kpiID, auth)
		if err != nil {
			return err
		}
		cur, err := qq.GetKpiCheckin(ctx, q.GetKpiCheckinParams{TenantID: p.TenantID, ID: checkinID, KpiID: kpiID})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if err := k.requireOpenPeriod(ctx, cur.PeriodStart.Time, today); err != nil {
			return err
		}
		if err := checkVersion(version, cur.Version); err != nil {
			return err
		}
		value, note := cur.Value, textPtr(cur.Note)
		if in.Value != nil {
			value = *in.Value
		}
		if in.SetNote {
			note = in.Note
		}
		if value, err = checkValueNote(value, note); err != nil {
			return err
		}
		if err := requireEvidence(ctx, qq, p.TenantID, k, checkinID); err != nil {
			return err
		}
		if _, err := qq.UpdateKpiCheckin(ctx, q.UpdateKpiCheckinParams{TenantID: p.TenantID, ID: checkinID, Value: value,
			Note: ptrText(note), ActorID: p.UserID}); err != nil {
			return err
		}
		c, err = finishCheckinWrite(ctx, tx, qq, p.TenantID, k, checkinID, "kpi.checkin_update",
			checkinAudit(k.Frequency, cur.PeriodStart.Time, cur.Value, textPtr(cur.Note)), checkinAudit(k.Frequency, cur.PeriodStart.Time, value, note))
		return err
	})
	return c, err
}

func (s *Service) DeleteCheckin(ctx context.Context, kpiID, checkinID uuid.UUID, version int32) error {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return err
	}
	today := s.today()
	return s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		auth, err := s.authorizeCheckin(ctx, qq, p, kpiID, today)
		if err != nil {
			return err
		}
		k, err := lockCheckinKPI(ctx, qq, p.TenantID, kpiID, auth)
		if err != nil {
			return err
		}
		cur, err := qq.GetKpiCheckin(ctx, q.GetKpiCheckinParams{TenantID: p.TenantID, ID: checkinID, KpiID: kpiID})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if err := k.requireOpenPeriod(ctx, cur.PeriodStart.Time, today); err != nil {
			return err
		}
		if err := checkVersion(version, cur.Version); err != nil {
			return err
		}
		if _, err := qq.DeleteKpiCheckin(ctx, q.DeleteKpiCheckinParams{TenantID: p.TenantID, ID: checkinID}); err != nil {
			return err
		}
		_, err = finishCheckinWrite(ctx, tx, qq, p.TenantID, k, uuid.Nil(), "kpi.checkin_delete",
			checkinAudit(k.Frequency, cur.PeriodStart.Time, cur.Value, textPtr(cur.Note)), nil)
		return err
	})
}
