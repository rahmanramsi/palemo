package server_test

import (
	"context"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/server"
)

const psYear = 2025

type psWorld struct {
	*fixture
	divA, divB                       uuid.UUID
	objA, objB                       uuid.UUID
	manager, manager2, supA, supB    uuid.UUID
	ann, ben, cyd                    uuid.UUID
	shared, capped, unfilled, elsewh uuid.UUID
}

func (w *psWorld) at(t *testing.T, day string) http.Handler {
	t.Helper()
	now, err := time.Parse(time.RFC3339, day+"T10:00:00+07:00")
	if err != nil {
		t.Fatal(err)
	}
	deps := w.deps()
	deps.Now = func() time.Time { return now }
	return w.handler(t, handlers.New(deps), server.Options{})
}

func (w *psWorld) kpi(t *testing.T, division, objective uuid.UUID, value *float64, pics ...uuid.UUID) uuid.UUID {
	t.Helper()
	id := uuid.NewV7()
	w.exec(t, w.tenant, `INSERT INTO kpis (id, tenant_id, division_id, objective_id, name, baseline, target, actual_source, frequency, aggregation, weight, created_by, created_at)
		VALUES ($1, $2, $3, $4, 'Yearly', 0, 100, 'checkins', 'yearly', 'latest', 100, $5, '2024-12-01T00:00:00+07:00')`, id, w.tenant, division, objective, w.admin)
	for i, pic := range pics {
		w.exec(t, w.tenant, `INSERT INTO kpi_pics (tenant_id, kpi_id, user_id, position) VALUES ($1, $2, $3, $4)`, w.tenant, id, pic, i)
	}
	if value != nil {
		w.actual(t, id, *value)
	}
	return id
}

func (w *psWorld) actual(t *testing.T, kpi uuid.UUID, value float64) {
	t.Helper()
	w.exec(t, w.tenant, `INSERT INTO kpi_checkins (tenant_id, kpi_id, period_start, value, created_by, updated_by) VALUES ($1, $2, make_date($3, 1, 1), $4, $5, $5)
		ON CONFLICT (tenant_id, kpi_id, period_start) DO UPDATE SET value = EXCLUDED.value`, w.tenant, kpi, psYear, value, w.admin)
}

func (w *psWorld) project(t *testing.T, division uuid.UUID, finish, completed string, workers ...uuid.UUID) uuid.UUID {
	t.Helper()
	id := w.seedScoreProject(t, w.tenant, division, w.admin, scoreProject{status: "completed", finish: finish, completed: completed})
	for _, u := range workers {
		w.task(t, division, id, u, "done")
	}
	return id
}

func (w *psWorld) task(t *testing.T, division, project, user uuid.UUID, status string) {
	t.Helper()
	w.exec(t, w.tenant, `INSERT INTO tasks (tenant_id, division_id, project_id, title, assignee_id, status, completed_at, created_by, number)
		VALUES ($1, $2, $3, 'Work', $4, $5::text, CASE WHEN $5::text = 'done' THEN now() END, $6, (('x' || substr(md5(random()::text), 1, 13))::bit(52)::bigint + 1))`, w.tenant, division, project, user, status, w.admin)
}

func pct(v float64) *float64 { return &v }

func newPsWorld(t *testing.T) *psWorld {
	t.Helper()
	f := newFixture(t)
	w := &psWorld{fixture: f}
	user := func(name, role string) uuid.UUID { return f.addUser(t, f.tenant, "ps-"+name+"@example.test", role) }
	w.divA, w.divB = f.seedDivision(t, f.tenant, "Alpha"), f.seedDivision(t, f.tenant, "Beta")
	w.manager, w.manager2 = user("manager", "manager"), user("manager2", "manager")
	w.supA, w.supB, w.ann, w.ben, w.cyd = user("supa", ""), user("supb", ""), user("ann", ""), user("ben", ""), user("cyd", "")
	f.addMember(t, f.tenant, w.divA, w.supA, "supervisor")
	f.addMember(t, f.tenant, w.divB, w.supB, "supervisor")
	for _, u := range []uuid.UUID{w.ann, w.ben, w.cyd} {
		f.addMember(t, f.tenant, w.divA, u, "staff")
	}
	f.addMember(t, f.tenant, w.divB, w.ann, "staff")
	w.objA = f.seedObjective(t, f.tenant, w.divA, f.admin, psYear, "Alpha objective")
	w.objB = f.seedObjective(t, f.tenant, w.divB, f.admin, psYear, "Beta objective")

	w.shared = w.kpi(t, w.divA, w.objA, pct(80), w.ann, w.ben)
	w.capped = w.kpi(t, w.divA, w.objA, pct(130), w.ann)
	w.unfilled = w.kpi(t, w.divA, w.objA, nil, w.ann)
	w.elsewh = w.kpi(t, w.divB, w.objB, pct(60), w.ann)
	followed := w.kpi(t, w.divA, w.objA, pct(1), w.ann)
	f.exec(t, f.tenant, `UPDATE kpis SET tracking_only = true WHERE id = $1`, followed)
	w.kpi(t, w.divA, w.objA, pct(50))

	const done = "2025-06-10T10:00:00+07:00"
	w.project(t, w.divA, "2025-06-30", done, w.ann, w.ben)
	w.project(t, w.divB, "2025-06-30", done, w.ann)
	w.project(t, w.divA, "2025-06-01", done, w.ann)
	extended := w.project(t, w.divA, "2025-05-31", done, w.ann)
	f.exec(t, f.tenant, `UPDATE projects SET finish_date = DATE '2025-09-30' WHERE id = $1`, extended)
	open := w.project(t, w.divA, "2025-06-30", done)
	w.task(t, w.divA, open, w.ann, "in_progress")
	for range 5 {
		w.project(t, w.divA, "2025-06-30", done, w.ben)
	}
	w.project(t, w.divA, "2025-06-30", done, w.cyd)
	return w
}

func psPath(user uuid.UUID, rest string) string {
	return "/api/v1/people/" + user.String() + "/score" + rest
}

func psGet(t *testing.T, h http.Handler, cookie string, user uuid.UUID) gen.PersonalScore {
	t.Helper()
	rw := do(h, req(http.MethodGet, psPath(user, "?year="+strconv.Itoa(psYear)), cookie, ""))
	mustStatus(t, rw, http.StatusOK)
	return jsonOf[gen.PersonalScore](t, rw.Body.Bytes())
}

func psSetBody(p gen.PersonalScore, extra string) string {
	calc := ""
	if v, err := p.IfSet.Get(); err == nil {
		calc = v.Calculation
	}
	return fmt.Sprintf(`{"year":%d,"calculation":%q%s}`, psYear, calc, extra)
}

func wantNumber(t *testing.T, what string, got interface{ Get() (float64, error) }, want *float64) {
	t.Helper()
	v, err := got.Get()
	switch {
	case want == nil && err == nil:
		t.Errorf("%s = %v, want none", what, v)
	case want != nil && (err != nil || v != *want):
		t.Errorf("%s = %v (%v), want %v", what, v, err, *want)
	}
}

func TestPersonalScoreHandCalculated(t *testing.T) {
	t.Parallel()
	w := newPsWorld(t)
	mgr := w.login(t, w.manager)
	for _, c := range []struct {
		name, day       string
		user            uuid.UUID
		average, score  *float64
		points          float64
		missing, kpis   int32
		projects        int
		ifSet           *float64
		ifSetUnfilledAt int32
	}{
		{name: "after the entry deadline an unfilled KPI is 0: (80+100+0+60)/4 and 2 on-time projects", day: "2026-01-07",
			user: w.ann, average: pct(60), score: pct(70), points: 10, missing: 1, kpis: 4, projects: 4, ifSet: pct(70), ifSetUnfilledAt: 1},
		{name: "on the last entry day an unfilled KPI is still left out: (80+100+60)/3", day: "2026-01-06",
			user: w.ann, average: pct(80), score: pct(90), points: 10, missing: 1, kpis: 4, projects: 4, ifSet: pct(70), ifSetUnfilledAt: 1},
		{name: "in November nothing can be set", day: "2025-11-30",
			user: w.ann, average: pct(80), score: pct(90), points: 10, missing: 0, kpis: 4, projects: 4},
		{name: "in December setting counts an unfilled KPI as 0", day: "2025-12-01",
			user: w.ann, average: pct(80), score: pct(90), points: 10, missing: 0, kpis: 4, projects: 4, ifSet: pct(70), ifSetUnfilledAt: 1},
		{name: "a shared KPI counts in full and six on-time projects stop at 20", day: "2026-01-10",
			user: w.ben, average: pct(80), score: pct(100), points: 20, kpis: 1, projects: 6, ifSet: pct(100)},
		{name: "without scored KPIs there is no score", day: "2026-01-10",
			user: w.cyd, points: 5, projects: 1},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			h := w.at(t, c.day)
			p := psGet(t, h, mgr, c.user)
			wantNumber(t, "kpi_average", p.KpiAverage, c.average)
			wantNumber(t, "score", p.Score, c.score)
			wantNumber(t, "calculated_score", p.CalculatedScore, c.score)
			if p.ProjectPoints != c.points || p.MissingPeriods != c.missing || len(p.Kpis) != int(c.kpis) || len(p.Projects) != c.projects {
				t.Errorf("points %v missing %d kpis %d projects %d, want %v %d %d %d",
					p.ProjectPoints, p.MissingPeriods, len(p.Kpis), len(p.Projects), c.points, c.missing, c.kpis, c.projects)
			}
			preview, err := p.IfSet.Get()
			if (err == nil) != (c.ifSet != nil) {
				t.Fatalf("if_set present = %v, want %v", err == nil, c.ifSet != nil)
			}
			if c.ifSet != nil {
				wantNumber(t, "if_set.score", preview.Score, c.ifSet)
				if preview.UnfilledKpiCount != c.ifSetUnfilledAt {
					t.Errorf("if_set.unfilled_kpi_count = %d, want %d", preview.UnfilledKpiCount, c.ifSetUnfilledAt)
				}
			}
		})
	}
}

func TestPersonalScoreAccess(t *testing.T) {
	t.Parallel()
	w := newPsWorld(t)
	h := w.at(t, "2026-01-10")
	removed := w.addUser(t, w.tenant, "ps-removed@example.test", "")
	w.addMember(t, w.tenant, w.divA, removed, "staff")
	w.kpi(t, w.divA, w.objA, pct(40), removed)
	otherTenant := w.db.SeedTenant(t, "Other")
	foreign := w.addUser(t, otherTenant, "ps-foreign@example.test", "admin")
	cookies := map[string]string{"admin": w.cookie, "manager": w.login(t, w.manager), "supervisor A": w.login(t, w.supA),
		"supervisor B": w.login(t, w.supB), "ann": w.login(t, w.ann), "ben": w.login(t, w.ben), "removed": w.login(t, removed),
		"foreign admin": w.loginIn(t, otherTenant, foreign)}
	w.exec(t, w.tenant, `DELETE FROM division_members WHERE tenant_id = $1 AND user_id = $2`, w.tenant, removed)

	status := func(who, method, path, body string) int {
		if method == http.MethodGet {
			return do(h, req(method, path, cookies[who], "")).Code
		}
		return do(h, dsIdem(method, path, cookies[who], body)).Code
	}
	year := "?year=" + strconv.Itoa(psYear)
	for _, c := range []struct {
		who  string
		user uuid.UUID
		want int
	}{
		{"admin", w.ann, 200}, {"manager", w.ann, 200}, {"supervisor A", w.ann, 200}, {"supervisor B", w.ann, 200}, {"ann", w.ann, 200},
		{"ben", w.ann, 404}, {"foreign admin", w.ann, 404}, {"removed", w.ann, 404},
		{"supervisor A", w.ben, 200}, {"supervisor B", w.ben, 404}, {"ann", w.ben, 404},
		{"admin", removed, 200}, {"manager", removed, 200}, {"removed", removed, 200}, {"supervisor A", removed, 404},
		{"ben", uuid.NewV7(), 404}, {"admin", uuid.NewV7(), 404},
	} {
		if got := status(c.who, http.MethodGet, psPath(c.user, year), ""); got != c.want {
			t.Errorf("%s reads %s = %d, want %d", c.who, c.user, got, c.want)
		}
	}
	for _, page := range []string{"/people", ""} {
		for who, want := range map[string]int{"admin": 200, "manager": 200, "supervisor A": 200, "supervisor B": 404, "ann": 403, "ben": 403,
			"removed": 404, "foreign admin": 404} {
			if got := status(who, http.MethodGet, "/api/v1/dashboard/divisions/"+w.divA.String()+page+year, ""); got != want {
				t.Errorf("%s reads division%s = %d, want %d", who, page, got, want)
			}
		}
	}
	body := `{"year":2025,"calculation":"` + strings.Repeat("0", 64) + `"}`
	unlock := `{"year":2025,"reason":"r"}`
	for _, c := range []struct {
		who       string
		user      uuid.UUID
		set, undo int
	}{
		{"ann", w.ann, 403, 403}, {"ann", w.ben, 403, 403}, {"supervisor A", w.ann, 403, 403}, {"supervisor A", w.supA, 403, 403},
		{"manager", w.manager, 403, 403}, {"admin", w.admin, 403, 403}, {"foreign admin", w.ann, 404, 404},
		{"manager", w.ann, 409, 409}, {"admin", w.ann, 409, 409},
	} {
		if got := status(c.who, http.MethodPost, psPath(c.user, "/set"), body); got != c.set {
			t.Errorf("%s sets = %d, want %d", c.who, got, c.set)
		}
		if got := status(c.who, http.MethodPost, psPath(c.user, "/unlock"), unlock); got != c.undo {
			t.Errorf("%s unlocks = %d, want %d", c.who, got, c.undo)
		}
	}
	problemOf(t, do(h, dsIdem(http.MethodPost, psPath(w.manager, "/set"), cookies["manager"], body)), http.StatusForbidden, "own_score_forbidden")
	check := func(d uuid.UUID) string { return `{"year":2025,"division_id":"` + d.String() + `","note":"Seen"}` }
	for _, c := range []struct {
		who      string
		user     uuid.UUID
		division uuid.UUID
		want     int
	}{
		{"supervisor A", w.ann, w.divA, 200}, {"supervisor A", w.ann, w.divB, 404}, {"supervisor B", w.ben, w.divB, 404},
		{"supervisor A", w.supA, w.divA, 403}, {"supervisor A", removed, w.divA, 404}, {"manager", w.ann, w.divA, 403},
		{"ann", w.ann, w.divA, 403}, {"ben", w.ann, w.divA, 403}, {"foreign admin", w.ann, w.divA, 404},
	} {
		if got := status(c.who, http.MethodPost, psPath(c.user, "/check"), check(c.division)); got != c.want {
			t.Errorf("%s checks %s = %d, want %d", c.who, c.user, got, c.want)
		}
	}

	seenByA := psGet(t, h, cookies["supervisor A"], w.ann)
	for _, k := range seenByA.Kpis {
		if k.Division.Id != w.divA {
			t.Errorf("supervisor A sees KPI of division %s", k.Division.Name)
		}
	}
	for _, p := range seenByA.Projects {
		if p.Division.Id != w.divA {
			t.Errorf("supervisor A sees project of division %s", p.Division.Name)
		}
	}
	rest, err := seenByA.OtherDivisions.Get()
	if err != nil || rest.KpiCount != 1 || rest.ProjectCount != 1 || rest.ProjectsOnTime != 1 {
		t.Errorf("other divisions = %+v (%v)", rest, err)
	}
	wantNumber(t, "other divisions average", rest.KpiAverage, pct(60))
	wantNumber(t, "score for supervisor A", seenByA.Score, pct(70))
	if len(seenByA.Checks) != 1 || len(psGet(t, h, cookies["supervisor B"], w.ann).Checks) != 0 || len(psGet(t, h, cookies["ann"], w.ann).Checks) != 1 {
		t.Error("the note of supervisor A must reach supervisor A and the person, not supervisor B")
	}

	people := func(who string) map[uuid.UUID]gen.PersonalScoreRow {
		rw := do(h, req(http.MethodGet, "/api/v1/dashboard/divisions/"+w.divA.String()+"/people"+year, cookies[who], ""))
		mustStatus(t, rw, http.StatusOK)
		l := jsonOf[gen.PersonalScoreList](t, rw.Body.Bytes())
		if l.KpisWithoutPic != 1 {
			t.Errorf("%s: kpis_without_pic = %d, want 1", who, l.KpisWithoutPic)
		}
		out := map[uuid.UUID]gen.PersonalScoreRow{}
		for _, r := range l.Items {
			out[r.Person.Id] = r
		}
		return out
	}
	if _, ok := people("supervisor A")[removed]; ok {
		t.Error("supervisor A still sees the removed member")
	}
	forManager := people("manager")
	if _, ok := forManager[removed]; !ok {
		t.Error("the manager does not see the removed member who still has a KPI")
	}
	wantNumber(t, "Ann in the list", forManager[w.ann].Score, pct(70))
	wantNumber(t, "Cyd in the list", forManager[w.cyd].Score, nil)

	rw := do(h, req(http.MethodGet, "/api/v1/kpis?division_id="+w.divA.String()+"&year=2025&without_pic=true", cookies["manager"], ""))
	mustStatus(t, rw, http.StatusOK)
	if n := strings.Count(rw.Body.String(), `"objective_id"`); n != 1 {
		t.Errorf("KPIs without PIC = %d, want 1: %s", n, rw.Body)
	}
}

func TestPersonalScoreSetAndUnlock(t *testing.T) {
	t.Parallel()
	w := newPsWorld(t)
	h, mgr, mgr2 := w.at(t, "2026-01-10"), w.login(t, w.manager), w.login(t, w.manager2)
	set := func(cookie string, user uuid.UUID, body string) *http.Request {
		return dsIdem(http.MethodPost, psPath(user, "/set"), cookie, body)
	}
	unlock := func(cookie string, body string) *http.Request {
		return dsIdem(http.MethodPost, psPath(w.ann, "/unlock"), cookie, body)
	}

	early := w.at(t, "2025-11-30")
	problemOf(t, do(early, set(mgr, w.ann, `{"year":2025,"calculation":"`+strings.Repeat("0", 64)+`"}`)), http.StatusConflict, "personal_score_not_open")
	problemOf(t, do(h, set(mgr, w.cyd, `{"year":2025,"calculation":"`+strings.Repeat("0", 64)+`"}`)), http.StatusConflict, "personal_score_no_kpis")

	opened := psGet(t, h, mgr, w.ann)
	for name, extra := range map[string]string{
		"no reason": `,"final_score":75`, "blank reason": `,"final_score":75,"reason":"  "`, "above 120": `,"final_score":120.1,"reason":"r"`,
		"below 0": `,"final_score":-1,"reason":"r"`, "two decimals": `,"final_score":75.25,"reason":"r"`, "reason without score": `,"reason":"r"`,
	} {
		if rw := do(h, set(mgr, w.ann, psSetBody(opened, extra))); rw.Code != http.StatusUnprocessableEntity && rw.Code != http.StatusBadRequest {
			t.Errorf("%s = %d %s", name, rw.Code, rw.Body)
		}
	}

	w.actual(t, w.shared, 40)
	problemOf(t, do(h, set(mgr, w.ann, psSetBody(opened, ""))), http.StatusConflict, "personal_score_changed")
	opened = psGet(t, h, mgr, w.ann)
	wantNumber(t, "score after the change", opened.Score, pct(60))

	first := set(mgr, w.ann, psSetBody(opened, ""))
	key := first.Header.Get("Idempotency-Key")
	mustStatus(t, do(h, first), http.StatusOK)
	again := set(mgr, w.ann, psSetBody(opened, ""))
	again.Header.Set("Idempotency-Key", key)
	mustStatus(t, do(h, again), http.StatusOK)
	if n := w.countRows(t, w.tenant, `SELECT count(*) FROM personal_scores`); n != 1 {
		t.Fatalf("stored scores = %d, want 1", n)
	}
	problemOf(t, do(h, set(mgr2, w.ann, psSetBody(opened, ""))), http.StatusConflict, "personal_score_locked")
	problemOf(t, do(h, dsIdem(http.MethodPost, psPath(w.ann, "/check"), w.login(t, w.supA), `{"year":2025,"division_id":"`+w.divA.String()+`"}`)),
		http.StatusConflict, "personal_score_locked")

	before := psGet(t, h, mgr, w.ann)
	w.actual(t, w.shared, 5)
	w.exec(t, w.tenant, `UPDATE kpis SET name = 'Renamed' WHERE id = $1`, w.shared)
	w.exec(t, w.tenant, `DELETE FROM kpi_pics WHERE kpi_id = $1`, w.capped)
	w.exec(t, w.tenant, `UPDATE projects SET deleted_at = now() WHERE tenant_id = $1`, w.tenant)
	after := psGet(t, h, mgr, w.ann)
	wantNumber(t, "locked score", after.Score, pct(60))
	if len(after.Kpis) != 4 || len(after.Projects) != 4 || fmt.Sprint(before.Kpis) != fmt.Sprint(after.Kpis) {
		t.Errorf("the stored copy changed: %+v", after.Kpis)
	}
	rows := do(h, req(http.MethodGet, "/api/v1/dashboard/divisions/"+w.divA.String()+"/people?year=2025", mgr, ""))
	for _, r := range jsonOf[gen.PersonalScoreList](t, rows.Body.Bytes()).Items {
		if r.Person.Id == w.ann {
			wantNumber(t, "locked score in the list", r.Score, pct(60))
		}
	}

	if rw := do(h, unlock(mgr, `{"year":2025,"reason":" "}`)); rw.Code != http.StatusUnprocessableEntity && rw.Code != http.StatusBadRequest {
		t.Errorf("unlock without a reason = %d %s", rw.Code, rw.Body)
	}
	mustStatus(t, do(h, unlock(mgr2, `{"year":2025,"reason":"Wrong actual"}`)), http.StatusOK)
	problemOf(t, do(h, unlock(mgr2, `{"year":2025,"reason":"Twice"}`)), http.StatusConflict, "personal_score_not_set")

	reopened := psGet(t, h, mgr, w.ann)
	wantNumber(t, "recalculated: (5+0+60)/3", reopened.KpiAverage, pct(21.7))
	mustStatus(t, do(h, set(w.cookie, w.ann, psSetBody(reopened, `,"final_score":35.5,"reason":"Covered for a colleague"`))), http.StatusOK)
	own := psGet(t, h, w.login(t, w.ann), w.ann)
	wantNumber(t, "adjusted", own.Score, pct(35.5))
	wantNumber(t, "calculated beside it", own.CalculatedScore, pct(21.7))
	if reason, err := own.AdjustmentReason.Get(); err != nil || reason != "Covered for a colleague" {
		t.Errorf("adjustment reason = %q (%v)", reason, err)
	}
	if own.Permissions.CanUnlock || !psGet(t, h, mgr, w.ann).Permissions.CanUnlock || !psGet(t, h, w.cookie, w.ann).Permissions.CanUnlock {
		t.Error("admin and manager can unlock, the person cannot")
	}
	mustStatus(t, do(h, unlock(w.cookie, `{"year":2025,"reason":"Admin unlock"}`)), http.StatusOK)

	for action, want := range map[string]int{"personal_score.set": 2, "personal_score.unlock": 2} {
		if n := w.countRows(t, w.tenant, `SELECT count(*) FROM audit_events WHERE action = $1 AND actor_id IS NOT NULL AND request_id IS NOT NULL`, action); n != want {
			t.Errorf("%s audited %d times, want %d", action, n, want)
		}
	}
}

func TestPersonalScoreStoredCopyIsImmutableInTheDatabase(t *testing.T) {
	t.Parallel()
	w := newPsWorld(t)
	h, mgr := w.at(t, "2026-01-10"), w.login(t, w.manager)
	mustStatus(t, do(h, dsIdem(http.MethodPost, psPath(w.ann, "/set"), mgr, psSetBody(psGet(t, h, mgr, w.ann), ""))), http.StatusOK)
	for _, sql := range []string{
		`UPDATE personal_scores SET final_score = 120`, `DELETE FROM personal_scores`,
		`UPDATE personal_score_kpis SET counted = 100`, `DELETE FROM personal_score_kpis`,
		`UPDATE personal_score_projects SET on_time = true`, `DELETE FROM personal_score_projects`,
	} {
		err := pgx.BeginFunc(context.Background(), w.db.App, func(tx pgx.Tx) error {
			if _, err := tx.Exec(context.Background(), `SELECT set_config('app.tenant_id', $1, true)`, w.tenant.String()); err != nil {
				return err
			}
			_, err := tx.Exec(context.Background(), sql)
			return err
		})
		if err == nil || !strings.Contains(err.Error(), "42501") {
			t.Errorf("%s: err = %v, want permission denied", sql, err)
		}
	}
}

type countingTracer struct{ n atomic.Int64 }

func (c *countingTracer) TraceQueryStart(ctx context.Context, _ *pgx.Conn, _ pgx.TraceQueryStartData) context.Context {
	c.n.Add(1)
	return ctx
}

func (c *countingTracer) TraceQueryEnd(context.Context, *pgx.Conn, pgx.TraceQueryEndData) {}

func TestPersonalScoreListDoesNotQueryPerPerson(t *testing.T) {
	t.Parallel()
	w := newPsWorld(t)
	tracer := &countingTracer{}
	cfg := w.db.App.Config()
	cfg.ConnConfig.Tracer = tracer
	pool, err := pgxpool.NewWithConfig(context.Background(), cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	deps := w.deps()
	deps.Pool = pool
	deps.Now = func() time.Time { return time.Date(2026, 1, 10, 3, 0, 0, 0, time.UTC) }
	h, mgr := w.handler(t, handlers.New(deps), server.Options{}), w.login(t, w.manager)
	count := func(page string) int64 {
		path := "/api/v1/dashboard/divisions/" + w.divA.String() + page + "?year=2025"
		mustStatus(t, do(h, req(http.MethodGet, path, mgr, "")), http.StatusOK)
		start := tracer.n.Load()
		mustStatus(t, do(h, req(http.MethodGet, path, mgr, "")), http.StatusOK)
		return tracer.n.Load() - start
	}
	few := map[string]int64{"/people": count("/people"), "": count("")}
	for i := range 12 {
		u := w.addUser(t, w.tenant, fmt.Sprintf("ps-extra%d@example.test", i), "")
		w.addMember(t, w.tenant, w.divA, u, "staff")
		w.kpi(t, w.divA, w.objA, pct(50), u)
	}
	for page, before := range few {
		if after := count(page); after != before || before == 0 {
			t.Errorf("division%s: %d queries for few people, %d for many", page, before, after)
		}
	}
}

func TestDivisionDashboardIsTheYearReport(t *testing.T) {
	t.Parallel()
	w := newPsWorld(t)
	mgr := w.login(t, w.manager)
	monthly := uuid.NewV7()
	w.exec(t, w.tenant, `INSERT INTO kpis (id, tenant_id, division_id, objective_id, name, baseline, target, actual_source, frequency, aggregation, weight, created_by)
		VALUES ($1, $2, $3, $4, 'Monthly', 0, 1200, 'checkins', 'monthly', 'sum', 100, $5)`, monthly, w.tenant, w.divA, w.objA, w.admin)
	for month := range 5 {
		w.exec(t, w.tenant, `INSERT INTO kpi_checkins (tenant_id, kpi_id, period_start, value, created_by, updated_by) VALUES ($1, $2, make_date($3, $4, 1), 90, $5, $5)`,
			w.tenant, monthly, psYear, month+1, w.admin)
	}
	for _, c := range []struct {
		day               string
		last              int
		april, aprilByNow float64
	}{{"2026-01-10", 12, 30, 33.3}, {"2025-06-10", 6, 30, 33.3}} {
		h := w.at(t, c.day)
		rw := do(h, req(http.MethodGet, "/api/v1/dashboard/divisions/"+w.divA.String()+"?year=2025", mgr, ""))
		mustStatus(t, rw, http.StatusOK)
		d := jsonOf[gen.DashboardDivision](t, rw.Body.Bytes())
		page, err := d.ObjectiveAchievement.Get()
		if err != nil {
			t.Fatal(err)
		}
		for i, m := range d.Months {
			if _, err := m.Achievement.Get(); (err == nil) != (i < c.last) {
				t.Errorf("%s: month %d has an achievement = %v, want until month %d", c.day, i+1, err == nil, c.last)
			}
		}
		wantNumber(t, c.day+" last point equals the page", d.Months[c.last-1].Achievement, &page)
		wantNumber(t, c.day+" April: 360 of 1200", d.Months[3].Achievement, &c.april)
		wantNumber(t, c.day+" April expected: 4 of 12", d.Months[3].Expected, &c.aprilByNow)
		wantNumber(t, c.day+" December expected", d.Months[11].Expected, pct(100))
		if len(d.YearObjectives) != 1 || len(d.YearObjectives[0].Kpis) != 6 {
			t.Fatalf("%s: objectives = %+v", c.day, d.YearObjectives)
		}
		wantNumber(t, c.day+" the objective equals the division with one objective", d.YearObjectives[0].Achievement, &page)
		if int(d.ProjectsCounted) != len(d.YearProjects) {
			t.Errorf("%s: %d projects listed, %d counted", c.day, len(d.YearProjects), d.ProjectsCounted)
		}
	}
}
