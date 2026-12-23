package server_test

import (
	"encoding/json"
	"net/http"
	"testing"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/server"
)

func TestManagerCannotRunAdminDivisionOperations(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	div := f.seedDivision(t, f.tenant, "Ops")
	archived := f.seedDivision(t, f.tenant, "Old")
	f.exec(t, f.tenant, `UPDATE divisions SET archived_at = now() WHERE id = $1`, archived)
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	outsider := f.addUser(t, f.tenant, "out@example.test", "staff")
	team := f.seedTeam(t, f.tenant, div, "Ops Team", staff)
	f.seedSupervisor(t, f.tenant, div, sup, f.admin)
	mgr := f.addUser(t, f.tenant, "mgr@example.test", "manager")
	mgrStaff := f.addUser(t, f.tenant, "mgr-staff@example.test", "manager")
	f.addMember(t, f.tenant, div, mgrStaff, "staff")

	divPath := "/api/v1/divisions/" + div.String()
	idem := func(r *http.Request) *http.Request {
		r.Header.Set("Idempotency-Key", uuid.NewV7().String())
		return r
	}
	ifMatch := func(r *http.Request) *http.Request {
		r.Header.Set("If-Match", `"1"`)
		return r
	}
	mutations := func(c string) []struct {
		name string
		r    *http.Request
	} {
		return []struct {
			name string
			r    *http.Request
		}{
			{"createDivision", idem(req(http.MethodPost, "/api/v1/divisions", c, `{"name":"New"}`))},
			{"updateDivision name", ifMatch(req(http.MethodPatch, divPath, c, `{"name":"Renamed"}`))},
			{"updateDivision task_prefix", ifMatch(req(http.MethodPatch, divPath, c, `{"task_prefix":"NEW"}`))},
			{"updateDivision name with vision", ifMatch(req(http.MethodPatch, divPath, c, `{"name":"Renamed","vision":"V"}`))},
			{"archiveDivision", idem(ifMatch(req(http.MethodPost, divPath+"/archive", c, "")))},
			{"unarchiveDivision", idem(ifMatch(req(http.MethodPost, "/api/v1/divisions/"+archived.String()+"/unarchive", c, "")))},
			{"putDivisionMember add", idem(req(http.MethodPut, divPath+"/members/"+outsider.String(), c, `{"role":"staff"}`))},
			{"putDivisionMember role", idem(req(http.MethodPut, divPath+"/members/"+staff.String(), c, `{"role":"supervisor"}`))},
			{"putDivisionMember demote supervisor", idem(req(http.MethodPut, divPath+"/members/"+sup.String(), c, `{"role":"staff"}`))},
			{"deleteDivisionMember staff", req(http.MethodDelete, divPath+"/members/"+staff.String(), c, "")},
			{"deleteDivisionMember supervisor", req(http.MethodDelete, divPath+"/members/"+sup.String(), c, "")},
			{"createTeam", idem(req(http.MethodPost, "/api/v1/teams", c, `{"division_id":"`+div.String()+`","name":"T2"}`))},
			{"updateTeam", ifMatch(req(http.MethodPatch, "/api/v1/teams/"+team.String(), c, `{"name":"T3"}`))},
			{"setTeamMembers", ifMatch(req(http.MethodPut, "/api/v1/teams/"+team.String()+"/members", c, `{"user_ids":[]}`))},
			{"updateTenant", ifMatch(req(http.MethodPatch, "/api/v1/tenant", c, `{"name":"X"}`))},
		}
	}
	for _, who := range []struct {
		name string
		user uuid.UUID
	}{{"manager", mgr}, {"manager who is division staff", mgrStaff}} {
		c := f.login(t, who.user)
		for _, tc := range mutations(c) {
			t.Run(who.name+" "+tc.name, func(t *testing.T) {
				problemOf(t, do(h, tc.r), http.StatusForbidden, authz.CodeForbidden)
			})
		}
	}

	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events`); n != 0 {
		t.Errorf("%d audit rows after forbidden requests, want 0", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM divisions WHERE version = 1 AND ((id = $1 AND name = 'Ops' AND archived_at IS NULL) OR (id = $2 AND archived_at IS NOT NULL))`, div, archived); n != 2 {
		t.Errorf("divisions changed by forbidden requests: %d of 2 intact", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM divisions`); n != 2 {
		t.Errorf("divisions = %d, want 2", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM division_members WHERE division_id = $1 AND ((user_id = $2 AND role = 'staff') OR (user_id = $3 AND role = 'supervisor') OR (user_id = $4 AND role = 'staff'))`, div, staff, sup, mgrStaff); n != 3 {
		t.Errorf("division members changed by forbidden requests: %d of 3 intact", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM division_members WHERE user_id IN ($1, $2)`, outsider, mgr); n != 0 {
		t.Errorf("a forbidden request added a member")
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM teams`); n != 1 {
		t.Errorf("teams = %d, want 1", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM teams t JOIN team_members m ON m.team_id = t.id WHERE t.id = $1 AND t.name = 'Ops Team' AND t.version = 1 AND m.user_id = $2`, team, staff); n != 1 {
		t.Errorf("team changed by forbidden requests")
	}
}

func TestManagerReadsDivisionsWithoutAdminPermissions(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	div := f.seedDivision(t, f.tenant, "Ops")
	other := f.seedDivision(t, f.tenant, "Sales")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	team := f.seedTeam(t, f.tenant, div, "Ops Team", staff)
	mgr := f.addUser(t, f.tenant, "mgr@example.test", "manager")
	c := f.login(t, mgr)

	ids := listIDs(t, do(h, req(http.MethodGet, "/api/v1/divisions", c, "")))
	for _, want := range []uuid.UUID{div, other} {
		found := false
		for _, id := range ids {
			found = found || id == want.String()
		}
		if !found {
			t.Errorf("manager list misses division %s", want)
		}
	}
	for _, path := range []string{
		"/api/v1/divisions/" + div.String() + "/members",
		"/api/v1/teams",
		"/api/v1/teams/" + team.String(),
	} {
		if w := do(h, req(http.MethodGet, path, c, "")); w.Code != http.StatusOK {
			t.Errorf("GET %s by manager = %d, want 200; body %s", path, w.Code, w.Body.String())
		}
	}
	w := do(h, req(http.MethodGet, "/api/v1/divisions/"+div.String(), c, ""))
	if w.Code != http.StatusOK {
		t.Fatalf("GET division by manager = %d, want 200; body %s", w.Code, w.Body.String())
	}
	var got struct {
		Permissions map[string]bool `json:"permissions"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &got); err != nil {
		t.Fatal(err)
	}
	for _, flag := range []string{"can_archive", "can_change_task_prefix", "can_manage_members", "can_manage_supervisors", "can_manage_teams"} {
		v, ok := got.Permissions[flag]
		if !ok || v {
			t.Errorf("manager permissions.%s = %v (present %v), want false", flag, v, ok)
		}
	}
}
