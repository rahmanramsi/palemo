package server_test

import (
	"context"
	"encoding/json/v2"
	"net/http"
	"testing"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
)

// Permission flags (W3 gap 1) are display hints computed from the same
// authz.Decide as the mutation: a staff member sees can_edit=false exactly
// where the write is 403, /me never offers admin-only navigation, and the
// flags never widen what a list returns (rows of other divisions stay hidden).
func TestPermissionFlagsMatchAuthorization(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	divA, divB := f.seedDivision(t, f.tenant, "A"), f.seedDivision(t, f.tenant, "B")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	mgr := f.addUser(t, f.tenant, "mgr@example.test", "manager")
	f.seedTeam(t, f.tenant, divA, "A Team", staff)
	pa := f.seedProject(t, f.tenant, divA, f.admin, "PA")
	f.seedProject(t, f.tenant, divB, f.admin, "PB")
	staffC, mgrC := f.login(t, staff), f.login(t, mgr)

	type perms struct {
		CanEdit         bool `json:"can_edit"`
		CanDelete       bool `json:"can_delete"`
		CanManagePeople bool `json:"can_manage_people"`
	}
	type project struct {
		ID          string `json:"id"`
		Permissions *perms `json:"permissions"`
	}
	var list struct {
		Items []project `json:"items"`
	}
	w := do(h, req(http.MethodGet, "/api/v1/projects", staffC, ""))
	if err := json.Unmarshal(w.Body.Bytes(), &list); err != nil || w.Code != http.StatusOK {
		t.Fatalf("staff list = %d %s (%v)", w.Code, w.Body, err)
	}
	if len(list.Items) != 1 || list.Items[0].ID != pa.String() {
		t.Fatalf("staff list = %+v, want only PA", list.Items)
	}
	if p := list.Items[0].Permissions; p == nil || p.CanEdit || p.CanDelete || p.CanManagePeople {
		t.Errorf("staff list flags = %+v, want present and all false", p)
	}

	var detail project
	for _, c := range []struct {
		cookie string
		edit   bool
	}{{staffC, false}, {mgrC, true}} {
		w := do(h, req(http.MethodGet, "/api/v1/projects/"+pa.String(), c.cookie, ""))
		if err := json.Unmarshal(w.Body.Bytes(), &detail); err != nil || detail.Permissions == nil {
			t.Fatalf("detail = %d %s (%v)", w.Code, w.Body, err)
		}
		if detail.Permissions.CanEdit != c.edit || detail.Permissions.CanManagePeople != c.edit {
			t.Errorf("detail flags = %+v, want can_edit=can_manage_people=%v", *detail.Permissions, c.edit)
		}
	}
	// The flag agrees with the server's answer.
	problemOf(t, do(h, withIfMatch(http.MethodPatch, "/api/v1/projects/"+pa.String(), staffC, `{"name":"x"}`, "1")),
		http.StatusForbidden, httpx.CodeForbidden)

	type me struct {
		Permissions map[string]bool `json:"permissions"`
	}
	for _, c := range []struct {
		cookie string
		admin  bool
	}{{staffC, false}, {mgrC, false}, {f.cookie, true}} {
		var m me
		w := do(h, req(http.MethodGet, "/api/v1/me", c.cookie, ""))
		if err := json.Unmarshal(w.Body.Bytes(), &m); err != nil || w.Code != http.StatusOK {
			t.Fatalf("/me = %d %s (%v)", w.Code, w.Body, err)
		}
		for _, k := range []string{"view_audit", "manage_tenant", "manage_users"} {
			if got, ok := m.Permissions[k]; !ok || got != c.admin {
				t.Errorf("/me %s = %v (present %v), want %v", k, got, ok, c.admin)
			}
		}
		if c.cookie == staffC && (m.Permissions["manage_templates"] || m.Permissions["manage_organization"]) {
			t.Errorf("staff /me offers manager/admin navigation: %v", m.Permissions)
		}
	}
	// view_audit=false matches listAuditEvents.
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/audit", mgrC, "")), http.StatusForbidden, httpx.CodeForbidden)
}

// AUTHZ-3: /me review_tasks is true for a staff user who is a designated
// reviewer (they can have a review queue), and false before.
func TestMeReviewTasksForDesignatedReviewer(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	div := f.seedDivision(t, f.tenant, "A")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	f.seedTeam(t, f.tenant, div, "A Team", staff)
	prj := f.seedProject(t, f.tenant, div, f.admin, "PA")
	staffC := f.login(t, staff)

	reviewTasks := func() bool {
		t.Helper()
		var m struct {
			Permissions map[string]bool `json:"permissions"`
		}
		w := do(h, req(http.MethodGet, "/api/v1/me", staffC, ""))
		if err := json.Unmarshal(w.Body.Bytes(), &m); err != nil || w.Code != http.StatusOK {
			t.Fatalf("/me = %d %s (%v)", w.Code, w.Body, err)
		}
		return m.Permissions["review_tasks"]
	}
	if reviewTasks() {
		t.Error("staff review_tasks = true without a reviewer role")
	}
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `INSERT INTO project_people (tenant_id, project_id, user_id, role)
			VALUES ($1, $2, $3, 'reviewer')`, f.tenant, prj, staff)
		return err
	})
	if !reviewTasks() {
		t.Error("designated reviewer review_tasks = false")
	}
}
