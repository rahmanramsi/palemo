package server_test

import (
	"context"
	"encoding/json/v2"
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/progress"
	"github.com/palemo/palemo/v2/api/internal/server"
)

// checkinClock is a fixed "now" for the check-in tests: 2027-07-28 in the
// organization zone. July ends in 3 days (due window: last 7 days), and
// January..June ended at least 7 days ago (overdue when missing).
var checkinClock = time.Date(2027, time.July, 28, 10, 0, 0, 0, progress.Location)

// seedCheckinKPI inserts a monthly check-in KPI (sum, target 120, no
// baseline) with the given PIC.
func (f *fixture) seedCheckinKPI(t *testing.T, tenant, division, objective, by uuid.UUID, pic *uuid.UUID) uuid.UUID {
	t.Helper()
	id := uuid.NewV7()
	f.db.Seed(t, tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `INSERT INTO kpis (id, tenant_id, division_id, objective_id, name, baseline, target,
			actual_source, frequency, aggregation, weight, pic_id, created_by)
			VALUES ($1, $2, $3, $4, 'Sessions', NULL, 120, 'checkins', 'monthly', 'sum', 100, $5, $6)`, id, tenant, division, objective, pic, by)
		return err
	})
	return id
}

func jsonOf[T any](t *testing.T, b []byte) T {
	t.Helper()
	var v T
	if err := json.Unmarshal(b, &v); err != nil {
		t.Fatal(err)
	}
	return v
}

type kpiCheckinJSON struct {
	ID     string  `json:"id"`
	Value  float64 `json:"value"`
	Period struct {
		Start string `json:"start"`
		Label string `json:"label"`
	} `json:"period"`
	Version int `json:"version"`
}

type kpiJSON struct {
	ID                  string   `json:"id"`
	Actual              *float64 `json:"actual"`
	Achievement         *float64 `json:"achievement"`
	ActualSource        string   `json:"actual_source"`
	ActualSourceV2      string   `json:"actual_source_v2"`
	RiskStatus          string   `json:"risk_status"`
	Monitoring          bool     `json:"monitoring"`
	Target              float64  `json:"target"`
	TargetValue         *float64 `json:"target_value"`
	BaselineValue       *float64 `json:"baseline_value"`
	CheckinDue          bool     `json:"checkin_due"`
	CheckinOverdue      bool     `json:"checkin_overdue"`
	NeedsCheckin        bool     `json:"needs_checkin"`
	MissingCheckinCount int      `json:"missing_checkin_count"`
	DuePeriodStart      *string  `json:"due_period_start"`
	LastCheckinAt       *string  `json:"last_checkin_at"`
	CurrentPeriod       *struct {
		Label string `json:"label"`
	} `json:"current_period"`
	Permissions struct {
		CanCheckin      bool `json:"can_checkin"`
		CanUpdateActual bool `json:"can_update_actual"`
	} `json:"permissions"`
	Periods []struct {
		Completed    bool            `json:"completed"`
		Expected     *float64        `json:"expected"`
		ActualToDate *float64        `json:"actual_to_date"`
		Checkin      *kpiCheckinJSON `json:"checkin"`
	} `json:"periods"`
}

// Package 5 R4: check-in endpoints — cross-tenant 404 (incl. KPI detail and a
// check-in of another KPI), staff non-PIC 403, PIC 201 then 200 (replace,
// audited before/after), idempotent replay, If-Match 428/412, period and
// source validation, and the due/overdue flags + "Pekerjaan saya" query.
func TestKpiCheckinsSecurityAndRules(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	deps := f.deps()
	deps.Now = func() time.Time { return checkinClock }
	h := f.handler(t, handlers.New(deps), server.Options{})

	div := f.seedDivision(t, f.tenant, "Sales")
	pic := f.addUser(t, f.tenant, "pic@example.test", "staff")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	f.seedTeam(t, f.tenant, div, "Team", pic, staff)
	picCookie, staffCookie := f.login(t, pic), f.login(t, staff)
	obj := f.seedObjective(t, f.tenant, div, f.admin, 2027, "Grow")
	kpi := f.seedCheckinKPI(t, f.tenant, div, obj, f.admin, &pic)
	manual := f.seedKPI(t, f.tenant, div, obj, f.admin, &pic)
	base := "/api/v1/kpis/" + kpi.String()

	// Another tenant's check-in KPI with one check-in.
	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	oDiv := f.seedDivision(t, other, "Secret")
	oObj := f.seedObjective(t, other, oDiv, otherAdmin, 2027, "Secret")
	oKpi := f.seedCheckinKPI(t, other, oDiv, oObj, otherAdmin, nil)
	oCheckin := uuid.NewV7()
	f.exec(t, other, `INSERT INTO kpi_checkins (id, tenant_id, kpi_id, period_start, value, created_by, updated_by)
		VALUES ($1, $2, $3, '2027-01-01', 5, $4, $4)`, oCheckin, other, oKpi, otherAdmin)
	ob := "/api/v1/kpis/" + oKpi.String()
	for _, r := range []*http.Request{
		req(http.MethodGet, ob, f.cookie, ""),
		req(http.MethodGet, ob+"/checkins", f.cookie, ""),
		idemReq(http.MethodPost, ob+"/checkins", f.cookie, `{"period_start":"2027-02-01","value":1}`),
		withIfMatch(http.MethodPatch, ob+"/checkins/"+oCheckin.String(), f.cookie, `{"value":9}`, "1"),
		withIfMatch(http.MethodDelete, ob+"/checkins/"+oCheckin.String(), f.cookie, "", "1"),
		// Another KPI's check-in through an own KPI: not found either.
		withIfMatch(http.MethodPatch, base+"/checkins/"+oCheckin.String(), f.cookie, `{"value":9}`, "1"),
		withIfMatch(http.MethodDelete, base+"/checkins/"+oCheckin.String(), f.cookie, "", "1"),
	} {
		t.Run("cross-tenant "+r.Method+" "+r.URL.Path, func(t *testing.T) {
			problemOf(t, do(h, r), http.StatusNotFound, httpx.CodeNotFound)
		})
	}
	if n := f.countRows(t, other, `SELECT count(*) FROM kpi_checkins WHERE value = 5 AND version = 1`); n != 1 {
		t.Fatal("another tenant's check-in changed")
	}

	// Staff member of the division but not the PIC: may read, not write.
	if w := do(h, req(http.MethodGet, base+"/checkins", staffCookie, "")); w.Code != http.StatusOK {
		t.Fatalf("staff list = %d %s", w.Code, w.Body)
	}
	problemOf(t, do(h, idemReq(http.MethodPost, base+"/checkins", staffCookie, `{"period_start":"2027-01-01","value":1}`)),
		http.StatusForbidden, httpx.CodeForbidden)

	// Validation: not a period start, future period, manual KPI.
	for _, c := range []struct{ path, body, code string }{
		{base, `{"period_start":"2027-02-15","value":1}`, httpx.CodeValidation},
		{base, `{"period_start":"2026-12-01","value":1}`, httpx.CodeValidation},
		{base, `{"period_start":"2027-08-01","value":1}`, httpx.CodeValidation},
		{"/api/v1/kpis/" + manual.String(), `{"period_start":"2027-01-01","value":1}`, "kpi_not_checkin_source"},
	} {
		problemOf(t, do(h, idemReq(http.MethodPost, c.path+"/checkins", picCookie, c.body)), http.StatusUnprocessableEntity, c.code)
	}
	// Required members: a missing (or null) value / period_start is 422
	// `required`, never stored as 0 / the zero date.
	for body, field := range map[string]string{
		`{"period_start":"2027-01-01"}`:              "value",
		`{"period_start":"2027-01-01","value":null}`: "value",
		`{"value":1}`: "period_start",
	} {
		p := problemOf(t, do(h, idemReq(http.MethodPost, base+"/checkins", picCookie, body)), http.StatusUnprocessableEntity, httpx.CodeValidation)
		if len(p.Errors) != 1 || p.Errors[0].Field != field || p.Errors[0].Code != "required" {
			t.Fatalf("%s: errors = %+v", body, p.Errors)
		}
	}

	// Before any check-in: due (July ends in 3 days) and overdue (Jan..Jun).
	w := do(h, req(http.MethodGet, base, picCookie, ""))
	k := jsonOf[kpiJSON](t, w.Body.Bytes())
	if !k.CheckinDue || !k.CheckinOverdue || !k.NeedsCheckin || k.MissingCheckinCount != 6 ||
		k.DuePeriodStart == nil || *k.DuePeriodStart != "2027-01-01" || !k.Permissions.CanCheckin || k.Permissions.CanUpdateActual {
		t.Fatalf("initial check-in state: %+v", k)
	}
	if k.ActualSource != "manual" || k.ActualSourceV2 != "checkins" || k.Actual != nil || k.TargetValue == nil || k.BaselineValue != nil {
		t.Fatalf("initial KPI fields: %+v", k)
	}
	if ids := kpiListIDs(t, do(h, req(http.MethodGet, "/api/v1/kpis?pic_id=me&needs_checkin=true", picCookie, ""))); !slices.Contains(ids, kpi.String()) || slices.Contains(ids, manual.String()) {
		t.Fatalf("pic_id=me&needs_checkin=true = %v", ids)
	}
	if ids := kpiListIDs(t, do(h, req(http.MethodGet, "/api/v1/kpis?pic_id=me&needs_checkin=true", staffCookie, ""))); len(ids) != 0 {
		t.Fatalf("staff (not PIC) sees %v", ids)
	}

	// PIC: 201 + Location, then the same period again → 200 (replaced).
	r := idemReq(http.MethodPost, base+"/checkins", picCookie, `{"period_start":"2027-01-01","value":10,"note":"first"}`)
	key := r.Header.Get("Idempotency-Key")
	w = do(h, r)
	if w.Code != http.StatusCreated || w.Header().Get("Location") == "" {
		t.Fatalf("create = %d %v %s", w.Code, w.Header(), w.Body)
	}
	c1 := jsonOf[kpiCheckinJSON](t, w.Body.Bytes())
	// Replay with the same key: same response, nothing new written.
	r = req(http.MethodPost, base+"/checkins", picCookie, `{"period_start":"2027-01-01","value":10,"note":"first"}`)
	r.Header.Set("Idempotency-Key", key)
	if w2 := do(h, r); w2.Code != http.StatusCreated || jsonOf[kpiCheckinJSON](t, w2.Body.Bytes()).ID != c1.ID {
		t.Fatalf("replay = %d %s", w2.Code, w2.Body)
	}
	w = do(h, idemReq(http.MethodPost, base+"/checkins", picCookie, `{"period_start":"2027-01-01","value":12}`))
	if w.Code != http.StatusOK {
		t.Fatalf("replace = %d %s", w.Code, w.Body)
	}
	c2 := jsonOf[kpiCheckinJSON](t, w.Body.Bytes())
	if c2.ID != c1.ID || c2.Value != 12 || c2.Version != 2 || c2.Period.Label != "2027-01" {
		t.Fatalf("replaced check-in = %+v (first %+v)", c2, c1)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM kpi_checkins WHERE kpi_id = $1`, kpi); n != 1 {
		t.Fatalf("%d check-ins, want 1 (one per period)", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'kpi.checkin_upsert' AND entity_id = $1
		AND actor_id = $2 AND request_id IS NOT NULL`, kpi, pic); n != 2 {
		t.Fatalf("%d upsert audits, want 2", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'kpi.checkin_upsert' AND entity_id = $1
		AND before->'checkin'->>'value' = '10' AND after->'checkin'->>'value' = '12' AND after->'checkin'->>'period_start' = '2027-01-01'
		AND NOT (after->'checkin' ? 'note')`, kpi); n != 1 {
		t.Fatal("replace audit lacks before/after (or stores the note text)")
	}

	// PATCH / DELETE: If-Match required (428) and checked (412).
	cp := base + "/checkins/" + c1.ID
	problemOf(t, do(h, req(http.MethodPatch, cp, picCookie, `{"value":13}`)), http.StatusPreconditionRequired, "precondition_required")
	problemOf(t, do(h, withIfMatch(http.MethodPatch, cp, picCookie, `{"value":13}`, "1")), http.StatusPreconditionFailed, httpx.CodeVersionMismatch)
	problemOf(t, do(h, withIfMatch(http.MethodDelete, cp, staffCookie, "", "2")), http.StatusForbidden, httpx.CodeForbidden)
	if w := do(h, withIfMatch(http.MethodPatch, cp, picCookie, `{"value":13,"note":null}`, "2")); w.Code != http.StatusOK {
		t.Fatalf("patch = %d %s", w.Code, w.Body)
	}

	// Fill Feb..Jul: no longer due/overdue; the actual is the sum.
	for _, m := range []string{"02", "03", "04", "05", "06", "07"} {
		if w := do(h, idemReq(http.MethodPost, base+"/checkins", picCookie, `{"period_start":"2027-`+m+`-01","value":10}`)); w.Code != http.StatusCreated {
			t.Fatalf("checkin %s = %d %s", m, w.Code, w.Body)
		}
	}
	k = jsonOf[kpiJSON](t, do(h, req(http.MethodGet, base, picCookie, "")).Body.Bytes())
	if k.NeedsCheckin || k.CheckinDue || k.CheckinOverdue || k.MissingCheckinCount != 0 || k.LastCheckinAt == nil ||
		k.Actual == nil || *k.Actual != 73 || len(k.Periods) != 12 || k.Periods[0].Checkin == nil || k.Periods[7].Checkin != nil {
		t.Fatalf("after check-ins: %+v", k)
	}
	if ids := kpiListIDs(t, do(h, req(http.MethodGet, "/api/v1/kpis?pic_id=me&needs_checkin=true", picCookie, ""))); slices.Contains(ids, kpi.String()) {
		t.Fatalf("KPI still needs a check-in: %v", ids)
	}
	if ids := kpiListIDs(t, do(h, req(http.MethodGet, "/api/v1/kpis?pic_id=me&needs_checkin=false&include_periods=true", picCookie, ""))); !slices.Contains(ids, kpi.String()) {
		t.Fatalf("needs_checkin=false misses the KPI: %v", ids)
	}

	// The frequency and the objective year are locked by check-ins (409).
	etag := etagOf(t, do(h, req(http.MethodGet, base, f.cookie, "")))
	problemOf(t, do(h, withIfMatch(http.MethodPatch, base, f.cookie, `{"frequency":"quarterly"}`, etag)), http.StatusConflict, "kpi_has_checkins")
	oe := etagOf(t, do(h, req(http.MethodGet, "/api/v1/objectives/"+obj.String(), f.cookie, "")))
	problemOf(t, do(h, withIfMatch(http.MethodPatch, "/api/v1/objectives/"+obj.String(), f.cookie, `{"year":2028}`, oe)), http.StatusConflict, "kpi_has_checkins")

	// DELETE with the right version.
	if w := do(h, withIfMatch(http.MethodDelete, cp, picCookie, "", "3")); w.Code != http.StatusNoContent {
		t.Fatalf("delete = %d %s", w.Code, w.Body)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'kpi.checkin_delete' AND entity_id = $1
		AND before->'checkin'->>'period_start' = '2027-01-01' AND after IS NULL`, kpi); n != 1 {
		t.Fatal("delete not audited with the deleted check-in")
	}
}

// kpiListIDs returns the KPI ids of a GET /kpis page (items are {kpi, objective}).
func kpiListIDs(t *testing.T, w *httptest.ResponseRecorder) []string {
	t.Helper()
	if w.Code != http.StatusOK {
		t.Fatalf("list = %d %s", w.Code, w.Body)
	}
	page := jsonOf[struct {
		Items []struct {
			Kpi struct {
				ID string `json:"id"`
			} `json:"kpi"`
		} `json:"items"`
	}](t, w.Body.Bytes())
	ids := make([]string, 0, len(page.Items))
	for _, it := range page.Items {
		ids = append(ids, it.Kpi.ID)
	}
	return ids
}
