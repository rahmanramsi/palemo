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

// MaxCheckinNoteLen is the bound of a check-in note (contract, DB CHECK).
const MaxCheckinNoteLen = 1000

// checkinFromList maps a check-in row; the period comes from the KPI
// frequency (period_start is always a period start of it).
func checkinFromList(r q.ListKpiCheckinsForKpisRow, f kpiperiod.Frequency) Checkin {
	pd, _ := kpiperiod.PeriodOf(f, r.PeriodStart.Time)
	c := Checkin{ID: r.ID, KpiID: r.KpiID, Period: pd, Value: r.Value, Note: textPtr(r.Note), CreatedBy: r.CreatedBy,
		UpdatedBy: r.UpdatedBy, CreatedAt: r.CreatedAt.Time.UTC(), UpdatedAt: r.UpdatedAt.Time.UTC(), Version: r.Version}
	if r.CreatedByName.Valid {
		c.CreatedByName = r.CreatedByName.String
	}
	return c
}

// checkinAudit is the audited business state of a check-in (the note as
// length + digest, never its text). frequency is the KPI's frequency at the
// time of the write, so the activity labels the period correctly even after
// the frequency changes (activity.CheckinOf).
func checkinAudit(freq kpiperiod.Frequency, periodStart time.Time, value float64, note *string) audit.Fields {
	f := audit.Fields{"period_start": periodStart.Format(time.DateOnly), "value": value, "frequency": string(freq)}
	audit.PutText(f, "note", note)
	return audit.Fields{"checkin": f}
}

// checkinKPI is the locked KPI of a check-in write.
type checkinKPI struct {
	ID, ObjectiveID uuid.UUID
	Year            int
	Frequency       kpiperiod.Frequency
}

// lockCheckinKPI share-locks the objective (its year cannot change until
// commit), locks the KPI row (serializes check-in writes of the KPI), then
// runs authorize (nil = none) with the locked year — after the lock, so the
// decision sees the KPI's committed PIC/division, which cannot change until
// commit — and requires actual source "checkins".
func lockCheckinKPI(ctx context.Context, qq *q.Queries, tenantID, kpiID uuid.UUID, authorize func(locked q.GetKpiRow, year int) error) (checkinKPI, error) {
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
	if authorize != nil {
		// Re-read with the KPI row locked: the committed PIC/division, which
		// cannot change until commit.
		locked, err := qq.GetKpi(ctx, q.GetKpiParams{TenantID: tenantID, ID: kpiID})
		if err != nil {
			return checkinKPI{}, notFoundIfNoRows(err)
		}
		if err := authorize(locked, int(year)); err != nil {
			return checkinKPI{}, err
		}
	}
	return checkinKPIOf(l, int(year))
}

func checkinKPIOf(l q.LockKpiForCheckinRow, year int) (checkinKPI, error) {
	if progress.Source(l.ActualSource) != SourceCheckins {
		return checkinKPI{}, apperr.New(apperr.ErrValidation, CodeKpiNotCheckinSource,
			"This KPI's actual does not come from check-ins (actual_source must be checkins).")
	}
	return checkinKPI{ID: l.ID, ObjectiveID: l.ObjectiveID, Year: year, Frequency: kpiperiod.Frequency(l.Frequency)}, nil
}

// checkValueNote validates a check-in value (|v| ≤ 1e12, rounded to 4
// decimals) and note (≤ 1000 characters; trimmed by the caller).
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

func upsertCheckin(ctx context.Context, tx pgx.Tx, in CheckinInput, today time.Time, authorize func(locked q.GetKpiRow, year int) error) (Checkin, bool, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Checkin{}, false, err
	}
	qq := q.New(tx)
	k, err := lockCheckinKPI(ctx, qq, p.TenantID, in.KpiID, authorize)
	if err != nil {
		return Checkin{}, false, err
	}
	id, created, before, after, err := writeCheckin(ctx, qq, p, k, in, today)
	if err != nil {
		return Checkin{}, false, err
	}
	c, err := finishCheckinWrite(ctx, tx, qq, p.TenantID, k, id, "kpi.checkin_upsert", before, after)
	return c, created, err
}

// validateCheckin checks in against the locked KPI k: the period of its
// frequency in the objective's year that has started, and the value/note.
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

// writeCheckin validates in against the locked KPI k and inserts or
// replaces the period's value (no version bump, audit or re-read).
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

// CheckinWrite is the result of one item of UpsertKpiCheckinsLockedTx.
type CheckinWrite struct {
	ID      uuid.UUID
	Created bool
}

// UpsertKpiCheckinsLockedTx is the importer's batch form of UpsertCheckinTx
// for check-ins of KPIs of objectives of year that the caller already holds
// FOR UPDATE (every other KPI / check-in writer share-locks the objective
// first, so neither the KPIs nor their check-ins can change meanwhile).
// It locks the KPIs, requires actual source "checkins", validates each item
// like UpsertCheckinTx (same field errors), writes them all in one
// statement, bumps each KPI's version once and records one
// kpi.checkin_upsert audit event per item in one statement. It does NOT
// authorize and does not re-read the rows. (kpi, period) pairs must be
// distinct. Statements: 4 in total (UpsertCheckinTx: 8 per item).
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
		kpi   uuid.UUID
		start int64 // period start, Unix seconds (time.Time's location would break ==)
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

// finishCheckinWrite bumps the KPI version (derived actual and objective
// activity changed), audits the event on the KPI and re-reads the check-in
// (with its creator name) for the response; id uuid.Nil() = deleted.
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
			return checkinFromList(q.ListKpiCheckinsForKpisRow(r), k.Frequency), nil
		}
	}
	return Checkin{}, apperr.ErrNotFound
}

// authorizeCheckin loads the KPI and requires ActionKpiUpdateActual (the
// KPI's PIC, division supervisor, manager, admin; past year admin only;
// 404 when the KPI is not readable); the returned func re-decides on the
// locked KPI row with the share-locked objective year (lockCheckinKPI).
func (s *Service) authorizeCheckin(ctx context.Context, qq *q.Queries, p authz.Principal, kpiID uuid.UUID, today time.Time) (func(q.GetKpiRow, int) error, error) {
	g, err := qq.GetKpi(ctx, q.GetKpiParams{TenantID: p.TenantID, ID: kpiID})
	if err != nil {
		return nil, notFoundIfNoRows(err)
	}
	res := s.kpiRes(p, g, today)
	if err := authz.Require(ctx, authz.ActionKpiUpdateActual, res); err != nil {
		return nil, err
	}
	// The decision is re-made on the KPI row re-read under the lock (no
	// *q.Queries is captured or passed to this func value: it would escape to
	// the heap and link the type's whole method table, incl. dev-login query
	// names, into the production binary — TestProductionBinaryHasNoDevLogin).
	return func(locked q.GetKpiRow, year int) error {
		r := s.kpiRes(p, locked, today)
		r.PastYear = progress.IsPastYear(year, today)
		return authz.Require(ctx, authz.ActionKpiUpdateActual, r)
	}, nil
}

// ListCheckins lists the check-ins of a readable KPI by period.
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
			out = append(out, checkinFromList(q.ListKpiCheckinsForKpisRow(r), kpiperiod.Frequency(g.Frequency)))
		}
		return nil
	})
	return out, err
}

// UpsertCheckin is POST /kpis/{kpi_id}/checkins (authorized, then
// UpsertCheckinTx in the caller's (idempotency) transaction).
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

// CheckinPatch is a validated PATCH body (nil Value = unchanged; SetNote
// false = unchanged, true writes Note, nil clears).
type CheckinPatch struct {
	Value   *float64
	SetNote bool
	Note    *string
}

// UpdateCheckin changes the value or note of a check-in with If-Match (the
// check-in version). Same right as UpsertCheckin; audited.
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

// DeleteCheckin hard-deletes a check-in with If-Match. Same right as
// UpsertCheckin; audited with the deleted value.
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
