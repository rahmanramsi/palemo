package server_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
)

func (w *psWorld) people(t *testing.T, h http.Handler, cookie string, division uuid.UUID) map[uuid.UUID]gen.PersonalScoreRow {
	t.Helper()
	rw := do(h, req(http.MethodGet, "/api/v1/dashboard/divisions/"+division.String()+"/people?year=2025", cookie, ""))
	mustStatus(t, rw, http.StatusOK)
	out := map[uuid.UUID]gen.PersonalScoreRow{}
	for _, r := range jsonOf[gen.PersonalScoreList](t, rw.Body.Bytes()).Items {
		if _, twice := out[r.Person.Id]; twice {
			t.Errorf("person %s is listed twice", r.Person.Id)
		}
		out[r.Person.Id] = r
	}
	return out
}

func (w *psWorld) setPICs(t *testing.T, h http.Handler, kpi uuid.UUID, pics ...uuid.UUID) {
	t.Helper()
	ids := make([]string, 0, len(pics))
	for _, p := range pics {
		ids = append(ids, `"`+p.String()+`"`)
	}
	mustStatus(t, do(h, dsMatch(http.MethodPatch, "/api/v1/kpis/"+kpi.String(), w.cookie,
		`{"pic_ids":[`+strings.Join(ids, ",")+`]}`, w.dsVer(t, "kpis", kpi))), http.StatusOK)
}

func TestPersonalScoreKeepsKPIsOfRemovedMembers(t *testing.T) {
	t.Parallel()
	w := newPsWorld(t)
	h := w.at(t, "2026-01-10")
	otherTenant := w.db.SeedTenant(t, "Other")
	foreign := w.loginIn(t, otherTenant, w.addUser(t, otherTenant, "ps-foreign2@example.test", "admin"))
	mgr, supA, supB, ann, ben := w.login(t, w.manager), w.login(t, w.supA), w.login(t, w.supB), w.login(t, w.ann), w.login(t, w.ben)
	primary := w.kpi(t, w.divA, w.objA, pct(40))
	w.setPICs(t, h, primary, w.ben, w.cyd)
	member := "/api/v1/divisions/" + w.divA.String() + "/members/" + w.ben.String()

	wantNumber(t, "before: (80+40)/2", psGet(t, h, mgr, w.ben).KpiAverage, pct(60))
	divisionBefore := do(h, req(http.MethodGet, "/api/v1/dashboard/divisions/"+w.divA.String()+"?year=2025", mgr, "")).Body.String()
	mustStatus(t, do(h, req(http.MethodDelete, member, supA, "")), http.StatusNoContent)

	for who, cookie := range map[string]string{"manager": mgr, "supervisor A": supA} {
		p := psGet(t, h, cookie, w.ben)
		wantNumber(t, who+" after the removal", p.KpiAverage, pct(60))
		for _, k := range p.Kpis {
			if !k.CanOpen {
				t.Errorf("%s cannot open KPI %s", who, k.Name)
			}
		}
		row, listed := w.people(t, h, cookie, w.divA)[w.ben]
		if !listed {
			t.Fatalf("%s does not see the removed member in the list", who)
		}
		wantNumber(t, who+" in the list", row.KpiAverage, pct(60))
	}
	own := psGet(t, h, ben, w.ben)
	wantNumber(t, "own page", own.KpiAverage, pct(60))
	for _, k := range own.Kpis {
		if k.CanOpen {
			t.Error("the removed member is offered a KPI they may no longer open")
		}
	}
	for who, cookie := range map[string]string{"supervisor B": supB, "ann": ann, "foreign admin": foreign} {
		if got := do(h, req(http.MethodGet, psPath(w.ben, "?year=2025"), cookie, "")).Code; got != http.StatusNotFound {
			t.Errorf("%s reads the removed member = %d, want 404", who, got)
		}
	}
	if got := do(h, req(http.MethodGet, psPath(w.ben, "?year=2024"), supA, "")).Code; got != http.StatusNotFound {
		t.Errorf("supervisor A reads a year without KPIs of the removed member = %d, want 404", got)
	}
	mustStatus(t, do(h, dsIdem(http.MethodPost, psPath(w.ben, "/check"), supA, `{"year":2025,"division_id":"`+w.divA.String()+`","note":"Left in May"}`)), http.StatusOK)

	if n := w.countRows(t, w.tenant, `SELECT count(*) FROM kpi_pics WHERE user_id = $1`, w.ben); n != 0 {
		t.Errorf("the removed member is still PIC of %d KPIs", n)
	}
	if n := w.countRows(t, w.tenant, `SELECT count(*) FROM kpi_former_pics WHERE user_id = $1 AND removed_by = $2`, w.ben, w.supA); n != 2 {
		t.Errorf("former PIC rows = %d, want 2", n)
	}
	ownKPIs := req(http.MethodGet, "/api/v1/kpis?pic_id=me&year=2025&division_id="+w.divA.String(), ben, "")
	mustStatus(t, do(h, ownKPIs), http.StatusNotFound)
	divisionAfter := do(h, req(http.MethodGet, "/api/v1/dashboard/divisions/"+w.divA.String()+"?year=2025", mgr, "")).Body.String()
	if divisionBefore != divisionAfter {
		t.Error("the removal changed the division page")
	}

	w.actual(t, primary, 60)
	wantNumber(t, "a later result counts", psGet(t, h, mgr, w.ben).KpiAverage, pct(70))
	wantNumber(t, "during the year too", psGet(t, w.at(t, "2025-10-10"), mgr, w.ben).KpiAverage, pct(70))

	w.addMember(t, w.tenant, w.divA, w.ben, "staff")
	back := psGet(t, h, mgr, w.ben)
	wantNumber(t, "back in the division", back.KpiAverage, pct(70))
	rw := do(h, ownKPIs)
	mustStatus(t, rw, http.StatusOK)
	if strings.Contains(rw.Body.String(), `"objective_id"`) {
		t.Errorf("a returning member is PIC again without being chosen: %s", rw.Body)
	}
	w.setPICs(t, h, primary, w.cyd, w.ben)
	back = psGet(t, h, mgr, w.ben)
	wantNumber(t, "PIC again counts once", back.KpiAverage, pct(70))
	if len(back.Kpis) != 2 {
		t.Errorf("KPIs after coming back = %d, want 2", len(back.Kpis))
	}
	w.setPICs(t, h, primary, w.cyd)
	wantNumber(t, "a deliberate change of PIC drops the KPI", psGet(t, h, mgr, w.ben).KpiAverage, pct(80))
	if n := w.countRows(t, w.tenant, `SELECT count(*) FROM kpi_former_pics WHERE user_id = $1`, w.ben); n != 1 {
		t.Errorf("former PIC rows after coming back = %d, want 1", n)
	}
}

func TestFormerPICsAreIsolatedPerTenant(t *testing.T) {
	t.Parallel()
	w := newPsWorld(t)
	w.exec(t, w.tenant, `INSERT INTO kpi_former_pics (tenant_id, kpi_id, user_id) VALUES ($1, $2, $3)`, w.tenant, w.elsewh, w.ben)
	other := w.db.SeedTenant(t, "Other")
	inOther := func(sql string, args ...any) (n int64, err error) {
		err = pgx.BeginFunc(t.Context(), w.db.App, func(tx pgx.Tx) error {
			if _, err := tx.Exec(t.Context(), `SELECT set_config('app.tenant_id', $1, true)`, other.String()); err != nil {
				return err
			}
			tag, err := tx.Exec(t.Context(), sql, args...)
			n = tag.RowsAffected()
			return err
		})
		return n, err
	}
	for _, sql := range []string{`SELECT 1 FROM kpi_former_pics`, `DELETE FROM kpi_former_pics`} {
		if n, err := inOther(sql); n != 0 || err != nil {
			t.Errorf("%s from another tenant: %d rows, %v", sql, n, err)
		}
	}
	if _, err := inOther(`INSERT INTO kpi_former_pics (tenant_id, kpi_id, user_id) VALUES ($1, $2, $3)`, w.tenant, w.shared, w.cyd); err == nil {
		t.Error("another tenant wrote a former PIC")
	}
}

func TestPersonalScoreCountsUnfilledPeriodsAsZero(t *testing.T) {
	t.Parallel()
	w := newPsWorld(t)
	mgr := w.login(t, w.manager)
	monthly := func(aggregation string, months int) uuid.UUID {
		id := uuid.NewV7()
		w.exec(t, w.tenant, `INSERT INTO kpis (id, tenant_id, division_id, objective_id, name, baseline, target, actual_source, frequency, aggregation, weight, created_by, created_at)
			VALUES ($1, $2, $3, $4, $5::text, 0, 100, 'checkins', 'monthly', $5::text, 100, $6, '2024-12-01T00:00:00+07:00')`, id, w.tenant, w.divA, w.objA, aggregation, w.admin)
		w.exec(t, w.tenant, `INSERT INTO kpi_pics (tenant_id, kpi_id, user_id) VALUES ($1, $2, $3)`, w.tenant, id, w.cyd)
		w.exec(t, w.tenant, `INSERT INTO kpi_checkins (tenant_id, kpi_id, period_start, value, created_by, updated_by)
			SELECT $1, $2, make_date(2025, m, 1), 90, $3, $3 FROM generate_series(1, $4::int) m`, w.tenant, id, w.admin, months)
		return id
	}
	average, latest := monthly("average", 8), monthly("latest", 11)
	kpiPage := func(h http.Handler, id uuid.UUID) string {
		rw := do(h, req(http.MethodGet, "/api/v1/kpis/"+id.String(), mgr, ""))
		mustStatus(t, rw, http.StatusOK)
		k := jsonOf[gen.Kpi](t, rw.Body.Bytes())
		return string(must(k.Achievement.MarshalJSON()))
	}
	for _, c := range []struct {
		day                  string
		average, ifSet       *float64
		zeroRows, zeroPreset int32
	}{
		{"2025-12-10", pct(90), pct(77.7), 0, 3},
		{"2026-01-06", pct(77.7), pct(30), 3, 5},
		{"2026-01-07", pct(30), pct(30), 5, 5},
	} {
		h := w.at(t, c.day)
		p := psGet(t, h, mgr, w.cyd)
		wantNumber(t, c.day+" average", p.KpiAverage, c.average)
		var zero int32
		for _, k := range p.Kpis {
			zero += k.ZeroPeriods
			wantNumber(t, c.day+" achievement on the row", k.Achievement, pct(90))
		}
		if zero != c.zeroRows {
			t.Errorf("%s: zero periods = %d, want %d", c.day, zero, c.zeroRows)
		}
		preview, err := p.IfSet.Get()
		if err != nil {
			t.Fatal(err)
		}
		wantNumber(t, c.day+" if set", preview.KpiAverage, c.ifSet)
		if preview.ZeroPeriodCount != c.zeroPreset {
			t.Errorf("%s: preview counts %d periods as 0, want %d", c.day, preview.ZeroPeriodCount, c.zeroPreset)
		}
		for _, id := range []uuid.UUID{average, latest} {
			if got := kpiPage(h, id); got != "90" {
				t.Errorf("%s: the KPI page shows %s, want 90", c.day, got)
			}
		}
	}
	h := w.at(t, "2025-12-10")
	mustStatus(t, do(h, dsIdem(http.MethodPost, psPath(w.cyd, "/set"), mgr, psSetBody(psGet(t, h, mgr, w.cyd), ""))), http.StatusOK)
	locked := psGet(t, h, mgr, w.cyd)
	wantNumber(t, "set average", locked.KpiAverage, pct(77.7))
	for _, k := range locked.Kpis {
		if want := map[uuid.UUID]int32{average: 3, latest: 0}[k.Id]; k.ZeroPeriods != want {
			t.Errorf("set copy of %s keeps %d zero periods, want %d", k.Name, k.ZeroPeriods, want)
		}
	}
}

func must[T any](v T, err error) T {
	if err != nil {
		panic(err)
	}
	return v
}

func (w *psWorld) onlyManagerLeft(t *testing.T) {
	t.Helper()
	w.exec(t, w.tenant, `UPDATE users SET deactivated_at = now() WHERE id = $1`, w.manager2)
	w.exec(t, w.tenant, `UPDATE users SET app_access_status = 'revoked' WHERE id = $1`, w.admin)
	w.kpi(t, w.divA, w.objA, pct(70), w.manager)
}

func TestOnlySetterMaySetOwnScore(t *testing.T) {
	t.Parallel()
	w := newPsWorld(t)
	h := w.at(t, "2026-01-10")
	mgr := w.login(t, w.manager)
	own := func(rest, body string) *httptest.ResponseRecorder {
		return do(h, dsIdem(http.MethodPost, psPath(w.manager, rest), mgr, body))
	}
	nothing := `{"year":2025,"calculation":"` + strings.Repeat("0", 64) + `"}`
	if _, err := psGet(t, h, mgr, w.manager).IfSet.Get(); err == nil {
		t.Error("the own score can be set while others can do it")
	}
	problemOf(t, own("/set", nothing), http.StatusForbidden, "own_score_forbidden")

	w.onlyManagerLeft(t)
	opened := psGet(t, h, mgr, w.manager)
	if opened.Permissions.CanUnlock || len(opened.Permissions.CheckDivisions) != 0 {
		t.Errorf("own permissions = %+v", opened.Permissions)
	}
	mustStatus(t, own("/set", psSetBody(opened, `,"final_score":75,"reason":"Agreed with the board"`)), http.StatusOK)
	locked := psGet(t, h, mgr, w.manager)
	setBy, err := locked.SetBy.Get()
	if err != nil || setBy.Id != w.manager || !locked.SelfSet || locked.Permissions.CanUnlock {
		t.Errorf("own set score: by %+v, self %v, can unlock %v", setBy, locked.SelfSet, locked.Permissions.CanUnlock)
	}
	if n := w.countRows(t, w.tenant, `SELECT count(*) FROM audit_events WHERE action = 'personal_score.set' AND actor_id = $1 AND after->>'self_set' = 'true' AND after->>'user_id' = $1::text`, w.manager); n != 1 {
		t.Errorf("self-set audit rows = %d, want 1", n)
	}
	problemOf(t, own("/unlock", `{"year":2025,"reason":"r"}`), http.StatusForbidden, "own_score_forbidden")
	if got := own("/check", `{"year":2025,"division_id":"`+w.divA.String()+`"}`).Code; got != http.StatusForbidden {
		t.Errorf("checks the own score = %d, want 403", got)
	}

	ann := psGet(t, h, mgr, w.ann)
	mustStatus(t, do(h, dsIdem(http.MethodPost, psPath(w.ann, "/set"), mgr, psSetBody(ann, ""))), http.StatusOK)
	if psGet(t, h, mgr, w.ann).SelfSet {
		t.Error("a score set by someone else is marked as self-set")
	}
	if got := do(h, dsIdem(http.MethodPost, psPath(w.supA, "/set"), w.login(t, w.supA), nothing)).Code; got != http.StatusForbidden {
		t.Errorf("a supervisor sets the own score = %d, want 403", got)
	}

	w.exec(t, w.tenant, `UPDATE users SET deactivated_at = NULL WHERE id = $1`, w.manager2)
	mustStatus(t, do(h, dsIdem(http.MethodPost, psPath(w.manager, "/unlock"), w.login(t, w.manager2), `{"year":2025,"reason":"Second pair of eyes"}`)), http.StatusOK)
	problemOf(t, own("/set", nothing), http.StatusForbidden, "own_score_forbidden")
}

func TestOwnScoreWaitsForAConcurrentPromotion(t *testing.T) {
	t.Parallel()
	w := newPsWorld(t)
	w.onlyManagerLeft(t)
	h, mgr := w.at(t, "2026-01-10"), w.login(t, w.manager)
	body := psSetBody(psGet(t, h, mgr, w.manager), "")

	ctx := context.Background()
	promotion, err := w.db.App.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = promotion.Rollback(ctx) }()
	for _, st := range []struct {
		sql string
		arg uuid.UUID
	}{{`SELECT set_config('app.tenant_id', $1::text, true)`, w.tenant}, {`UPDATE users SET tenant_role = 'admin' WHERE id = $1`, w.cyd}} {
		if _, err := promotion.Exec(ctx, st.sql, st.arg); err != nil {
			t.Fatal(err)
		}
	}
	done := make(chan *httptest.ResponseRecorder, 1)
	go func() { done <- do(h, dsIdem(http.MethodPost, psPath(w.manager, "/set"), mgr, body)) }()
	select {
	case rw := <-done:
		t.Fatalf("the own score did not wait for the promotion: %d %s", rw.Code, rw.Body)
	case <-time.After(400 * time.Millisecond):
	}
	if err := promotion.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	problemOf(t, <-done, http.StatusForbidden, "own_score_forbidden")
	if n := w.countRows(t, w.tenant, `SELECT count(*) FROM personal_scores`); n != 0 {
		t.Errorf("stored scores = %d, want 0", n)
	}
}

func TestDatabaseRefusesAnOwnScoreBesideOtherSetters(t *testing.T) {
	t.Parallel()
	w := newPsWorld(t)
	insert := func(user, by uuid.UUID, selfSet bool) error {
		return pgx.BeginFunc(t.Context(), w.db.App, func(tx pgx.Tx) error {
			if _, err := tx.Exec(t.Context(), `SELECT set_config('app.tenant_id', $1, true)`, w.tenant.String()); err != nil {
				return err
			}
			_, err := tx.Exec(t.Context(), `INSERT INTO personal_scores (tenant_id, user_id, year, kpi_average, project_points, calculated_score, final_score, missing_periods, set_by, set_at, self_set)
				VALUES ($1, $2, 2025, 50, 0, 50, 50, 0, $3, now(), $4)`, w.tenant, user, by, selfSet)
			return err
		})
	}
	refused := func(what, constraint string, err error) {
		t.Helper()
		if err == nil || !strings.Contains(err.Error(), "23514") {
			t.Errorf("%s: err = %v, want a check violation (%s)", what, err, constraint)
		}
	}
	refused("own score beside other setters", "personal_scores_only_score_setter", insert(w.manager, w.manager, true))
	w.onlyManagerLeft(t)
	refused("own score of a staff member", "personal_scores_only_score_setter", insert(w.ann, w.ann, true))
	refused("own score not marked", "personal_scores_self_set_check", insert(w.manager, w.manager, false))
	refused("score of someone else marked as own", "personal_scores_self_set_check", insert(w.ann, w.manager, true))
	if err := insert(w.manager, w.manager, true); err != nil {
		t.Errorf("own score of the only setter: %v", err)
	}
}

func TestPersonReadsOwnSupervisorNotes(t *testing.T) {
	t.Parallel()
	w := newPsWorld(t)
	h := w.at(t, "2026-01-10")
	for _, c := range []struct {
		sup, division uuid.UUID
		note          string
	}{{w.supA, w.divA, "Steady work"}, {w.supB, w.divB, "Helped Beta"}} {
		mustStatus(t, do(h, dsIdem(http.MethodPost, psPath(w.ann, "/check"), w.login(t, c.sup),
			`{"year":2025,"division_id":"`+c.division.String()+`","note":"`+c.note+`"}`)), http.StatusOK)
	}
	checks := psGet(t, h, w.login(t, w.ann), w.ann).Checks
	if len(checks) != 2 {
		t.Fatalf("own notes = %+v, want 2", checks)
	}
	for i, want := range []struct {
		by   uuid.UUID
		note string
	}{{w.supA, "Steady work"}, {w.supB, "Helped Beta"}} {
		note, err := checks[i].Note.Get()
		if err != nil || note != want.note || checks[i].CheckedBy.Id != want.by || checks[i].CheckedAt.IsZero() {
			t.Errorf("own note %d = %+v", i, checks[i])
		}
	}
	for who, user := range map[string]uuid.UUID{"ben": w.ben, "cyd": w.cyd} {
		if got := do(h, req(http.MethodGet, psPath(w.ann, "?year=2025"), w.login(t, user), "")).Code; got != http.StatusNotFound {
			t.Errorf("%s reads Ann's notes = %d, want 404", who, got)
		}
	}
	if n := len(psGet(t, h, w.login(t, w.supA), w.ann).Checks); n != 1 {
		t.Errorf("supervisor A sees %d notes, want only the own division", n)
	}
}

func TestFinishedSubTaskEarnsProjectPoints(t *testing.T) {
	t.Parallel()
	w := newPsWorld(t)
	h, mgr := w.at(t, "2026-01-10"), w.login(t, w.manager)
	progressOf := func() string {
		rw := do(h, req(http.MethodGet, "/api/v1/dashboard/divisions/"+w.divA.String()+"?year=2025", mgr, ""))
		mustStatus(t, rw, http.StatusOK)
		return rw.Body.String()
	}
	for _, c := range []struct {
		name, parent, status, review string
		points                       float64
	}{
		{name: "done under an open task", parent: "in_progress", status: "done", points: 5},
		{name: "done under a done task", parent: "done", status: "done", points: 5},
		{name: "not finished", parent: "done", status: "in_progress"},
		{name: "rejected", parent: "done", status: "rejected"},
		{name: "under a rejected task", parent: "rejected", status: "done"},
		{name: "done but waiting for approval", parent: "done", status: "done", review: "pending"},
		{name: "done and approved", parent: "done", status: "done", review: "approved", points: 5},
		{name: "done, last review sent back", parent: "done", status: "done", review: "revision_requested"},
	} {
		user := w.addUser(t, w.tenant, "ps-sub-"+strings.ReplaceAll(strings.ReplaceAll(c.name, " ", "-"), ",", "")+"@example.test", "")
		w.addMember(t, w.tenant, w.divA, user, "staff")
		project := w.project(t, w.divA, "2025-06-30", "2025-06-10T10:00:00+07:00")
		w.task(t, w.divA, project, w.supA, c.parent)
		before := progressOf()
		sub := uuid.NewV7()
		w.exec(t, w.tenant, `INSERT INTO tasks (id, tenant_id, division_id, project_id, title, assignee_id, status, completed_at, created_by, number, parent_task_id, review_required)
			SELECT $1, $2, $3, $4, 'Part', $5, $6::text, CASE WHEN $6::text = 'done' THEN now() END, $7, 900000 + number % 100000, id, $8
			FROM tasks WHERE project_id = $4`, sub, w.tenant, w.divA, project, user, c.status, w.admin, c.review != "")
		if c.review != "" {
			w.exec(t, w.tenant, `INSERT INTO reviews (tenant_id, division_id, task_id, submission_no, assignee_id, submitted_by, status, reviewer_pool, decided_by, decided_at, notes)
				VALUES ($1, $2, $3, 1, $4, $4, $5::text, 'managers', CASE WHEN $5::text <> 'pending' THEN $6::uuid END, CASE WHEN $5::text <> 'pending' THEN now() END, CASE WHEN $5::text <> 'pending' THEN 'n' END)`,
				w.tenant, w.divA, sub, user, c.review, w.manager)
		}
		if got := psGet(t, h, mgr, user).ProjectPoints; got != c.points {
			t.Errorf("%s: project points = %v, want %v", c.name, got, c.points)
		}
		if progressOf() != before {
			t.Errorf("%s: the sub-task changed the division page", c.name)
		}
	}
}

func TestPersonalScoreKeepsProjectPointsOfRemovedMembers(t *testing.T) {
	t.Parallel()
	w := newPsWorld(t)
	h := w.at(t, "2026-01-10")
	mgr, supA, supB := w.login(t, w.manager), w.login(t, w.supA), w.login(t, w.supB)
	const done = "2025-06-10T10:00:00+07:00"
	member := func(name string) uuid.UUID {
		id := w.addUser(t, w.tenant, "ps-"+name+"@example.test", "")
		w.addMember(t, w.tenant, w.divA, id, "staff")
		return id
	}
	task := func(project, user uuid.UUID, status string, parent *uuid.UUID, review bool) uuid.UUID {
		id := uuid.NewV7()
		w.exec(t, w.tenant, `INSERT INTO tasks (id, tenant_id, division_id, project_id, title, assignee_id, status, completed_at, created_by, number, parent_task_id, review_required)
			VALUES ($1, $2, $3, $4, 'Work', $5, $6::text, CASE WHEN $6::text = 'done' THEN now() END, $7, (('x' || substr(md5(random()::text), 1, 13))::bit(52)::bigint + 1), $8, $9)`,
			id, w.tenant, w.divA, project, user, status, w.admin, parent, review)
		return id
	}
	remove := func(user uuid.UUID) {
		t.Helper()
		mustStatus(t, do(h, req(http.MethodDelete, "/api/v1/divisions/"+w.divA.String()+"/members/"+user.String(), w.cookie, "")), http.StatusNoContent)
	}
	points := func(user uuid.UUID) float64 {
		t.Helper()
		return psGet(t, h, mgr, user).ProjectPoints
	}
	want := func(what string, user uuid.UUID, p float64) {
		t.Helper()
		if got := points(user); got != p {
			t.Errorf("%s: project points = %v, want %v", what, got, p)
		}
	}

	dan := member("dan")
	main, viaSub, open := w.project(t, w.divA, "2025-06-30", done), w.project(t, w.divA, "2025-06-30", done), w.project(t, w.divA, "2025-06-30", done)
	late := w.project(t, w.divA, "2025-06-01", done)
	finished := task(main, dan, "done", nil, false)
	w.exec(t, w.tenant, `INSERT INTO task_assignees (tenant_id, task_id, user_id, position) VALUES ($1, $2, $3, 1)`, w.tenant, finished, w.cyd)
	parent := task(viaSub, w.supA, "in_progress", nil, false)
	task(viaSub, dan, "done", &parent, false)
	unfinished := task(open, dan, "in_progress", nil, false)
	waiting := task(open, dan, "done", nil, true)
	task(late, dan, "done", nil, false)
	want("before the removal", dan, 10)
	cyd := points(w.cyd)

	remove(dan)
	want("after the removal", dan, 10)
	want("a colleague on the same task", w.cyd, cyd)
	if n := w.countRows(t, w.tenant, `SELECT count(*) FROM task_assignees WHERE user_id = $1`, dan); n != 0 {
		t.Errorf("the removed member still has %d tasks", n)
	}
	if n := w.countRows(t, w.tenant, `SELECT count(*) FROM task_former_assignees WHERE user_id = $1 AND task_id = ANY($2)`, dan, []uuid.UUID{unfinished, waiting}); n != 0 {
		t.Errorf("%d unfinished tasks were kept", n)
	}
	for who, cookie := range map[string]string{"manager": mgr, "supervisor A": supA} {
		row, listed := w.people(t, h, cookie, w.divA)[dan]
		if !listed || row.ProjectPoints != 10 {
			t.Errorf("%s: listed %v with %v points, want 10", who, listed, row.ProjectPoints)
		}
		if p := psGet(t, h, cookie, dan); len(p.Projects) != 3 || !p.Projects[0].CanOpen {
			t.Errorf("%s sees projects %+v", who, p.Projects)
		}
	}
	for _, p := range psGet(t, h, w.login(t, dan), dan).Projects {
		if p.CanOpen {
			t.Error("the removed member is offered a project they may no longer open")
		}
	}
	for who, r := range map[string]*http.Request{
		"supervisor B":            req(http.MethodGet, psPath(dan, "?year=2025"), supB, ""),
		"ben":                     req(http.MethodGet, psPath(dan, "?year=2025"), w.login(t, w.ben), ""),
		"supervisor A, year 2024": req(http.MethodGet, psPath(dan, "?year=2024"), supA, ""),
	} {
		if got := do(h, r).Code; got != http.StatusNotFound {
			t.Errorf("%s reads the removed member = %d, want 404", who, got)
		}
	}
	mustStatus(t, do(h, dsIdem(http.MethodPost, psPath(dan, "/check"), supA, `{"year":2025,"division_id":"`+w.divA.String()+`"}`)), http.StatusOK)

	w.exec(t, w.tenant, `UPDATE tasks SET status = 'in_progress', completed_at = NULL WHERE id = $1`, finished)
	want("work reopened", dan, 5)
	w.exec(t, w.tenant, `UPDATE tasks SET status = 'done', completed_at = now() WHERE id = $1`, finished)
	want("work finished again", dan, 10)
	w.exec(t, w.tenant, `UPDATE tasks SET status = 'rejected' WHERE id = $1`, parent)
	want("task of the sub-task rejected", dan, 5)

	w.addMember(t, w.tenant, w.divA, dan, "staff")
	again := task(main, dan, "done", nil, false)
	want("back with more work in the same project", dan, 5)
	w.exec(t, w.tenant, `UPDATE tasks SET deleted_at = now() WHERE id = $1`, again)
	w.exec(t, w.tenant, `INSERT INTO task_assignees (tenant_id, task_id, user_id, position) VALUES ($1, $2, $3, 2)`, w.tenant, finished, dan)
	want("on the same task again", dan, 5)
	w.exec(t, w.tenant, `DELETE FROM task_assignees WHERE task_id = $1 AND user_id = $2`, finished, dan)
	want("taken off the task on purpose", dan, 0)
}

func TestFormerAssigneesAreIsolatedPerTenant(t *testing.T) {
	t.Parallel()
	w := newPsWorld(t)
	w.exec(t, w.tenant, `INSERT INTO task_former_assignees (tenant_id, task_id, user_id) SELECT tenant_id, id, $1 FROM tasks LIMIT 1`, w.ben)
	other := w.db.SeedTenant(t, "Other")
	inOther := func(sql string, args ...any) (n int64, err error) {
		err = pgx.BeginFunc(t.Context(), w.db.App, func(tx pgx.Tx) error {
			if _, err := tx.Exec(t.Context(), `SELECT set_config('app.tenant_id', $1, true)`, other.String()); err != nil {
				return err
			}
			tag, err := tx.Exec(t.Context(), sql, args...)
			n = tag.RowsAffected()
			return err
		})
		return n, err
	}
	for _, sql := range []string{`SELECT 1 FROM task_former_assignees`, `DELETE FROM task_former_assignees`} {
		if n, err := inOther(sql); n != 0 || err != nil {
			t.Errorf("%s from another tenant: %d rows, %v", sql, n, err)
		}
	}
	if _, err := inOther(`INSERT INTO task_former_assignees (tenant_id, task_id, user_id) VALUES ($1, $2, $3)`, w.tenant, uuid.NewV7(), w.ben); err == nil {
		t.Error("another tenant wrote a former assignee")
	}
}
