package server_test

import (
	"encoding/json/v2"
	"net/http"
	"testing"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/server"
)

func TestAdminCannotCreateProjects(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	div := f.seedDivision(t, f.tenant, "Ops")
	plain := `{"division_id":"` + div.String() + `","name":"P","start_date":"2026-07-01","finish_date":"2026-07-31"}`
	problemOf(t, do(h, idempotent(req(http.MethodPost, "/api/v1/projects", f.cookie, plain), "admin-plain")), http.StatusForbidden, "forbidden")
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

	other := f.seedDivision(t, f.tenant, "Other")
	f.addMember(t, f.tenant, div, f.admin, "staff")
	if v := flags(f.cookie, "/api/v1/me")["create_projects"]; v != true {
		t.Errorf("member admin /me create_projects = %v, want true", v)
	}
	if v := flags(f.cookie, "/api/v1/divisions/"+div.String())["can_create_project"]; v != true {
		t.Errorf("member admin division can_create_project = %v, want true", v)
	}
	if v := flags(f.cookie, "/api/v1/divisions/"+other.String())["can_create_project"]; v != false {
		t.Errorf("admin can_create_project in a division it is not a member of = %v, want false", v)
	}
	problemOf(t, do(h, idempotent(req(http.MethodPost, "/api/v1/projects", f.cookie,
		`{"division_id":"`+other.String()+`","name":"O","start_date":"2026-07-01","finish_date":"2026-07-31"}`), "admin-other")), http.StatusForbidden, "forbidden")
	if w := do(h, idempotent(req(http.MethodPost, "/api/v1/projects", f.cookie, plain), "admin-member-plain")); w.Code != http.StatusCreated {
		t.Fatalf("member admin create = %d %s", w.Code, w.Body)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM projects WHERE division_id = $1`, other); n != 0 {
		t.Fatalf("%d projects created by an admin outside its divisions", n)
	}

	mgrCookie := f.login(t, f.addUser(t, f.tenant, "mgr@example.test", "manager"))
	if v := flags(mgrCookie, "/api/v1/me")["create_projects"]; v != true {
		t.Errorf("manager /me create_projects = %v, want true", v)
	}
	if w := do(h, idempotent(req(http.MethodPost, "/api/v1/projects", mgrCookie, plain), "mgr-plain")); w.Code != http.StatusCreated {
		t.Fatalf("manager create = %d %s", w.Code, w.Body)
	}
}
