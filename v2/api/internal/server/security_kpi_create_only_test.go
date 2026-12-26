package server_test

import (
	"net/http"
	"testing"
	"time"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
)

type kpiToFillJSON struct {
	PeriodsToFill []struct {
		Period struct {
			Start string `json:"start"`
		} `json:"period"`
		Overdue bool `json:"overdue"`
	} `json:"periods_to_fill"`
	Permissions struct {
		CanCheckin bool `json:"can_checkin"`
	} `json:"permissions"`
}

func TestKpiCheckinCreateOnly(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	deps := f.deps()
	deps.Now = func() time.Time { return checkinClock }
	h := f.handler(t, handlers.New(deps), server.Options{})

	div, otherDiv := f.seedDivision(t, f.tenant, "Sales"), f.seedDivision(t, f.tenant, "Finance")
	pic := f.addUser(t, f.tenant, "pic@example.test", "staff")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	outsideStaff := f.addUser(t, f.tenant, "outside@example.test", "staff")
	outsideSup := f.addUser(t, f.tenant, "outsidesup@example.test", "supervisor")
	manager := f.addUser(t, f.tenant, "manager@example.test", "manager")
	f.seedTeam(t, f.tenant, div, "Team", pic, staff)
	f.seedTeam(t, f.tenant, otherDiv, "Other team", outsideStaff)
	f.seedSupervisor(t, f.tenant, div, sup, f.admin)
	f.seedSupervisor(t, f.tenant, otherDiv, outsideSup, f.admin)
	otherTenant := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, otherTenant, "admin@other.test", "admin")

	obj := f.seedObjective(t, f.tenant, div, f.admin, 2027, "Grow")
	kpi := f.seedCheckinKPI(t, f.tenant, div, obj, f.admin, &pic)
	path := "/api/v1/kpis/" + kpi.String()
	picCookie := f.login(t, pic)

	k := jsonOf[kpiToFillJSON](t, do(h, req(http.MethodGet, path, picCookie, "")).Body.Bytes())
	if len(k.PeriodsToFill) != 7 {
		t.Fatalf("periods to fill = %+v", k.PeriodsToFill)
	}
	for i, p := range k.PeriodsToFill {
		if want := time.Date(2027, time.Month(i+1), 1, 0, 0, 0, 0, time.UTC).Format(time.DateOnly); p.Period.Start != want || p.Overdue != (i < 6) {
			t.Fatalf("period %d to fill = %+v", i, p)
		}
	}

	const january = `{"period_start":"2027-01-01","value":10,"create_only":true}`
	stored := func() int {
		return f.countRows(t, f.tenant, `SELECT count(*) FROM kpi_checkins WHERE kpi_id = $1`, kpi)
	}
	for _, c := range []struct {
		name   string
		cookie string
	}{
		{"staff who is not PIC", f.login(t, staff)},
		{"staff of another division", f.login(t, outsideStaff)},
		{"supervisor of another division", f.login(t, outsideSup)},
		{"admin of another tenant", f.loginIn(t, otherTenant, otherAdmin)},
	} {
		if w := do(h, req(http.MethodGet, path, c.cookie, "")); w.Code == http.StatusOK && jsonOf[kpiToFillJSON](t, w.Body.Bytes()).Permissions.CanCheckin {
			t.Errorf("%s: can_checkin is true", c.name)
		}
		if w := do(h, idemReq(http.MethodPost, path+"/checkins", c.cookie, january)); w.Code != http.StatusForbidden && w.Code != http.StatusNotFound {
			t.Errorf("%s: create = %d %s", c.name, w.Code, w.Body)
		}
	}
	if n := stored(); n != 0 {
		t.Fatalf("%d check-ins stored by people who may not fill", n)
	}

	r := idemReq(http.MethodPost, path+"/checkins", picCookie, january)
	key := r.Header.Get("Idempotency-Key")
	w := do(h, r)
	if w.Code != http.StatusCreated {
		t.Fatalf("create = %d %s", w.Code, w.Body)
	}
	first := jsonOf[kpiCheckinJSON](t, w.Body.Bytes())
	r = req(http.MethodPost, path+"/checkins", picCookie, january)
	r.Header.Set("Idempotency-Key", key)
	if w := do(h, r); w.Code != http.StatusCreated || jsonOf[kpiCheckinJSON](t, w.Body.Bytes()).ID != first.ID {
		t.Fatalf("replay = %d %s", w.Code, w.Body)
	}

	audits := func() int {
		return f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'kpi.checkin_upsert' AND entity_id = $1`, kpi)
	}
	for name, user := range map[string]uuid.UUID{"PIC": pic, "supervisor": sup, "manager": manager, "admin": f.admin} {
		w := do(h, idemReq(http.MethodPost, path+"/checkins", f.login(t, user), `{"period_start":"2027-01-01","value":99,"note":"late","create_only":true}`))
		problemOf(t, w, http.StatusConflict, "checkin_exists")
		if n := f.countRows(t, f.tenant, `SELECT count(*) FROM kpi_checkins WHERE kpi_id = $1 AND value = 10 AND version = 1 AND note IS NULL`, kpi); n != 1 || stored() != 1 || audits() != 1 {
			t.Fatalf("%s changed a period that was already filled", name)
		}
	}

	for month, user := range map[string]uuid.UUID{"02": sup, "03": manager, "04": f.admin} {
		if w := do(h, idemReq(http.MethodPost, path+"/checkins", f.login(t, user), `{"period_start":"2027-`+month+`-01","value":20,"create_only":true}`)); w.Code != http.StatusCreated {
			t.Fatalf("create for month %s = %d %s", month, w.Code, w.Body)
		}
	}
	k = jsonOf[kpiToFillJSON](t, do(h, req(http.MethodGet, path, picCookie, "")).Body.Bytes())
	if len(k.PeriodsToFill) != 3 || k.PeriodsToFill[0].Period.Start != "2027-05-01" {
		t.Fatalf("periods to fill after four values = %+v", k.PeriodsToFill)
	}
	problemOf(t, do(h, idemReq(http.MethodPost, "/api/v1/kpis/"+uuid.NewV7().String()+"/checkins", picCookie, january)),
		http.StatusNotFound, httpx.CodeNotFound)
}
