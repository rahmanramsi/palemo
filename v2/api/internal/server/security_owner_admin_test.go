package server_test

import (
	"encoding/json/v2"
	"net/http"
	"testing"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/server"
)

// Owner decision 2026-12-13 #1: admins do not create projects — 403 for a
// plain and a template create, also when the admin is a division member;
// the /me and division flags say so; managers keep the right.
func TestAdminCannotCreateProjects(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	div := f.seedDivision(t, f.tenant, "Ops")
	f.seedTeam(t, f.tenant, div, "Core", f.admin) // admin is also a member
	tpl := f.seedTemplate(t, f.tenant, f.admin, "Launch")
	plain := `{"division_id":"` + div.String() + `","name":"P","start_date":"2026-07-01","finish_date":"2026-07-31"}`
	fromTpl := `{"division_id":"` + div.String() + `","name":"T","start_date":"2026-07-01","finish_date":"2026-07-31","template_id":"` + tpl.String() + `"}`
	for key, body := range map[string]string{"plain": plain, "template": fromTpl} {
		problemOf(t, do(h, idempotent(req(http.MethodPost, "/api/v1/projects", f.cookie, body), "admin-"+key)), http.StatusForbidden, "forbidden")
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM projects`); n != 0 {
		t.Fatalf("%d projects created by an admin", n)
	}

	flags := func(cookie, path string) map[string]any {
		t.Helper()
		w := do(h, req(http.MethodGet, path, cookie, ""))
		if w.Code != http.StatusOK {
			t.Fatalf("GET %s = %d %s", path, w.Code, w.Body)
		}
		var m struct {
			Permissions map[string]any `json:"permissions"`
		}
		if err := json.Unmarshal(w.Body.Bytes(), &m); err != nil {
			t.Fatal(err)
		}
		return m.Permissions
	}
	if v := flags(f.cookie, "/api/v1/me")["create_projects"]; v != false {
		t.Errorf("admin /me create_projects = %v, want false", v)
	}
	if v := flags(f.cookie, "/api/v1/divisions/"+div.String())["can_create_project"]; v != false {
		t.Errorf("admin division can_create_project = %v, want false", v)
	}

	mgrCookie := f.login(t, f.addUser(t, f.tenant, "mgr@example.test", "manager"))
	if v := flags(mgrCookie, "/api/v1/me")["create_projects"]; v != true {
		t.Errorf("manager /me create_projects = %v, want true", v)
	}
	if w := do(h, idempotent(req(http.MethodPost, "/api/v1/projects", mgrCookie, fromTpl), "mgr-template")); w.Code != http.StatusCreated {
		t.Fatalf("manager create from template = %d %s", w.Code, w.Body)
	}
}
