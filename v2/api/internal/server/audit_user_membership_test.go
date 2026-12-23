package server_test

import (
	"encoding/json/v2"
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
)

type auditUserItem struct {
	Action   string         `json:"action"`
	EntityID string         `json:"entity_id"`
	Before   map[string]any `json:"before"`
	After    map[string]any `json:"after"`
}

func auditUserActions(t *testing.T, w *httptest.ResponseRecorder) []auditUserItem {
	t.Helper()
	if w.Code != http.StatusOK {
		t.Fatalf("audit = %d %s", w.Code, w.Body)
	}
	var pg struct {
		Items []auditUserItem `json:"items"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &pg); err != nil {
		t.Fatal(err)
	}
	return pg.Items
}

func TestAuditUserFilterIncludesDivisionMembership(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.dsDivision(t, f.tenant, "Ops")
	subject := f.addUser(t, f.tenant, "subject@example.test", "")
	bystander := f.addUser(t, f.tenant, "bystander@example.test", "")

	for _, step := range []struct {
		user uuid.UUID
		role string
	}{{subject, "staff"}, {subject, "supervisor"}, {bystander, "staff"}, {bystander, "supervisor"}} {
		if w := do(h, withIdemKey(dsMemberPut(div, step.user, f.cookie, "", step.role))); w.Code != http.StatusOK {
			t.Fatalf("put member = %d %s", w.Code, w.Body)
		}
	}

	f.seedTeam(t, f.tenant, div, "Inner", subject)
	if w := do(h, dsMemberDelete(div, subject, f.cookie)); w.Code != http.StatusNoContent {
		t.Fatalf("remove member = %d %s", w.Code, w.Body)
	}

	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	f.recordAudit(t, other, otherAdmin, audit.Event{Action: "division.member_role", EntityType: audit.EntityDivision, EntityID: div,
		After: audit.Fields{"user_id": subject.String(), "role": "staff"}})

	p := "/api/v1/audit?user_id=" + subject.String()
	w := do(h, req(http.MethodGet, p, f.cookie, ""))
	items := auditUserActions(t, w)
	var got []string
	for _, it := range items {
		about := it.After["user_id"]
		if it.Action == "division.member_remove" {
			about = it.Before["user_id"]
		}
		if about != subject.String() || it.EntityID != div.String() {
			t.Fatalf("unrelated event: %+v", it)
		}
		got = append(got, it.Action)
	}
	if !slices.Equal(got, []string{"division.member_release", "division.member_remove", "division.member_role", "division.member_add"}) {
		t.Fatalf("subject activity = %v", got)
	}

	for _, role := range []string{"manager", "supervisor", "staff"} {
		u := f.addUser(t, f.tenant, role+"-audit@example.test", role)
		problemOf(t, do(h, req(http.MethodGet, p, f.login(t, u), "")), http.StatusForbidden, httpx.CodeForbidden)
	}

	ow := do(h, req(http.MethodGet, p, f.loginIn(t, other, otherAdmin), ""))
	if oi := auditUserActions(t, ow); len(oi) != 1 || oi[0].After["role"] != "staff" {
		t.Fatalf("other tenant sees only its own event: %+v", oi)
	}
}
