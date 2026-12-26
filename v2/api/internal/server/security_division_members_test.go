package server_test

import (
	"context"
	"encoding/json/v2"
	"errors"
	"maps"
	"net/http"
	"slices"
	"strconv"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/idempotency"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
)

func (f *fixture) dsVer(t *testing.T, table string, id uuid.UUID) string {
	t.Helper()
	var v int32
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		return tx.QueryRow(context.Background(), `SELECT version FROM `+table+` WHERE id = $1`, id).Scan(&v)
	})
	return strconv.Itoa(int(v))
}

func dsMemberPut(division, user uuid.UUID, cookie, key, role string) *http.Request {
	r := req(http.MethodPut, "/api/v1/divisions/"+division.String()+"/members/"+user.String(), cookie, `{"role":"`+role+`"}`)
	if key != "" {
		r.Header.Set("Idempotency-Key", key)
	}
	return r
}

func dsMemberDelete(division, user uuid.UUID, cookie string) *http.Request {
	return req(http.MethodDelete, "/api/v1/divisions/"+division.String()+"/members/"+user.String(), cookie, "")
}

func (f *fixture) dsRole(t *testing.T, division, user uuid.UUID) string {
	t.Helper()
	role := ""
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		err := tx.QueryRow(context.Background(), `SELECT role FROM division_members WHERE division_id = $1 AND user_id = $2`, division, user).Scan(&role)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		return err
	})
	return role
}

type dsMemberJSON struct {
	User struct {
		ID   string `json:"id"`
		Name string `json:"name"`
	} `json:"user"`
	Role      string `json:"role"`
	CreatedAt string `json:"created_at"`
}

func TestDivisionMembersEndpoints(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	divA, divB := f.dsDivision(t, f.tenant, "Alpha"), f.dsDivision(t, f.tenant, "Beta")
	supA := f.addUser(t, f.tenant, "m-supa@example.test", "")
	sup2 := f.addUser(t, f.tenant, "m-sup2@example.test", "")
	staffA := f.addUser(t, f.tenant, "m-staffa@example.test", "")
	supB := f.addUser(t, f.tenant, "m-supb@example.test", "")
	mgr := f.addUser(t, f.tenant, "m-mgr@example.test", "manager")
	u1 := f.addUser(t, f.tenant, "m-u1@example.test", "")
	u2 := f.addUser(t, f.tenant, "m-u2@example.test", "")
	gone := f.addUser(t, f.tenant, "m-gone@example.test", "")
	f.addMember(t, f.tenant, divA, supA, "supervisor")
	f.addMember(t, f.tenant, divA, sup2, "supervisor")
	f.addMember(t, f.tenant, divA, staffA, "staff")
	f.addMember(t, f.tenant, divB, supB, "supervisor")
	f.exec(t, f.tenant, `UPDATE users SET deactivated_at = now() WHERE id = $1`, gone)
	other := f.db.SeedTenant(t, "Other")
	foreign := f.addUser(t, other, "m-foreign@example.test", "")
	supAC, staffAC, supBC, mgrC := f.login(t, supA), f.login(t, staffA), f.login(t, supB), f.login(t, mgr)
	audits := func(action string, user uuid.UUID) int {
		return f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = $1 AND entity_id = $2 AND after->>'user_id' = $3`, action, divA, user.String())
	}

	key := "members-" + uuid.NewV7().String()
	first := do(h, dsMemberPut(divA, u1, supAC, key, "staff"))
	if first.Code != http.StatusOK {
		t.Fatalf("supervisor adds staff = %d %s", first.Code, first.Body)
	}
	var m dsMemberJSON
	if err := json.Unmarshal(first.Body.Bytes(), &m); err != nil || m.User.ID != u1.String() || m.Role != "staff" || m.CreatedAt == "" {
		t.Fatalf("member body %+v (%v)", m, err)
	}
	replay := do(h, dsMemberPut(divA, u1, supAC, key, "staff"))
	if replay.Code != http.StatusOK || replay.Body.String() != first.Body.String() {
		t.Fatalf("replay = %d %s, want %s", replay.Code, replay.Body, first.Body)
	}
	if n := audits("division.member_add", u1); n != 1 {
		t.Fatalf("member_add audits after replay = %d, want 1", n)
	}
	var actor uuid.UUID
	var rid string
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		return tx.QueryRow(context.Background(), `SELECT actor_id, request_id FROM audit_events WHERE action = 'division.member_add' AND after->>'user_id' = $1`, u1.String()).Scan(&actor, &rid)
	})
	if actor != supA || rid != first.Header().Get("X-Request-Id") {
		t.Fatalf("member_add audit actor %s request %q", actor, rid)
	}
	problemOf(t, do(h, dsMemberPut(divA, u1, supAC, key, "supervisor")), http.StatusUnprocessableEntity, idempotency.CodeKeyReused)
	problemOf(t, do(h, dsMemberPut(divA, u2, supAC, "", "staff")), http.StatusBadRequest, httpx.CodeInvalidParameter)

	for _, c := range []struct {
		name string
		r    *http.Request
	}{
		{"supervisor adds a supervisor", dsMemberPut(divA, u2, supAC, "k-"+uuid.NewV7().String(), "supervisor")},
		{"supervisor promotes staff", dsMemberPut(divA, staffA, supAC, "k-"+uuid.NewV7().String(), "supervisor")},
		{"supervisor demotes a supervisor", dsMemberPut(divA, sup2, supAC, "k-"+uuid.NewV7().String(), "staff")},
		{"supervisor removes a supervisor", dsMemberDelete(divA, sup2, supAC)},
		{"staff adds staff", dsMemberPut(divA, u2, staffAC, "k-"+uuid.NewV7().String(), "staff")},
		{"staff removes staff", dsMemberDelete(divA, u1, staffAC)},
		{"manager adds staff", dsMemberPut(divA, u2, mgrC, "k-"+uuid.NewV7().String(), "staff")},
		{"manager removes staff", dsMemberDelete(divA, u1, mgrC)},
	} {
		problemOf(t, do(h, c.r), http.StatusForbidden, httpx.CodeForbidden)
	}
	if got := []string{f.dsRole(t, divA, u2), f.dsRole(t, divA, staffA), f.dsRole(t, divA, sup2), f.dsRole(t, divA, u1)}; !slices.Equal(got, []string{"", "staff", "supervisor", "staff"}) {
		t.Fatalf("roles after refused changes = %v", got)
	}

	problemOf(t, do(h, dsMemberPut(divA, u2, supBC, "k-"+uuid.NewV7().String(), "staff")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, dsMemberDelete(divA, u1, supBC)), http.StatusNotFound, httpx.CodeNotFound)
	for _, target := range []uuid.UUID{gone, foreign, uuid.NewV7()} {
		problemOf(t, do(h, dsMemberPut(divA, target, supAC, "k-"+uuid.NewV7().String(), "staff")), http.StatusNotFound, httpx.CodeNotFound)
	}

	inv := do(h, dsMemberPut(divA, u2, f.cookie, "k-"+uuid.NewV7().String(), "owner"))
	if inv.Code != http.StatusUnprocessableEntity {
		t.Fatalf("invalid role = %d %s, want 422", inv.Code, inv.Body)
	}
	if f.dsRole(t, divA, u2) != "" {
		t.Fatal("invalid role created a membership")
	}

	if w := do(h, dsMemberDelete(divA, u1, supAC)); w.Code != http.StatusNoContent {
		t.Fatalf("supervisor removes staff = %d %s", w.Code, w.Body)
	}
	if f.dsRole(t, divA, u1) != "" || audits("division.member_add", u1) != 1 ||
		f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'division.member_remove' AND entity_id = $1 AND before->>'user_id' = $2 AND before->>'role' = 'staff'`, divA, u1.String()) != 1 {
		t.Fatal("removal not applied or not audited")
	}
	if w := do(h, dsMemberDelete(divA, u1, supAC)); w.Code != http.StatusNoContent {
		t.Fatalf("removing a non-member = %d %s, want 204", w.Code, w.Body)
	}

	for _, step := range []struct {
		r          *http.Request
		wantStatus int
		wantRole   string
	}{
		{dsMemberPut(divA, u2, f.cookie, "k-"+uuid.NewV7().String(), "supervisor"), http.StatusOK, "supervisor"},
		{dsMemberPut(divA, u2, f.cookie, "k-"+uuid.NewV7().String(), "staff"), http.StatusOK, "staff"},
		{dsMemberPut(divA, staffA, f.cookie, "k-"+uuid.NewV7().String(), "supervisor"), http.StatusOK, "supervisor"},
		{dsMemberDelete(divA, sup2, f.cookie), http.StatusNoContent, ""},
	} {
		if w := do(h, step.r); w.Code != step.wantStatus {
			t.Fatalf("admin %s %s = %d %s", step.r.Method, step.r.URL.Path, w.Code, w.Body)
		}
	}
	if got := []string{f.dsRole(t, divA, u2), f.dsRole(t, divA, staffA), f.dsRole(t, divA, sup2)}; !slices.Equal(got, []string{"staff", "supervisor", ""}) {
		t.Fatalf("roles after admin changes = %v", got)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'division.member_role' AND entity_id = $1 AND after->>'user_id' = $2
		AND before->>'role' = 'supervisor' AND after->>'role' = 'staff'`, divA, u2.String()); n != 1 {
		t.Fatalf("member_role audit = %d", n)
	}

	var page struct {
		Items      []dsMemberJSON `json:"items"`
		NextCursor *string        `json:"next_cursor"`
	}
	lw := do(h, req(http.MethodGet, "/api/v1/divisions/"+divA.String()+"/members?limit=100", staffAC, ""))
	if lw.Code != http.StatusOK || json.Unmarshal(lw.Body.Bytes(), &page) != nil {
		t.Fatalf("list members = %d %s", lw.Code, lw.Body)
	}
	roles := map[string]string{}
	for _, it := range page.Items {
		roles[it.User.ID] = it.Role
	}
	if len(roles) != 3 || roles[supA.String()] != "supervisor" || roles[staffA.String()] != "supervisor" || roles[u2.String()] != "staff" {
		t.Fatalf("members = %v", roles)
	}

	f.exec(t, f.tenant, `UPDATE divisions SET archived_at = now() WHERE id = $1`, divA)
	problemOf(t, do(h, dsMemberPut(divA, u1, f.cookie, "k-"+uuid.NewV7().String(), "staff")), http.StatusConflict, authz.CodeDivisionArchived)
	problemOf(t, do(h, dsMemberDelete(divA, u2, f.cookie)), http.StatusConflict, authz.CodeDivisionArchived)
}

type dsReleaseCounts map[string]int

func (f *fixture) dsInvolvement(t *testing.T, division, user uuid.UUID) dsReleaseCounts {
	t.Helper()
	out := dsReleaseCounts{}
	for name, sql := range map[string]string{
		"task_primary":  `SELECT count(*) FROM tasks WHERE division_id = $1 AND assignee_id = $2 AND deleted_at IS NULL`,
		"task_assignee": `SELECT count(*) FROM task_assignees ta JOIN tasks t ON t.tenant_id = ta.tenant_id AND t.id = ta.task_id WHERE t.division_id = $1 AND ta.user_id = $2`,
		"task_reviewer": `SELECT count(*) FROM task_reviewers tr JOIN tasks t ON t.tenant_id = tr.tenant_id AND t.id = tr.task_id WHERE t.division_id = $1 AND tr.user_id = $2`,
		"kpi_primary":   `SELECT count(*) FROM kpis WHERE division_id = $1 AND pic_id = $2 AND deleted_at IS NULL`,
		"kpi_pic":       `SELECT count(*) FROM kpi_pics kp JOIN kpis k ON k.tenant_id = kp.tenant_id AND k.id = kp.kpi_id WHERE k.division_id = $1 AND kp.user_id = $2`,
		"team_member":   `SELECT count(*) FROM team_members tm JOIN teams t ON t.tenant_id = tm.tenant_id AND t.id = tm.team_id WHERE t.division_id = $1 AND tm.user_id = $2`,
		"objective":     `SELECT count(*) FROM objective_people op JOIN objectives o ON o.tenant_id = op.tenant_id AND o.id = op.objective_id WHERE o.division_id = $1 AND op.user_id = $2`,
		"project":       `SELECT count(*) FROM project_people pp JOIN projects p ON p.tenant_id = pp.tenant_id AND p.id = pp.project_id WHERE p.division_id = $1 AND pp.user_id = $2`,
		"membership":    `SELECT count(*) FROM division_members WHERE division_id = $1 AND user_id = $2`,
	} {
		out[name] = f.countRows(t, f.tenant, sql, division, user)
	}
	return out
}

type dsInvolved struct {
	soloTask, sharedTask, secondaryTask, reviewedTask, review uuid.UUID
}

func (f *fixture) dsInvolve(t *testing.T, h http.Handler, division, x, peer, staff uuid.UUID, staffC string) dsInvolved {
	t.Helper()
	a := f.cookie
	D := division.String()
	var in dsInvolved
	in.soloTask = dsID(t, do(h, dsIdem(http.MethodPost, "/api/v1/tasks", a, `{"division_id":"`+D+`","title":"Solo","assignee_ids":["`+x.String()+`"]}`)), http.StatusCreated, "solo task")
	in.sharedTask = dsID(t, do(h, dsIdem(http.MethodPost, "/api/v1/tasks", a, `{"division_id":"`+D+`","title":"Shared","assignee_ids":["`+x.String()+`","`+peer.String()+`"]}`)), http.StatusCreated, "shared task")
	in.secondaryTask = dsID(t, do(h, dsIdem(http.MethodPost, "/api/v1/tasks", a, `{"division_id":"`+D+`","title":"Second","assignee_ids":["`+peer.String()+`","`+x.String()+`"]}`)), http.StatusCreated, "secondary task")
	in.reviewedTask = dsID(t, do(h, dsIdem(http.MethodPost, "/api/v1/tasks", a, `{"division_id":"`+D+`","title":"Reviewed","assignee_ids":["`+peer.String()+`"],"reviewer_ids":["`+x.String()+`"]}`)), http.StatusCreated, "reviewed task")
	objective, objective2, project := uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		ctx := context.Background()
		mission := `(SELECT m.id FROM division_missions m WHERE m.tenant_id = $2 AND m.division_id = $3 ORDER BY m.position LIMIT 1)`
		if _, err := tx.Exec(ctx, `INSERT INTO objectives (id, tenant_id, division_id, year, name, created_by, mission_id) VALUES ($1, $2, $3, 2026, 'O', $4, `+mission+`), ($5, $2, $3, 2026, 'O2', $4, `+mission+`)`,
			objective, f.tenant, division, f.admin, objective2); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO projects (id, tenant_id, division_id, name, start_date, finish_date, created_by) VALUES ($1, $2, $3, 'P', current_date, current_date + 30, $4)`,
			project, f.tenant, division, f.admin)
		return err
	})
	for _, pics := range []string{`["` + x.String() + `","` + peer.String() + `"]`, `["` + peer.String() + `","` + x.String() + `"]`} {
		obj := objective
		if pics[2:38] == peer.String() {
			obj = objective2
		}
		dsID(t, do(h, dsIdem(http.MethodPost, "/api/v1/objectives/"+obj.String()+"/kpis", a,
			`{"name":"K","unit":"x","direction":"higher_is_better","actual_source":"checkins","pic_ids":`+pics+`}`)), http.StatusCreated, "kpi")
	}
	people := `{"people":[{"user_id":"` + x.String() + `","role":"member"}]}`
	if w := do(h, dsMatch(http.MethodPut, "/api/v1/objectives/"+objective.String()+"/people", a, people, f.dsVer(t, "objectives", objective))); w.Code != http.StatusOK {
		t.Fatalf("objective people = %d %s", w.Code, w.Body)
	}
	if w := do(h, dsMatch(http.MethodPut, "/api/v1/projects/"+project.String()+"/people", a, people, f.dsVer(t, "projects", project))); w.Code != http.StatusOK {
		t.Fatalf("project people = %d %s", w.Code, w.Body)
	}
	team := dsID(t, do(h, dsIdem(http.MethodPost, "/api/v1/teams", a, `{"division_id":"`+D+`","name":"Team `+D[30:]+`"}`)), http.StatusCreated, "team")
	if w := do(h, dsMatch(http.MethodPut, "/api/v1/teams/"+team.String()+"/members", a, `{"user_ids":["`+x.String()+`","`+peer.String()+`"]}`, f.dsVer(t, "teams", team))); w.Code != http.StatusOK {
		t.Fatalf("team members = %d %s", w.Code, w.Body)
	}
	own := dsID(t, do(h, dsIdem(http.MethodPost, "/api/v1/tasks", a, `{"division_id":"`+D+`","title":"Staff work","assignee_ids":["`+staff.String()+`"]}`)), http.StatusCreated, "staff task")
	sub := do(h, dsIdem(http.MethodPost, "/api/v1/tasks/"+own.String()+"/submit", staffC, `{}`))
	var sb struct {
		Reviews []struct {
			ID    string `json:"id"`
			Scope string `json:"reviewer_scope"`
		} `json:"reviews"`
	}
	if sub.Code != http.StatusOK || json.Unmarshal(sub.Body.Bytes(), &sb) != nil || len(sb.Reviews) == 0 || sb.Reviews[0].Scope != "supervisors" {
		t.Fatalf("submit = %d %s", sub.Code, sub.Body)
	}
	in.review = uuid.MustParse(sb.Reviews[0].ID)
	return in
}

func TestDivisionMemberReleaseTouchesOnlyThatDivision(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	divA, divB := f.dsDivision(t, f.tenant, "Alpha"), f.dsDivision(t, f.tenant, "Beta")
	x := f.addUser(t, f.tenant, "r-x@example.test", "")
	peer := f.addUser(t, f.tenant, "r-peer@example.test", "")
	staffA := f.addUser(t, f.tenant, "r-staffa@example.test", "")
	staffB := f.addUser(t, f.tenant, "r-staffb@example.test", "")
	f.addUser(t, f.tenant, "r-mgr@example.test", "manager")
	for _, d := range []uuid.UUID{divA, divB} {
		f.addMember(t, f.tenant, d, x, "supervisor")
		f.addMember(t, f.tenant, d, peer, "staff")
	}
	f.addMember(t, f.tenant, divA, staffA, "staff")
	f.addMember(t, f.tenant, divB, staffB, "staff")
	inA := f.dsInvolve(t, h, divA, x, peer, staffA, f.login(t, staffA))
	inB := f.dsInvolve(t, h, divB, x, peer, staffB, f.login(t, staffB))

	beforeA, beforeB := f.dsInvolvement(t, divA, x), f.dsInvolvement(t, divB, x)
	for name, n := range beforeA {
		if n == 0 || beforeB[name] != n {
			t.Fatalf("setup: %s A=%d B=%d", name, n, beforeB[name])
		}
	}
	peerB := f.dsInvolvement(t, divB, peer)
	peerA := f.dsInvolvement(t, divA, peer)

	w := do(h, dsMemberDelete(divA, x, f.cookie))
	if w.Code != http.StatusNoContent {
		t.Fatalf("remove = %d %s", w.Code, w.Body)
	}
	for name, n := range f.dsInvolvement(t, divA, x) {
		if n != 0 {
			t.Errorf("division A still has %d %s rows for the removed member", n, name)
		}
	}
	if got := f.dsInvolvement(t, divB, x); !maps.Equal(got, beforeB) {
		t.Errorf("division B involvement changed: %v -> %v", beforeB, got)
	}
	if got := f.dsInvolvement(t, divB, peer); !maps.Equal(got, peerB) {
		t.Errorf("peer in division B changed: %v -> %v", peerB, got)
	}
	afterPeerA := f.dsInvolvement(t, divA, peer)
	if afterPeerA["task_primary"] != peerA["task_primary"]+1 || afterPeerA["membership"] != 1 || afterPeerA["team_member"] != 1 {
		t.Errorf("peer in division A: %v -> %v (shared task should move to the peer)", peerA, afterPeerA)
	}

	assignee := func(task uuid.UUID) (id *uuid.UUID) {
		f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
			return tx.QueryRow(context.Background(), `SELECT assignee_id FROM tasks WHERE id = $1`, task).Scan(&id)
		})
		return id
	}
	if a := assignee(inA.soloTask); a != nil {
		t.Errorf("solo task in A still assigned to %s", a)
	}
	if a := assignee(inA.sharedTask); a == nil || *a != peer {
		t.Errorf("shared task in A assignee = %v, want peer", a)
	}
	if a := assignee(inB.soloTask); a == nil || *a != x {
		t.Errorf("solo task in B assignee = %v, want the member", a)
	}
	pool := func(review uuid.UUID) (p string) {
		f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
			return tx.QueryRow(context.Background(), `SELECT reviewer_pool FROM reviews WHERE id = $1`, review).Scan(&p)
		})
		return p
	}
	if pa, pb := pool(inA.review), pool(inB.review); pa != "managers" || pb != "supervisors" {
		t.Errorf("review pools after release: A=%s B=%s, want managers/supervisors", pa, pb)
	}

	kinds := map[string]bool{}
	rid := w.Header().Get("X-Request-Id")
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		rows, err := tx.Query(context.Background(), `SELECT after->>'kind', actor_id, request_id, entity_id FROM audit_events
			WHERE action = 'division.member_release' AND after->>'user_id' = $1`, x.String())
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var kind, reqID string
			var actor, entity uuid.UUID
			if err := rows.Scan(&kind, &actor, &reqID, &entity); err != nil {
				return err
			}
			if actor != f.admin || reqID != rid || entity != divA {
				t.Errorf("release audit %s: actor %s request %q entity %s", kind, actor, reqID, entity)
			}
			kinds[kind] = true
		}
		return rows.Err()
	})
	for _, k := range []string{"task_primary_pic", "task_pic", "task_reviewer", "kpi_primary_pic", "kpi_pic", "team_member", "objective_person", "project_person", "review_reroute"} {
		if !kinds[k] {
			t.Errorf("no division.member_release audit with kind %s (got %v)", k, kinds)
		}
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'division.member_remove' AND entity_id = $1
		AND before->>'user_id' = $2 AND before->>'role' = 'supervisor' AND actor_id = $3 AND request_id = $4`, divA, x.String(), f.admin, rid); n != 1 {
		t.Errorf("member_remove audits = %d, want 1", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action IN ('division.member_remove', 'division.member_release') AND entity_id = $1`, divB); n != 0 {
		t.Errorf("division B got %d removal audits", n)
	}
}
