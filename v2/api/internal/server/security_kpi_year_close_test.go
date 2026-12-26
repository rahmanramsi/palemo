package server_test

import (
	"net/http"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/progress"
	"github.com/palemo/palemo/v2/api/internal/server"
)

type kpiYearCloseJSON struct {
	kpiToFillJSON
	Periods []struct {
		Period struct {
			Start string `json:"start"`
		} `json:"period"`
		CanCheckin bool `json:"can_checkin"`
	} `json:"periods"`
}

func (k kpiYearCloseJSON) toFill() []string {
	out := []string{}
	for _, p := range k.PeriodsToFill {
		out = append(out, p.Period.Start)
	}
	return out
}

func (k kpiYearCloseJSON) open() []string {
	out := []string{}
	for _, p := range k.Periods {
		if p.CanCheckin {
			out = append(out, p.Period.Start)
		}
	}
	return out
}

func TestLastPeriodOfTheYearStaysOpenThroughJanuarySixth(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	div, otherDiv := f.seedDivision(t, f.tenant, "Sales"), f.seedDivision(t, f.tenant, "Finance")
	users := map[string]uuid.UUID{"admin": f.admin}
	for name, role := range map[string]string{"pic": "staff", "second pic": "staff", "staff": "staff", "supervisor": "supervisor",
		"manager": "manager", "outside supervisor": "supervisor"} {
		users[name] = f.addUser(t, f.tenant, string(name[0])+uuid.NewV7().String()+"@example.test", role)
	}
	f.seedTeam(t, f.tenant, div, "Team", users["pic"], users["second pic"], users["staff"])
	f.seedSupervisor(t, f.tenant, div, users["supervisor"], f.admin)
	f.seedSupervisor(t, f.tenant, otherDiv, users["outside supervisor"], f.admin)
	otherTenant := f.db.SeedTenant(t, "Other")
	cookies := map[string]string{"other tenant admin": f.loginIn(t, otherTenant, f.addUser(t, otherTenant, "a@other.test", "admin"))}
	for name, id := range users {
		cookies[name] = f.login(t, id)
	}
	obj := f.seedObjective(t, f.tenant, div, f.admin, 2027, "Grow")
	pic := users["pic"]

	type window struct {
		at                string
		lastOpen, allOpen bool
	}
	fillers := []string{"pic", "second pic", "supervisor", "manager"}
	outsiders := []string{"staff", "outside supervisor", "other tenant admin"}
	lastPeriod := map[string]string{"monthly": "2027-12-01", "quarterly": "2027-10-01", "yearly": "2027-01-01"}
	for _, day := range []window{
		{"2027-12-31T23:59:59+07:00", true, true},
		{"2028-01-01T00:00:00+07:00", true, false},
		{"2028-01-06T23:59:59+07:00", true, false},
		{"2028-01-07T00:00:00+07:00", false, false},
	} {
		now, err := time.Parse(time.RFC3339, day.at)
		if err != nil {
			t.Fatal(err)
		}
		deps := f.deps()
		deps.Now = func() time.Time { return now }
		h := f.handler(t, handlers.New(deps), server.Options{})
		for frequency, last := range lastPeriod {
			for _, who := range append(append([]string{"admin"}, fillers...), outsiders...) {
				t.Run(day.at+" "+frequency+" "+who, func(t *testing.T) {
					admin, outsider := who == "admin", slices.Contains(outsiders, who)
					lastAllowed := admin || !outsider && day.lastOpen
					earlierAllowed := admin || !outsider && day.allOpen
					kpi := f.seedCheckinKPI(t, f.tenant, div, obj, f.admin, &pic)
					f.exec(t, f.tenant, `UPDATE kpis SET frequency = $3 WHERE tenant_id = $1 AND id = $2`, f.tenant, kpi, frequency)
					f.exec(t, f.tenant, `INSERT INTO kpi_pics (tenant_id, kpi_id, user_id, position) VALUES ($1, $2, $3, 1)`, f.tenant, kpi, users["second pic"])
					path, cookie := "/api/v1/kpis/"+kpi.String(), cookies[who]

					if w := do(h, req(http.MethodGet, path, cookie, "")); w.Code == http.StatusOK {
						k := jsonOf[kpiYearCloseJSON](t, w.Body.Bytes())
						if k.Permissions.CanCheckin != lastAllowed || slices.Contains(k.open(), last) != lastAllowed ||
							(len(k.open()) > 1) != (earlierAllowed && frequency != "yearly") {
							t.Errorf("can_checkin %v, open periods %v", k.Permissions.CanCheckin, k.open())
						}
						want := len(k.Periods)
						switch {
						case admin || day.allOpen:
						case day.lastOpen:
							want = 1
						default:
							want = 0
						}
						if got := k.toFill(); len(got) != want || want > 0 && got[len(got)-1] != last {
							t.Errorf("periods to fill = %v, want %d", got, want)
						}
					}

					refused := func(name string, allowed bool, code int, body string) bool {
						t.Helper()
						if allowed {
							if code >= 300 {
								t.Errorf("%s = %d %s, want success", name, code, body)
							}
							return false
						}
						if code != http.StatusForbidden && code != http.StatusNotFound {
							t.Errorf("%s = %d %s, want refusal", name, code, body)
						}
						return true
					}
					if frequency != "yearly" {
						w := do(h, idemReq(http.MethodPost, path+"/checkins", cookie, `{"period_start":"2027-01-01","value":1}`))
						refused("fill an earlier period", earlierAllowed, w.Code, w.Body.String())
						if !earlierAllowed && !outsider {
							problemOf(t, w, http.StatusForbidden, authz.CodeObjectiveYearClosed)
						}
					}
					w := do(h, idemReq(http.MethodPost, path+"/checkins", cookie, `{"period_start":"`+last+`","value":5}`))
					refused("fill the last period", lastAllowed, w.Code, w.Body.String())
					if !lastAllowed {
						w = do(h, idemReq(http.MethodPost, path+"/checkins", f.cookie, `{"period_start":"`+last+`","value":5}`))
					}
					id := jsonOf[kpiCheckinJSON](t, w.Body.Bytes()).ID
					evidence := path + "/checkins/" + id + "/evidence"
					w = do(h, idemReq(http.MethodPost, evidence, cookie, `{"kind":"url","url":"https://example.test/proof"}`))
					if !refused("add evidence", lastAllowed, w.Code, w.Body.String()) {
						item := jsonOf[struct {
							ID string `json:"id"`
						}](t, w.Body.Bytes())
						w = do(h, req(http.MethodDelete, evidence+"/"+item.ID, cookie, ""))
						refused("remove evidence", true, w.Code, w.Body.String())
					}
					w = do(h, withIfMatch(http.MethodPatch, path+"/checkins/"+id, cookie, `{"value":6}`, "1"))
					refused("correct the last period", lastAllowed, w.Code, w.Body.String())
					version := "1"
					if lastAllowed {
						version = "2"
					}
					w = do(h, withIfMatch(http.MethodDelete, path+"/checkins/"+id, cookie, "", version))
					refused("delete the last period", lastAllowed, w.Code, w.Body.String())
				})
			}
		}

		kpi := f.seedCheckinKPI(t, f.tenant, div, obj, f.admin, &pic)
		w := do(h, withIfMatch(http.MethodPatch, "/api/v1/kpis/"+kpi.String(), cookies["manager"], `{"target":130}`, "1"))
		if day.allOpen {
			mustStatus(t, w, http.StatusOK)
		} else {
			problemOf(t, w, http.StatusForbidden, authz.CodeObjectiveYearClosed)
		}
		checkin := uuid.NewV7()
		f.exec(t, f.tenant, `INSERT INTO kpi_checkins (id, tenant_id, kpi_id, period_start, value, created_by, updated_by)
			VALUES ($1, $2, $3, '2027-11-01', 5, $4, $4)`, checkin, f.tenant, kpi, f.admin)
		november := "/api/v1/kpis/" + kpi.String() + "/checkins/" + checkin.String()
		if !day.allOpen {
			for name, r := range map[string]*http.Request{
				"correct":      withIfMatch(http.MethodPatch, november, cookies["pic"], `{"value":9}`, "1"),
				"delete":       withIfMatch(http.MethodDelete, november, cookies["pic"], "", "1"),
				"add evidence": idemReq(http.MethodPost, november+"/evidence", cookies["pic"], `{"kind":"url","url":"https://example.test/proof"}`),
				"feedback":     idemReq(http.MethodPost, november+"/feedback", cookies["manager"], `{"kind":"evidence_missing"}`),
			} {
				t.Run(day.at+" "+name+" November", func(t *testing.T) {
					problemOf(t, do(h, r), http.StatusForbidden, authz.CodeObjectiveYearClosed)
				})
			}
		}
	}
}

func TestYearCloseUsesTheOrganizationTimeZone(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	div := f.seedDivision(t, f.tenant, "Sales")
	pic := f.addUser(t, f.tenant, "pic@example.test", "staff")
	f.seedTeam(t, f.tenant, div, "Team", pic)
	obj := f.seedObjective(t, f.tenant, div, f.admin, 2027, "Grow")
	jayapuraIsAlreadyJanuarySeventh := time.Date(2028, time.January, 6, 23, 30, 0, 0, progress.Location)
	deps := f.deps()
	deps.Now = func() time.Time { return jayapuraIsAlreadyJanuarySeventh }
	h := f.handler(t, handlers.New(deps), server.Options{})
	for zone, want := range map[string]int{"Asia/Jakarta": http.StatusCreated, "Asia/Jayapura": http.StatusForbidden} {
		f.exec(t, f.tenant, `UPDATE tenants SET timezone = $2 WHERE id = $1`, f.tenant, zone)
		kpi := f.seedCheckinKPI(t, f.tenant, div, obj, f.admin, &pic)
		w := do(h, idemReq(http.MethodPost, "/api/v1/kpis/"+kpi.String()+"/checkins", f.login(t, pic), `{"period_start":"2027-12-01","value":5}`))
		mustStatus(t, w, want)
	}
}

func TestKpiSourceManualIsRefused(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "Sales")
	obj := f.seedObjective(t, f.tenant, div, f.admin, time.Now().Year(), "Grow")
	kpi := f.seedKPI(t, f.tenant, div, obj, f.admin, nil)
	for name, r := range map[string]*http.Request{
		"create": idemReq(http.MethodPost, "/api/v1/objectives/"+obj.String()+"/kpis", f.cookie,
			`{"name":"K","unit":"","direction":"higher_is_better","actual_source":"manual"}`),
		"update": withIfMatch(http.MethodPatch, "/api/v1/kpis/"+kpi.String(), f.cookie, `{"actual_source":"manual"}`, "1"),
	} {
		p := problemOf(t, do(h, r), http.StatusUnprocessableEntity, httpx.CodeValidation)
		if len(p.Errors) != 1 || p.Errors[0].Field != "actual_source" || p.Errors[0].Code != "not_allowed" {
			t.Errorf("%s: errors = %+v", name, p.Errors)
		}
	}
	if w := do(h, withIfMatch(http.MethodPatch, "/api/v1/kpis/"+kpi.String(), f.cookie, `{"actual":5}`, "1")); w.Code < 400 || w.Code >= 500 {
		t.Errorf("writing actual = %d %s", w.Code, w.Body)
	}
}
