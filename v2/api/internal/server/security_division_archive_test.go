package server_test

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/progress"
	"github.com/palemo/palemo/v2/api/internal/server"
)

// Division archive (migration 000034): archive/unarchive are admin only,
// If-Match + Idempotency-Key, audited with before/after; an archived division
// keeps its data, is hidden from multi-division reads, stays readable when
// opened directly, and every mutation inside it is 409 division_archived
// until it is restored.

type archDivisionJSON struct {
	ID          string  `json:"id"`
	Version     int     `json:"version"`
	ArchivedAt  *string `json:"archived_at"`
	Permissions struct {
		CanEdit            bool `json:"can_edit"`
		CanArchive         bool `json:"can_archive"`
		CanCreateTask      bool `json:"can_create_task"`
		CanViewDashboard   bool `json:"can_view_dashboard"`
		CanCreateObjective bool `json:"can_create_objective"`
	} `json:"permissions"`
}

func archiveReq(path, cookie, version, key string) *http.Request {
	r := req(http.MethodPost, path, cookie, "")
	if version != "" {
		r.Header.Set("If-Match", `"`+version+`"`)
	}
	r.Header.Set("Idempotency-Key", key)
	return r
}

func TestDivisionArchiveActionSecurity(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	div := f.seedDivision(t, f.tenant, "Archive me")
	manager := f.addUser(t, f.tenant, "mgr@example.test", "manager")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	f.seedSupervisor(t, f.tenant, div, sup, f.admin)
	f.seedTeam(t, f.tenant, div, "T", staff)
	other := f.db.SeedTenant(t, "Other")
	foreign := f.seedDivision(t, other, "Foreign")
	path := "/api/v1/divisions/" + div.String()

	// Not admin → 403 (manager, supervisor of the division, member).
	for _, u := range []uuid.UUID{manager, sup, staff} {
		c := f.login(t, u)
		problemOf(t, do(h, archiveReq(path+"/archive", c, "1", uuid.NewV7().String())), http.StatusForbidden, authz.CodeForbidden)
		problemOf(t, do(h, archiveReq(path+"/unarchive", c, "1", uuid.NewV7().String())), http.StatusForbidden, authz.CodeForbidden)
	}
	// Another tenant's or an unknown division → 404.
	for _, id := range []uuid.UUID{foreign, uuid.NewV7()} {
		problemOf(t, do(h, archiveReq("/api/v1/divisions/"+id.String()+"/archive", f.cookie, "1", uuid.NewV7().String())), http.StatusNotFound, httpx.CodeNotFound)
	}
	// If-Match: missing → 428, stale → 412.
	problemOf(t, do(h, archiveReq(path+"/archive", f.cookie, "", uuid.NewV7().String())), http.StatusPreconditionRequired, "precondition_required")
	problemOf(t, do(h, archiveReq(path+"/archive", f.cookie, "7", uuid.NewV7().String())), http.StatusPreconditionFailed, httpx.CodeVersionMismatch)
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM divisions WHERE id = $1 AND (archived_at IS NOT NULL OR version <> 1)`, div); n != 0 {
		t.Fatal("a refused request changed the division")
	}
	if n := f.countRows(t, other, `SELECT count(*) FROM divisions WHERE id = $1 AND archived_at IS NOT NULL`, foreign); n != 0 {
		t.Fatal("cross-tenant archive changed the foreign division")
	}

	// Admin archives: 200, archived_at set, version + 1, mutation flags off.
	key := uuid.NewV7().String()
	w := do(h, archiveReq(path+"/archive", f.cookie, "1", key))
	d := decodeJSON[archDivisionJSON](t, w, http.StatusOK)
	if d.ArchivedAt == nil || d.Version != 2 || etagOf(t, w) != "2" || !d.Permissions.CanArchive ||
		d.Permissions.CanEdit || d.Permissions.CanCreateTask || d.Permissions.CanCreateObjective || !d.Permissions.CanViewDashboard {
		t.Fatalf("archived division = %+v", d)
	}
	// Replay with the same key: the stored response, nothing new.
	w2 := do(h, archiveReq(path+"/archive", f.cookie, "1", key))
	if w2.Code != http.StatusOK || w2.Body.String() != w.Body.String() {
		t.Fatalf("replay = %d %s", w2.Code, w2.Body)
	}
	// Already archived → 409 division_archived; unarchive needs the new version.
	problemOf(t, do(h, archiveReq(path+"/archive", f.cookie, "2", uuid.NewV7().String())), http.StatusConflict, authz.CodeDivisionArchived)
	problemOf(t, do(h, archiveReq(path+"/unarchive", f.cookie, "1", uuid.NewV7().String())), http.StatusPreconditionFailed, httpx.CodeVersionMismatch)

	w = do(h, archiveReq(path+"/unarchive", f.cookie, "2", uuid.NewV7().String()))
	d = decodeJSON[archDivisionJSON](t, w, http.StatusOK)
	if d.ArchivedAt != nil || d.Version != 3 || !d.Permissions.CanEdit {
		t.Fatalf("restored division = %+v", d)
	}
	problemOf(t, do(h, archiveReq(path+"/unarchive", f.cookie, "3", uuid.NewV7().String())), http.StatusConflict, "division_not_archived")

	// One audit event per change (the replay wrote none), actor + request id,
	// before/after archived_at and version.
	type ev struct {
		action, rid   string
		actor         uuid.UUID
		before, after map[string]any
	}
	var evs []ev
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		rows, err := tx.Query(context.Background(), `SELECT action, actor_id, request_id, before, after FROM audit_events
			WHERE entity_id = $1 AND action IN ('division.archive', 'division.unarchive') ORDER BY created_at, id`, div)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var e ev
			var b, a []byte
			if err := rows.Scan(&e.action, &e.actor, &e.rid, &b, &a); err != nil {
				return err
			}
			if err := json.Unmarshal(b, &e.before); err != nil {
				return err
			}
			if err := json.Unmarshal(a, &e.after); err != nil {
				return err
			}
			evs = append(evs, e)
		}
		return rows.Err()
	})
	if len(evs) != 2 || evs[0].action != "division.archive" || evs[1].action != "division.unarchive" {
		t.Fatalf("audit events = %+v", evs)
	}
	for i, e := range evs {
		wantBefore, wantAfter := i == 1, i == 0 // archived_at present before/after
		if e.actor != f.admin || e.rid == "" || (e.before["archived_at"] != nil) != wantBefore || (e.after["archived_at"] != nil) != wantAfter ||
			e.before["version"] != float64(i+1) || e.after["version"] != float64(i+2) {
			t.Fatalf("audit %d = %+v", i, e)
		}
	}
}

func TestArchivedDivisionHiddenReadOnlyAndRestored(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	arch, live := f.seedDivision(t, f.tenant, "Arch"), f.seedDivision(t, f.tenant, "Live")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	f.seedSupervisor(t, f.tenant, arch, sup, f.admin)
	team := f.seedTeam(t, f.tenant, arch, "Team Arch", staff)
	year := progress.DateOf(time.Now(), progress.Location).Year()
	objArch := f.seedObjective(t, f.tenant, arch, f.admin, year, "Grow Arch")
	objLive := f.seedObjective(t, f.tenant, live, f.admin, year, "Grow Live")
	kpiArch := f.seedCheckinKPI(t, f.tenant, arch, objArch, f.admin, &staff)
	kpiLive := f.seedKPI(t, f.tenant, live, objLive, f.admin, nil)
	mission := f.seedMission(t, f.tenant, arch, 2, "Second", false)
	supC, staffC := f.login(t, sup), f.login(t, staff)
	a, l := arch.String(), live.String()

	w := do(h, archiveReq("/api/v1/divisions/"+a+"/archive", f.cookie, "1", uuid.NewV7().String()))
	if w.Code != http.StatusOK {
		t.Fatalf("archive = %d %s", w.Code, w.Body)
	}

	// Hidden from multi-division reads.
	if got := listIDs(t, do(h, req(http.MethodGet, "/api/v1/divisions", f.cookie, ""))); !slices.Equal(got, []string{l}) {
		t.Fatalf("GET /divisions = %v, want only live", got)
	}
	if got := listIDs(t, do(h, req(http.MethodGet, "/api/v1/divisions?archived=true", f.cookie, ""))); !slices.Equal(got, []string{a}) {
		t.Fatalf("GET /divisions?archived=true = %v, want only archived", got)
	}
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/divisions?archived=true", supC, "")), http.StatusForbidden, authz.CodeForbidden)
	if got := listIDs(t, do(h, req(http.MethodGet, "/api/v1/divisions", supC, ""))); len(got) != 0 {
		t.Fatalf("supervisor GET /divisions = %v, want none", got)
	}
	if got := kpiListIDs(t, do(h, req(http.MethodGet, "/api/v1/kpis", f.cookie, ""))); !slices.Equal(got, []string{kpiLive.String()}) {
		t.Fatalf("GET /kpis = %v, want only the live KPI", got)
	}
	if got := kpiListIDs(t, do(h, req(http.MethodGet, "/api/v1/kpis?pic_id=me", staffC, ""))); len(got) != 0 {
		t.Fatalf("GET /kpis?pic_id=me = %v, want none", got)
	}
	if got := listIDs(t, do(h, req(http.MethodGet, "/api/v1/objectives", f.cookie, ""))); !slices.Equal(got, []string{objLive.String()}) {
		t.Fatalf("GET /objectives = %v", got)
	}
	if got := listIDs(t, do(h, req(http.MethodGet, "/api/v1/teams", f.cookie, ""))); len(got) != 0 {
		t.Fatalf("GET /teams = %v, want none", got)
	}
	overview := func() gen.DashboardOverview {
		t.Helper()
		var o gen.DashboardOverview
		w := do(h, req(http.MethodGet, "/api/v1/dashboard/overview", f.cookie, ""))
		if w.Code != http.StatusOK || json.Unmarshal(w.Body.Bytes(), &o) != nil {
			t.Fatalf("overview = %d %s", w.Code, w.Body)
		}
		return o
	}
	if o := overview(); len(o.Divisions) != 1 || o.Divisions[0].Division.Id != live || o.Totals.Objectives.Total != 1 || o.Totals.Kpis.Total != 1 {
		t.Fatalf("overview = %d divisions, %d objectives, %d KPIs; want 1, 1, 1", len(o.Divisions), o.Totals.Objectives.Total, o.Totals.Kpis.Total)
	}
	var me gen.Me
	if w := do(h, req(http.MethodGet, "/api/v1/me", staffC, "")); w.Code != http.StatusOK || json.Unmarshal(w.Body.Bytes(), &me) != nil || len(me.MemberDivisionIds) != 0 {
		t.Fatalf("staff /me member_division_ids = %v (%d)", me.MemberDivisionIds, w.Code)
	}

	// Opened directly: still readable (members included), with explicit scope.
	for _, c := range []string{f.cookie, supC, staffC} {
		d := decodeJSON[archDivisionJSON](t, do(h, req(http.MethodGet, "/api/v1/divisions/"+a, c, "")), http.StatusOK)
		if d.ArchivedAt == nil || d.Permissions.CanEdit || d.Permissions.CanCreateTask {
			t.Fatalf("GET archived division = %+v", d)
		}
	}
	if got := kpiListIDs(t, do(h, req(http.MethodGet, "/api/v1/kpis?division_id="+a, staffC, ""))); !slices.Equal(got, []string{kpiArch.String()}) {
		t.Fatalf("GET /kpis?division_id=archived = %v", got)
	}
	if got := listIDs(t, do(h, req(http.MethodGet, "/api/v1/objectives?division_id="+a, f.cookie, ""))); !slices.Equal(got, []string{objArch.String()}) {
		t.Fatalf("GET /objectives?division_id=archived = %v", got)
	}
	if w := do(h, req(http.MethodGet, "/api/v1/dashboard/divisions/"+a, supC, "")); w.Code != http.StatusOK {
		t.Fatalf("division dashboard = %d %s", w.Code, w.Body)
	}

	// Every mutation inside it → 409 division_archived; nothing is written.
	period := time.Date(year, progress.DateOf(time.Now(), progress.Location).Month(), 1, 0, 0, 0, 0, time.UTC).Format(time.DateOnly)
	for _, c := range []struct {
		name string
		r    *http.Request
	}{
		{"objective create", idemReq(http.MethodPost, "/api/v1/objectives", supC,
			`{"division_id":"`+a+`","year":`+strconv.Itoa(year)+`,"name":"New","mission_id":"`+mission.String()+`"}`)},
		{"task create", withIdemKey(req(http.MethodPost, "/api/v1/tasks", staffC, `{"division_id":"`+a+`","title":"x"}`))},
		{"kpi check-in (PIC)", idemReq(http.MethodPost, "/api/v1/kpis/"+kpiArch.String()+"/checkins", staffC, `{"period_start":"`+period+`","value":1}`)},
		{"division patch", withIfMatch(http.MethodPatch, "/api/v1/divisions/"+a, f.cookie, `{"name":"Renamed"}`, "2")},
		{"supervisors put", withIfMatch(http.MethodPut, "/api/v1/divisions/"+a+"/supervisors", f.cookie, `{"user_ids":[]}`, "2")},
		{"team create", idemReq(http.MethodPost, "/api/v1/teams", f.cookie, `{"division_id":"`+a+`","name":"New team"}`)},
		{"user create into its team", idemReq(http.MethodPost, "/api/v1/users", f.cookie,
			`{"email":"new@example.test","name":"New","role":"staff","team_ids":["`+team.String()+`"]}`)},
	} {
		p := problemOf(t, do(h, c.r), http.StatusConflict, authz.CodeDivisionArchived)
		if !strings.Contains(p.Detail, "archived") {
			t.Errorf("%s: detail %q", c.name, p.Detail)
		}
	}
	if n := f.countRows(t, f.tenant, `SELECT (SELECT count(*) FROM objectives WHERE division_id = $1) + (SELECT count(*) FROM tasks WHERE division_id = $1)
		+ (SELECT count(*) FROM kpi_checkins WHERE kpi_id = $2) + (SELECT count(*) FROM teams WHERE division_id = $1)
		+ (SELECT count(*) FROM users WHERE email = 'new@example.test') + (SELECT count(*) FROM division_supervisors WHERE division_id = $1)`, arch, kpiArch); n != 1+0+0+1+0+1 {
		t.Fatalf("archived division rows = %d, want the seeded 3 only", n)
	}
	// Mutations elsewhere are unaffected.
	if w := do(h, withIdemKey(req(http.MethodPost, "/api/v1/tasks", f.cookie, `{"division_id":"`+l+`","title":"ok"}`))); w.Code != http.StatusCreated {
		t.Fatalf("task in live division = %d %s", w.Code, w.Body)
	}

	// Unarchive restores lists and writes.
	if w := do(h, archiveReq("/api/v1/divisions/"+a+"/unarchive", f.cookie, "2", uuid.NewV7().String())); w.Code != http.StatusOK {
		t.Fatalf("unarchive = %d %s", w.Code, w.Body)
	}
	if got := listIDs(t, do(h, req(http.MethodGet, "/api/v1/divisions", f.cookie, ""))); !slices.Equal(got, sortedStrings(arch, live)) {
		t.Fatalf("GET /divisions after restore = %v", got)
	}
	if got := slices.Sorted(slices.Values(kpiListIDs(t, do(h, req(http.MethodGet, "/api/v1/kpis", f.cookie, ""))))); !slices.Equal(got, sortedStrings(kpiArch, kpiLive)) {
		t.Fatalf("GET /kpis after restore = %v", got)
	}
	if o := overview(); len(o.Divisions) != 2 || o.Totals.Objectives.Total != 2 {
		t.Fatalf("overview after restore = %d divisions, %d objectives", len(o.Divisions), o.Totals.Objectives.Total)
	}
	if w := do(h, withIdemKey(req(http.MethodPost, "/api/v1/tasks", staffC, `{"division_id":"`+a+`","title":"back"}`))); w.Code != http.StatusCreated {
		t.Fatalf("task after restore = %d %s", w.Code, w.Body)
	}
}

// The in-transaction re-check (handlers.Deps.InTx → org.RequireActiveDivisions)
// refuses a write whose division was archived after the principal was loaded
// (the race the early authz.Decide check cannot see) and rolls the write back.
func TestArchiveGuardRecheckInTransaction(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	deps := f.deps()
	div := f.seedDivision(t, f.tenant, "Raced")
	// Archived in the database, but not in the (stale) principal.
	f.exec(t, f.tenant, `UPDATE divisions SET archived_at = now() WHERE id = $1`, div)
	p := authz.Principal{TenantID: f.tenant, UserID: f.admin, Role: authz.RoleAdmin}
	ctx := authz.WithCheck(authz.WithPrincipal(t.Context(), p), &authz.Check{})
	if err := authz.Require(ctx, authz.ActionDivisionUpdateProfile, authz.Resource{DivisionID: div}); err != nil {
		t.Fatalf("stale principal: %v", err)
	}
	err := deps.InTx(ctx, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE divisions SET vision = 'raced' WHERE tenant_id = $1 AND id = $2`, f.tenant, div)
		return err
	})
	ae, ok := errors.AsType[*apperr.Error](err)
	if !ok || ae.Code != authz.CodeDivisionArchived || !errors.Is(err, apperr.ErrConflict) || !strings.Contains(ae.Detail, `"Raced"`) {
		t.Fatalf("InTx = %v, want 409 division_archived naming the division", err)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM divisions WHERE id = $1 AND vision = 'raced'`, div); n != 0 {
		t.Fatal("the refused write was committed")
	}
	// Reads in the same request are not re-checked (no write recorded).
	ctx2 := authz.WithCheck(authz.WithPrincipal(t.Context(), p), &authz.Check{})
	if err := deps.InTx(ctx2, func(pgx.Tx) error { return nil }); err != nil {
		t.Fatalf("read-only InTx = %v", err)
	}
}

// User lifecycle wins over the archive (documented on updateUser and
// archiveDivision): demoting a supervisor or disabling a user of an archived
// division is not refused; the supervisor assignment / team membership is
// removed (Q1: supervisors must have role supervisor, disabled users leave
// every team), the versions change, and unarchive does not restore the rows.
func TestUserLifecycleInArchivedDivision(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	div := f.seedDivision(t, f.tenant, "Archived lifecycle")
	sup := f.addUser(t, f.tenant, "sup-lc@example.test", "supervisor")
	member := f.addUser(t, f.tenant, "member-lc@example.test", "staff")
	f.seedSupervisor(t, f.tenant, div, sup, f.admin)
	team := f.seedTeam(t, f.tenant, div, "T", member)
	path := "/api/v1/divisions/" + div.String()
	decodeJSON[archDivisionJSON](t, do(h, archiveReq(path+"/archive", f.cookie, "1", uuid.NewV7().String())), http.StatusOK)
	teamV := f.countRows(t, f.tenant, `SELECT version FROM teams WHERE id = $1`, team)

	if w := do(h, withIfMatch(http.MethodPatch, "/api/v1/users/"+sup.String(), f.cookie, `{"role":"staff"}`, "1")); w.Code != http.StatusOK {
		t.Fatalf("demote supervisor of archived division = %d %s", w.Code, w.Body)
	}
	if w := do(h, withIfMatch(http.MethodPatch, "/api/v1/users/"+member.String(), f.cookie, `{"status":"disabled"}`, "1")); w.Code != http.StatusOK {
		t.Fatalf("disable member of archived division = %d %s", w.Code, w.Body)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM division_supervisors WHERE division_id = $1`, div); n != 0 {
		t.Fatalf("supervisor rows of archived division = %d, want 0", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM team_members WHERE team_id = $1`, team); n != 0 {
		t.Fatalf("team members of archived division = %d, want 0", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM divisions WHERE id = $1 AND archived_at IS NOT NULL AND version = 3`, div); n != 1 {
		t.Fatal("division must stay archived with version 3 (archive + supervisor removal)")
	}
	if v := f.countRows(t, f.tenant, `SELECT version FROM teams WHERE id = $1`, team); v != teamV+1 {
		t.Fatalf("team version = %d, want %d", v, teamV+1)
	}
	// The old ETag is stale; unarchive with the current one does not bring the rows back.
	problemOf(t, do(h, archiveReq(path+"/unarchive", f.cookie, "2", uuid.NewV7().String())), http.StatusPreconditionFailed, httpx.CodeVersionMismatch)
	decodeJSON[archDivisionJSON](t, do(h, archiveReq(path+"/unarchive", f.cookie, "3", uuid.NewV7().String())), http.StatusOK)
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM division_supervisors WHERE division_id = $1`, div); n != 0 {
		t.Fatal("unarchive restored a removed supervisor assignment")
	}
}
