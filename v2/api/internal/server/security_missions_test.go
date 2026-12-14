package server_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"slices"
	"strconv"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/objectives"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
)

// Division mission list and objective → mission (PLAN §2b, migration 000024):
// mission list replacement needs If-Match (428/412) and the vision/mission
// right; ids of another division or archived missions are rejected; objectives
// must point at an active mission of their own division (create and change),
// a later-archived mission stays valid; another tenant's missions are never
// readable or referable; every list change is audited.

type missionJSON struct {
	ID         string  `json:"id"`
	Number     *int    `json:"number"`
	Text       string  `json:"text"`
	ArchivedAt *string `json:"archived_at"`
}

type divisionJSON struct {
	Missions []missionJSON `json:"missions"`
	Mission  *string       `json:"mission"`
	Version  int           `json:"version"`
}

func decodeJSON[T any](t *testing.T, w *httptest.ResponseRecorder, want int) T {
	t.Helper()
	if w.Code != want {
		t.Fatalf("status = %d, want %d; body %s", w.Code, want, w.Body)
	}
	var v T
	if err := json.Unmarshal(w.Body.Bytes(), &v); err != nil {
		t.Fatal(err)
	}
	return v
}

func fieldCode(t *testing.T, w *httptest.ResponseRecorder, field, code string) {
	t.Helper()
	p := problemOf(t, w, http.StatusUnprocessableEntity, httpx.CodeValidation)
	for _, e := range p.Errors {
		if e.Field == field && e.Code == code {
			return
		}
	}
	t.Fatalf("errors = %+v, want %s %s", p.Errors, field, code)
}

func (f *fixture) seedMission(t *testing.T, tenant, division uuid.UUID, position int, text string, archived bool) uuid.UUID {
	t.Helper()
	id := uuid.NewV7()
	f.db.Seed(t, tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `INSERT INTO division_missions (id, tenant_id, division_id, position, text, archived_at)
			VALUES ($1, $2, $3, $4, $5, CASE WHEN $6::boolean THEN now() END)`, id, tenant, division, position, text, archived)
		return err
	})
	return id
}

func TestDivisionMissionListReplacement(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	divA, divB := f.seedDivision(t, f.tenant, "A"), f.seedDivision(t, f.tenant, "B")
	supA := f.addUser(t, f.tenant, "supa@example.test", "supervisor")
	supB := f.addUser(t, f.tenant, "supb@example.test", "supervisor")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	f.seedSupervisor(t, f.tenant, divA, supA, f.admin)
	f.seedSupervisor(t, f.tenant, divB, supB, f.admin)
	f.seedTeam(t, f.tenant, divA, "Team A", staff)
	missionB := f.seedMission(t, f.tenant, divB, 1, "B mission", false)
	supAC, supBC, staffC := f.login(t, supA), f.login(t, supB), f.login(t, staff)
	path := "/api/v1/divisions/" + divA.String()

	// If-Match is required (428) and must be current (412); nothing changes.
	if w := do(h, req(http.MethodPatch, path, supAC, `{"missions":[{"text":"One"}]}`)); w.Code != http.StatusPreconditionRequired {
		t.Fatalf("no If-Match = %d %s; want 428", w.Code, w.Body)
	}
	problemOf(t, do(h, withIfMatch(http.MethodPatch, path, supAC, `{"missions":[{"text":"One"}]}`, "99")), http.StatusPreconditionFailed, httpx.CodeVersionMismatch)
	// Roles without the vision/mission right: staff member 403, supervisor of another division 404.
	problemOf(t, do(h, withIfMatch(http.MethodPatch, path, staffC, `{"missions":[{"text":"One"}]}`, "1")), http.StatusForbidden, authz.CodeForbidden)
	problemOf(t, do(h, withIfMatch(http.MethodPatch, path, supBC, `{"missions":[{"text":"One"}]}`, "1")), http.StatusNotFound, httpx.CodeNotFound)
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM division_missions WHERE division_id = $1`, divA); n != 0 {
		t.Fatalf("rejected requests wrote %d missions", n)
	}

	// The division supervisor sets the list; the version (ETag) increments.
	w := do(h, withIfMatch(http.MethodPatch, path, supAC, `{"missions":[{"text":" One "},{"text":"Two"}]}`, "1"))
	d := decodeJSON[divisionJSON](t, w, http.StatusOK)
	if len(d.Missions) != 2 || d.Missions[0].Text != "One" || *d.Missions[0].Number != 1 || *d.Missions[1].Number != 2 ||
		d.Mission == nil || *d.Mission != "1. One\n2. Two" || d.Version != 2 || etagOf(t, w) != "2" {
		t.Fatalf("after set = %+v", d)
	}
	one, two := d.Missions[0].ID, d.Missions[1].ID

	// Ids of another division's or an unknown mission are rejected (422), nothing changes.
	for _, id := range []string{missionB.String(), uuid.NewV7().String()} {
		fieldCode(t, do(h, withIfMatch(http.MethodPatch, path, supAC, `{"missions":[{"id":"`+id+`","text":"X"}]}`, "2")), "missions[0].id", "not_found")
	}
	fieldCode(t, do(h, withIfMatch(http.MethodPatch, path, supAC, `{"missions":[],"mission":"x"}`, "2")), "mission", "not_allowed")

	// Reorder, edit, add; the unlisted mission is archived (not deleted).
	w = do(h, withIfMatch(http.MethodPatch, path, supAC, `{"missions":[{"id":"`+two+`","text":"Two!"},{"text":"Three"}]}`, "2"))
	d = decodeJSON[divisionJSON](t, w, http.StatusOK)
	if len(d.Missions) != 2 || d.Missions[0].ID != two || d.Missions[0].Text != "Two!" || *d.Missions[1].Number != 2 || d.Version != 3 {
		t.Fatalf("after reorder = %+v", d)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM division_missions WHERE id = $1 AND archived_at IS NOT NULL`, one); n != 1 {
		t.Fatal("unlisted mission not archived")
	}
	// An archived mission cannot be kept by id.
	fieldCode(t, do(h, withIfMatch(http.MethodPatch, path, supAC, `{"missions":[{"id":"`+one+`","text":"One"}]}`, "3")), "missions[0].id", "not_found")

	// Deprecated text: a line equal to an active mission keeps it.
	w = do(h, withIfMatch(http.MethodPatch, path, f.cookie, `{"mission":"1. Three\n- Four"}`, "3"))
	d = decodeJSON[divisionJSON](t, w, http.StatusOK)
	if len(d.Missions) != 2 || d.Missions[0].Text != "Three" || d.Missions[1].Text != "Four" {
		t.Fatalf("after legacy text = %+v", d)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM division_missions WHERE division_id = $1 AND text = 'Three'`, divA); n != 1 {
		t.Fatal("legacy text duplicated an existing mission instead of keeping it")
	}

	// One audit event per change, with the before/after mission lists (no free text).
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'division.update' AND entity_id = $1
		AND jsonb_typeof(before->'missions') = 'array' AND jsonb_typeof(after->'missions') = 'array'
		AND NOT (after::text LIKE '%Three%')`, divA); n != 3 {
		t.Fatalf("division.update audit events with missions = %d, want 3", n)
	}
}

func TestObjectiveMissionMustBeActiveInSameDivision(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	divA, divB, divEmpty := f.seedDivision(t, f.tenant, "A"), f.seedDivision(t, f.tenant, "B"), f.seedDivision(t, f.tenant, "Empty")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	supB := f.addUser(t, f.tenant, "supb@example.test", "supervisor")
	f.seedTeam(t, f.tenant, divA, "Team A", staff)
	f.seedSupervisor(t, f.tenant, divB, supB, f.admin)
	m1 := f.seedMission(t, f.tenant, divA, 1, "First", false)
	m2 := f.seedMission(t, f.tenant, divA, 2, "Second", false)
	archivedA := f.seedMission(t, f.tenant, divA, 3, "Old", true)
	mB := f.seedMission(t, f.tenant, divB, 1, "B", false)
	other := f.db.SeedTenant(t, "Other")
	otherDiv := f.seedDivision(t, other, "Secret")
	otherMission := f.seedMission(t, other, otherDiv, 1, "Secret mission", false)
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	otherObj := f.seedObjective(t, other, otherDiv, otherAdmin, time.Now().Year(), "Secret objective")
	staffC, supBC := f.login(t, staff), f.login(t, supB)
	year := strconv.Itoa(time.Now().Year())

	create := func(div uuid.UUID, mission string) *httptest.ResponseRecorder {
		body := `{"division_id":"` + div.String() + `","year":` + year + `,"name":"Obj"`
		if mission != "" {
			body += `,"mission_id":"` + mission + `"`
		}
		return do(h, idemReq(http.MethodPost, "/api/v1/objectives", f.cookie, body+`}`))
	}
	fieldCode(t, create(divEmpty, ""), "mission_id", objectives.CodeDivisionHasNoMissions)
	fieldCode(t, create(divEmpty, m1.String()), "mission_id", objectives.CodeDivisionHasNoMissions)
	fieldCode(t, create(divA, ""), "mission_id", "required")
	fieldCode(t, create(divA, mB.String()), "mission_id", "not_found")           // other division
	fieldCode(t, create(divA, otherMission.String()), "mission_id", "not_found") // other tenant
	fieldCode(t, create(divA, archivedA.String()), "mission_id", "not_allowed")  // archived
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM objectives`); n != 0 {
		t.Fatalf("rejected creates wrote %d objectives", n)
	}

	type objJSON struct {
		ID      string      `json:"id"`
		Mission missionJSON `json:"mission"`
	}
	w := create(divA, m1.String())
	o := decodeJSON[objJSON](t, w, http.StatusCreated)
	if o.Mission.ID != m1.String() || o.Mission.Number == nil || *o.Mission.Number != 1 || o.Mission.Text != "First" {
		t.Fatalf("created objective mission = %+v", o.Mission)
	}
	path := "/api/v1/objectives/" + o.ID
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'objective.create' AND after->>'mission_id' = $1`, m1.String()); n != 1 {
		t.Fatal("objective.create audit lacks mission_id")
	}

	// Changing the mission: same rules; the current version is "1".
	for _, c := range []struct{ id, code string }{
		{mB.String(), "not_found"}, {otherMission.String(), "not_found"}, {archivedA.String(), "not_allowed"},
	} {
		fieldCode(t, do(h, withIfMatch(http.MethodPatch, path, f.cookie, `{"mission_id":"`+c.id+`"}`, "1")), "mission_id", c.code)
	}
	o = decodeJSON[objJSON](t, do(h, withIfMatch(http.MethodPatch, path, f.cookie, `{"mission_id":"`+m2.String()+`"}`, "1")), http.StatusOK)
	if o.Mission.ID != m2.String() {
		t.Fatalf("mission not changed: %+v", o.Mission)
	}

	// Archiving the objective's mission keeps the objective valid and editable.
	if w := do(h, withIfMatch(http.MethodPatch, "/api/v1/divisions/"+divA.String(), f.cookie, `{"missions":[{"id":"`+m1.String()+`","text":"First"}]}`, "1")); w.Code != http.StatusOK {
		t.Fatalf("archive m2 = %d %s", w.Code, w.Body)
	}
	o = decodeJSON[objJSON](t, do(h, req(http.MethodGet, path, staffC, "")), http.StatusOK)
	if o.Mission.ID != m2.String() || o.Mission.Number != nil || o.Mission.ArchivedAt == nil {
		t.Fatalf("archived mission of objective = %+v", o.Mission)
	}
	if w := do(h, withIfMatch(http.MethodPatch, path, f.cookie, `{"name":"Renamed","mission_id":"`+m2.String()+`"}`, "2")); w.Code != http.StatusOK {
		t.Fatalf("edit with archived current mission = %d %s", w.Code, w.Body)
	}

	// ?mission_id= filters; another tenant's mission id matches nothing.
	if ids := listIDs(t, do(h, req(http.MethodGet, "/api/v1/objectives?mission_id="+m2.String(), f.cookie, ""))); !slices.Equal(ids, []string{o.ID}) {
		t.Fatalf("mission filter = %v", ids)
	}
	for _, m := range []uuid.UUID{m1, otherMission} {
		if ids := listIDs(t, do(h, req(http.MethodGet, "/api/v1/objectives?mission_id="+m.String(), f.cookie, ""))); len(ids) != 0 || slices.Contains(ids, otherObj.String()) {
			t.Fatalf("mission filter %s = %v", m, ids)
		}
	}

	// Mission summary: readable division only; active missions in order, then
	// the archived mission that still has an objective this year.
	type summaryJSON struct {
		Items []struct {
			Mission        missionJSON `json:"mission"`
			ObjectiveCount int         `json:"objective_count"`
			Achievement    *float64    `json:"achievement"`
		} `json:"items"`
	}
	sp := "/api/v1/divisions/" + divA.String() + "/mission-summary?year=" + year
	s := decodeJSON[summaryJSON](t, do(h, req(http.MethodGet, sp, staffC, "")), http.StatusOK)
	if len(s.Items) != 2 || s.Items[0].Mission.ID != m1.String() || s.Items[0].ObjectiveCount != 0 ||
		s.Items[1].Mission.ID != m2.String() || s.Items[1].ObjectiveCount != 1 || s.Items[1].Achievement != nil {
		t.Fatalf("summary = %+v", s)
	}
	problemOf(t, do(h, req(http.MethodGet, sp, supBC, "")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/divisions/"+otherDiv.String()+"/mission-summary", f.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
	// Another tenant's division (and its missions) is never readable.
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/divisions/"+otherDiv.String(), f.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
}
