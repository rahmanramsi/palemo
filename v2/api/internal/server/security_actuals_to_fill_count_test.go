package server_test

import (
	"net/http"
	"testing"
	"time"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/server"
)

func TestActualsToFillCountEqualsTheRowsToFill(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	div, otherDiv := f.seedDivision(t, f.tenant, "Sales"), f.seedDivision(t, f.tenant, "Finance")
	pic, second, idle := f.addUser(t, f.tenant, "pic@example.test", "staff"), f.addUser(t, f.tenant, "second@example.test", "staff"),
		f.addUser(t, f.tenant, "idle@example.test", "staff")
	f.seedTeam(t, f.tenant, div, "Team", pic, second, idle)
	admin := f.admin
	last, next := f.seedObjective(t, f.tenant, div, f.admin, 2027, "Last"), f.seedObjective(t, f.tenant, div, f.admin, 2028, "Next")
	elsewhere := f.seedObjective(t, f.tenant, otherDiv, f.admin, 2027, "Elsewhere")
	for _, objective := range []uuid.UUID{last, next} {
		for _, frequency := range []string{"monthly", "quarterly", "yearly"} {
			for _, owner := range []*uuid.UUID{&pic, &admin} {
				kpi := f.seedCheckinKPI(t, f.tenant, div, objective, f.admin, owner)
				f.exec(t, f.tenant, `UPDATE kpis SET frequency = $3 WHERE tenant_id = $1 AND id = $2`, f.tenant, kpi, frequency)
				if frequency == "monthly" {
					f.exec(t, f.tenant, `INSERT INTO kpi_pics (tenant_id, kpi_id, user_id, position) VALUES ($1, $2, $3, 1)`, f.tenant, kpi, second)
				}
			}
		}
	}
	deleted := f.seedCheckinKPI(t, f.tenant, div, last, f.admin, &pic)
	f.exec(t, f.tenant, `UPDATE kpis SET deleted_at = now() WHERE tenant_id = $1 AND id = $2`, f.tenant, deleted)
	fromTasks := f.seedCheckinKPI(t, f.tenant, div, last, f.admin, &pic)
	f.exec(t, f.tenant, `UPDATE kpis SET actual_source = 'tasks_done' WHERE tenant_id = $1 AND id = $2`, f.tenant, fromTasks)
	f.seedCheckinKPI(t, f.tenant, otherDiv, elsewhere, f.admin, &admin)

	cookies := map[string]string{"pic": f.login(t, pic), "second": f.login(t, second), "idle": f.login(t, idle), "admin": f.login(t, admin)}
	want := map[string]map[string]int{
		"2027-12-31T23:59:59+07:00": {"pic": 17, "second": 24, "idle": 0, "admin": 17},
		"2028-01-06T23:59:59+07:00": {"pic": 3, "second": 2, "idle": 0, "admin": 17},
		"2028-01-07T00:00:00+07:00": {"pic": 0, "second": 0, "idle": 0, "admin": 17},
		"2028-02-01T00:00:00+07:00": {"pic": 1, "second": 2, "idle": 0, "admin": 1},
	}
	for at, counts := range want {
		now, err := time.Parse(time.RFC3339, at)
		if err != nil {
			t.Fatal(err)
		}
		deps := f.deps()
		deps.Now = func() time.Time { return now }
		h := f.handler(t, handlers.New(deps), server.Options{})
		for who, n := range counts {
			w := do(h, req(http.MethodGet, "/api/v1/me/kpis/actuals-to-fill-count?division_id="+div.String(), cookies[who], ""))
			if w.Code != http.StatusOK {
				t.Fatalf("%s %s = %d %s", at, who, w.Code, w.Body)
			}
			got := jsonOf[struct {
				Count int `json:"count"`
			}](t, w.Body.Bytes()).Count
			list := do(h, req(http.MethodGet, "/api/v1/kpis?pic_id=me&needs_checkin=true&limit=100&division_id="+div.String(), cookies[who], ""))
			rows := 0
			for _, item := range jsonOf[struct {
				Items []struct {
					Kpi kpiYearCloseJSON `json:"kpi"`
				} `json:"items"`
			}](t, list.Body.Bytes()).Items {
				if item.Kpi.Permissions.CanCheckin {
					rows += len(item.Kpi.PeriodsToFill)
				}
			}
			if got != n || rows != n {
				t.Errorf("%s %s: count %d, rows %d, want %d", at, who, got, rows, n)
			}
		}
	}
}
