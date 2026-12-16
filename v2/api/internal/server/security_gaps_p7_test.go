package server_test

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/json/v2"
	"net/http"
	"slices"
	"strings"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/audit"
	ecopaconfig "github.com/palemo/palemo/v2/api/internal/ecopa/config"
	"github.com/palemo/palemo/v2/api/internal/ecopa/reconcile"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/platform/jobs"
	"github.com/palemo/palemo/v2/api/internal/platform/secretbox"
	"github.com/palemo/palemo/v2/api/internal/server"
)

func decodeAny(t *testing.T, b []byte) map[string]any {
	t.Helper()
	var m map[string]any
	if err := json.Unmarshal(b, &m); err != nil {
		t.Fatalf("decode %s: %v", b, err)
	}
	return m
}

func TestGapsObjectiveDivisionNameAndTeamFlags(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	divA := f.seedDivision(t, f.tenant, "Finance")
	divB := f.seedDivision(t, f.tenant, "Ops")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	otherStaff := f.addUser(t, f.tenant, "other@example.test", "staff")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	mgr := f.addUser(t, f.tenant, "mgr@example.test", "manager")
	f.seedTeam(t, f.tenant, divA, "Team A", staff)
	f.seedTeam(t, f.tenant, divB, "Team B", otherStaff)
	f.seedSupervisor(t, f.tenant, divA, sup, f.admin)
	obj := f.seedObjective(t, f.tenant, divA, f.admin, 2026, "Grow")

	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	otherDiv := f.seedDivision(t, other, "Theirs")
	otherObj := f.seedObjective(t, other, otherDiv, otherAdmin, 2026, "Theirs")

	for _, who := range []struct {
		name   string
		cookie string
		teams  bool
	}{
		{"admin", f.cookie, true},
		{"manager", f.login(t, mgr), false},
		{"supervisor", f.login(t, sup), false},
		{"staff", f.login(t, staff), false},
	} {
		t.Run(who.name, func(t *testing.T) {
			w := do(h, req(http.MethodGet, "/api/v1/objectives/"+obj.String(), who.cookie, ""))
			if w.Code != http.StatusOK {
				t.Fatalf("objective = %d %s", w.Code, w.Body)
			}
			if got := decodeAny(t, w.Body.Bytes())["division_name"]; got != "Finance" {
				t.Fatalf("division_name = %v", got)
			}
			problemOf(t, do(h, req(http.MethodGet, "/api/v1/objectives/"+otherObj.String(), who.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)

			w = do(h, req(http.MethodGet, "/api/v1/divisions/"+divA.String(), who.cookie, ""))
			if w.Code != http.StatusOK {
				t.Fatalf("division = %d %s", w.Code, w.Body)
			}
			perms, _ := decodeAny(t, w.Body.Bytes())["permissions"].(map[string]any)
			if perms["can_manage_teams"] != who.teams {
				t.Fatalf("can_manage_teams = %v; want %v", perms["can_manage_teams"], who.teams)
			}
		})
	}
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/objectives/"+obj.String(), f.login(t, otherStaff), "")), http.StatusNotFound, httpx.CodeNotFound)
}

func TestGapsProjectTypesForProjectCreators(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	ctx := context.Background()
	divA := f.seedDivision(t, f.tenant, "A")
	divB := f.seedDivision(t, f.tenant, "B")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	loner := f.addUser(t, f.tenant, "loner@example.test", "staff")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	mgr := f.addUser(t, f.tenant, "mgr@example.test", "manager")
	f.seedTeam(t, f.tenant, divA, "Team A", staff)
	f.seedSupervisor(t, f.tenant, divA, sup, f.admin)
	pa := f.seedProject(t, f.tenant, divA, f.admin, "PA")
	pb := f.seedProject(t, f.tenant, divB, f.admin, "PB")
	tpl := f.seedTemplate(t, f.tenant, f.admin, "Tpl")
	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	otherDiv := f.seedDivision(t, other, "X")
	op := f.seedProject(t, other, otherDiv, otherAdmin, "Theirs")
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `UPDATE projects SET type = 'Alpha' WHERE id = $1`, pa); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE projects SET type = 'Beta' WHERE id = $1`, pb); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `UPDATE project_templates SET project_type = 'Gamma' WHERE id = $1`, tpl)
		return err
	})
	f.db.Seed(t, other, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE projects SET type = 'Secret' WHERE id = $1`, op)
		return err
	})

	types := func(t *testing.T, cookie string) []string {
		t.Helper()
		w := do(h, req(http.MethodGet, "/api/v1/project-types", cookie, ""))
		if w.Code != http.StatusOK {
			t.Fatalf("project-types = %d %s", w.Code, w.Body)
		}
		var l struct {
			Items []string `json:"items"`
		}
		if err := json.Unmarshal(w.Body.Bytes(), &l); err != nil {
			t.Fatal(err)
		}
		return l.Items
	}
	suggest := func(t *testing.T, cookie string) bool {
		t.Helper()
		w := do(h, req(http.MethodGet, "/api/v1/me", cookie, ""))
		perms, _ := decodeAny(t, w.Body.Bytes())["permissions"].(map[string]any)
		v, ok := perms["suggest_project_types"].(bool)
		if !ok {
			t.Fatalf("suggest_project_types missing: %s", w.Body)
		}
		return v
	}
	for _, who := range []struct {
		name   string
		cookie string
		want   []string
	}{
		{"admin", f.cookie, []string{"Alpha", "Beta", "Gamma"}},
		{"manager", f.login(t, mgr), []string{"Alpha", "Beta", "Gamma"}},
		{"supervisor", f.login(t, sup), []string{"Alpha", "Gamma"}},
		{"staff", f.login(t, staff), []string{"Alpha", "Gamma"}},
	} {
		t.Run(who.name, func(t *testing.T) {
			if got := types(t, who.cookie); !slices.Equal(got, who.want) {
				t.Fatalf("types = %v; want %v", got, who.want)
			}
			if !suggest(t, who.cookie) {
				t.Fatal("suggest_project_types = false")
			}
		})
	}
	lc := f.login(t, loner)
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/project-types", lc, "")), http.StatusForbidden, httpx.CodeForbidden)
	if suggest(t, lc) {
		t.Fatal("suggest_project_types = true without project creation rights")
	}
}

func TestGapsPeopleTeamsAndPlatformAdminFlag(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	ctx := context.Background()
	divA := f.seedDivision(t, f.tenant, "A")
	divB := f.seedDivision(t, f.tenant, "B")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	otherStaff := f.addUser(t, f.tenant, "other@example.test", "staff")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	mgr := f.addUser(t, f.tenant, "mgr@example.test", "manager")
	tz := f.seedTeam(t, f.tenant, divA, "Zeta", staff)
	ta := f.seedTeam(t, f.tenant, divA, "Alpha", staff, sup)
	f.seedTeam(t, f.tenant, divB, "Bravo", staff, otherStaff)
	f.seedSupervisor(t, f.tenant, divA, sup, f.admin)
	other := f.db.SeedTenant(t, "Other")
	otherDiv := f.seedDivision(t, other, "X")

	type item struct {
		ID    uuid.UUID `json:"id"`
		Teams *[]struct {
			ID   uuid.UUID `json:"id"`
			Name string    `json:"name"`
		} `json:"teams"`
	}
	people := func(t *testing.T, cookie, query string) []item {
		t.Helper()
		w := do(h, req(http.MethodGet, "/api/v1/people"+query, cookie, ""))
		if w.Code != http.StatusOK {
			t.Fatalf("people = %d %s", w.Code, w.Body)
		}
		var l struct {
			Items []item `json:"items"`
		}
		if err := json.Unmarshal(w.Body.Bytes(), &l, json.RejectUnknownMembers(false)); err != nil {
			t.Fatal(err)
		}
		return l.Items
	}
	for _, who := range []struct{ name, cookie string }{
		{"admin", f.cookie}, {"manager", f.login(t, mgr)}, {"supervisor", f.login(t, sup)}, {"staff", f.login(t, staff)},
	} {
		t.Run(who.name, func(t *testing.T) {
			items := people(t, who.cookie, "?division_id="+divA.String())
			var found bool
			for _, it := range items {
				if it.Teams == nil {
					t.Fatalf("item %s without teams", it.ID)
				}
				if it.ID == staff {
					found = true
					ts := *it.Teams
					if len(ts) != 2 || ts[0].ID != ta || ts[1].ID != tz || ts[0].Name != "Alpha" {
						t.Fatalf("staff teams = %+v; want Alpha, Zeta", ts)
					}
				}
			}
			if !found {
				t.Fatal("staff not listed in division A")
			}
			for _, it := range people(t, who.cookie, "") {
				if it.Teams != nil {
					t.Fatalf("teams present without division_id: %+v", it)
				}
			}
			if items := people(t, who.cookie, "?division_id="+otherDiv.String()); len(items) != 0 {
				t.Fatalf("other tenant's division listed %d people", len(items))
			}
		})
	}
	if items := people(t, f.login(t, otherStaff), "?division_id="+divA.String()); len(items) != 0 {
		t.Fatalf("other-division staff sees %d people of A", len(items))
	}

	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE users SET platform_admin = true WHERE id = $1`, staff)
		return err
	})
	w := do(h, req(http.MethodGet, "/api/v1/users/"+staff.String(), f.cookie, ""))
	if w.Code != http.StatusOK || decodeAny(t, w.Body.Bytes())["is_platform_admin"] != true {
		t.Fatalf("user = %d %s", w.Code, w.Body)
	}
	w = do(h, req(http.MethodGet, "/api/v1/users/"+mgr.String(), f.cookie, ""))
	if decodeAny(t, w.Body.Bytes())["is_platform_admin"] != false {
		t.Fatalf("manager is_platform_admin: %s", w.Body)
	}
	w = do(h, withIfMatch(http.MethodPatch, "/api/v1/users/"+mgr.String(), f.cookie, `{"is_platform_admin":true}`, "1"))
	if w.Code != http.StatusUnprocessableEntity && w.Code != http.StatusBadRequest {
		t.Fatalf("PATCH is_platform_admin = %d %s", w.Code, w.Body)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM users WHERE id = $1 AND platform_admin`, mgr); n != 0 {
		t.Fatal("is_platform_admin was set through PATCH")
	}
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/users/"+staff.String(), f.login(t, mgr), "")), http.StatusForbidden, httpx.CodeForbidden)
}

func TestGapsAuditRefs(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	divA := f.seedDivision(t, f.tenant, "Finance")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	other := f.db.SeedTenant(t, "Other")
	otherUser := f.addUser(t, other, "secret@other.test", "admin")
	gone := uuid.NewV7()
	f.recordAudit(t, f.tenant, f.admin, audit.Event{Action: "task.update", EntityType: audit.EntityDivision, EntityID: divA,
		Before: audit.Fields{"assignee_id": staff.String()},
		After: audit.Fields{"assignee_id": otherUser.String(), "division_id": divA.String(),
			"people": []any{staff.String() + ":member"}, "missing": gone.String(), "note": "not an id"}})

	w := do(h, req(http.MethodGet, "/api/v1/audit?entity_type=division&entity_id="+divA.String(), f.cookie, ""))
	if w.Code != http.StatusOK {
		t.Fatalf("audit = %d %s", w.Code, w.Body)
	}
	var page struct {
		Items []struct {
			ID   uuid.UUID `json:"id"`
			Refs map[string]struct {
				Type string `json:"type"`
				Name string `json:"name"`
			} `json:"refs"`
		} `json:"items"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &page, json.RejectUnknownMembers(false)); err != nil || len(page.Items) != 1 {
		t.Fatalf("audit page = %s (%v)", w.Body, err)
	}
	refs := page.Items[0].Refs
	if r := refs[staff.String()]; r.Type != "user" || r.Name == "" {
		t.Fatalf("staff ref = %+v (%v)", r, refs)
	}
	if r := refs[divA.String()]; r.Type != "division" || r.Name != "Finance" {
		t.Fatalf("division ref = %+v", r)
	}
	if _, ok := refs[otherUser.String()]; ok {
		t.Fatal("another tenant's user resolved in refs")
	}
	if _, ok := refs[gone.String()]; ok || len(refs) != 2 {
		t.Fatalf("refs = %v; want exactly staff and division", refs)
	}
	if body := w.Body.String(); slices.ContainsFunc([]string{"staff@example.test", "secret@other.test"}, func(s string) bool { return strings.Contains(body, s) }) {
		t.Fatal("email in audit response")
	}
	w = do(h, req(http.MethodGet, "/api/v1/audit/"+page.Items[0].ID.String(), f.cookie, ""))
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), `"`+divA.String()+`":{"name":"Finance","type":"division"}`) {
		t.Fatalf("audit event = %d %s", w.Code, w.Body)
	}
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/audit", f.login(t, staff), "")), http.StatusForbidden, httpx.CodeForbidden)
}

func TestGapsMeLocalePreference(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	me := func(t *testing.T, method, body, acceptLang string) map[string]any {
		t.Helper()
		r := req(method, "/api/v1/me", f.cookie, body)
		if acceptLang != "" {
			r.Header.Set("Accept-Language", acceptLang)
		}
		w := do(h, r)
		if w.Code != http.StatusOK {
			t.Fatalf("%s /me = %d %s", method, w.Code, w.Body)
		}
		return decodeAny(t, w.Body.Bytes())
	}
	if m := me(t, http.MethodGet, "", "id-ID,id;q=0.9"); m["locale"] != "en" || m["locale_preference"] != "en" {
		t.Fatalf("default: locale %v preference %v", m["locale"], m["locale_preference"])
	}
	if m := me(t, http.MethodPatch, `{"locale":null}`, "id-ID,id;q=0.9,en;q=0.5"); m["locale"] != "id" || m["locale_preference"] != nil {
		t.Fatalf("after null: locale %v preference %v", m["locale"], m["locale_preference"])
	}
	if m := me(t, http.MethodGet, "", "fr-FR, en;q=0.4"); m["locale"] != "en" || m["locale_preference"] != nil {
		t.Fatalf("follow, en: locale %v", m["locale"])
	}
	if m := me(t, http.MethodGet, "", ""); m["locale"] != "en" {
		t.Fatalf("follow, no header: locale %v", m["locale"])
	}
	if m := me(t, http.MethodPatch, `{"locale":"id"}`, "en"); m["locale"] != "id" || m["locale_preference"] != "id" {
		t.Fatalf("explicit: locale %v preference %v", m["locale"], m["locale_preference"])
	}
	if w := do(h, req(http.MethodPatch, "/api/v1/me", f.cookie, `{"locale":"fr"}`)); w.Code != http.StatusUnprocessableEntity && w.Code != http.StatusBadRequest {
		t.Fatalf("invalid locale = %d %s", w.Code, w.Body)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE entity_id = $1 AND after ? 'locale' AND after->'locale' = 'null'::jsonb`, f.admin); n != 1 {
		t.Fatalf("audit events with locale null = %d; want 1", n)
	}
}

func TestMeWorkspaceTabsPreferenceIsOwnAndAudited(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	me := func(t *testing.T, cookie, method, body string) map[string]any {
		t.Helper()
		w := do(h, req(method, "/api/v1/me", cookie, body))
		if w.Code != http.StatusOK {
			t.Fatalf("%s /me = %d %s", method, w.Code, w.Body)
		}
		return decodeAny(t, w.Body.Bytes())
	}
	staff := f.addUser(t, f.tenant, "tabs-staff@example.test", "staff")
	staffCookie := f.login(t, staff)
	if m := me(t, f.cookie, http.MethodGet, ""); m["workspace_tabs"] != true {
		t.Fatalf("default workspace_tabs = %v; want true", m["workspace_tabs"])
	}
	if m := me(t, f.cookie, http.MethodPatch, `{"workspace_tabs":false}`); m["workspace_tabs"] != false {
		t.Fatalf("after disable = %v", m["workspace_tabs"])
	}
	if m := me(t, f.cookie, http.MethodPatch, `{"theme":"dark"}`); m["workspace_tabs"] != false || m["theme"] != "dark" {
		t.Fatalf("theme change kept workspace_tabs = %v theme %v", m["workspace_tabs"], m["theme"])
	}
	if m := me(t, staffCookie, http.MethodGet, ""); m["workspace_tabs"] != true {
		t.Fatalf("another user's preference leaked: %v", m["workspace_tabs"])
	}
	if w := do(h, req(http.MethodPatch, "/api/v1/me", f.cookie, `{"workspace_tabs":"yes"}`)); w.Code != http.StatusBadRequest && w.Code != http.StatusUnprocessableEntity {
		t.Fatalf("invalid workspace_tabs = %d %s", w.Code, w.Body)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE entity_id = $1 AND before->'workspace_tabs' = 'true'::jsonb AND after->'workspace_tabs' = 'false'::jsonb`, f.admin); n != 1 {
		t.Fatalf("audit events disabling workspace tabs = %d; want 1", n)
	}
}

func TestGapsEcopaCodes(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	ctx := context.Background()
	key := make([]byte, 32)
	_, _ = rand.Read(key)
	kr, err := secretbox.ParseKeyring("k1:" + base64.StdEncoding.EncodeToString(key))
	if err != nil {
		t.Fatal(err)
	}
	store := ecopaconfig.NewStore(f.db.App, kr)
	reg := jobs.NewRegistry()
	reconcile.Register(reg, reconcile.Deps{})
	jc, err := jobs.Start(ctx, f.db.App, reg, jobs.Options{Run: false})
	if err != nil {
		t.Fatal(err)
	}
	d := f.deps()
	d.Ecopa = &handlers.EcopaDeps{Config: store, Jobs: jc}
	h := f.handler(t, handlers.New(d), server.Options{})
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE users SET platform_admin = true WHERE id = $1`, f.admin)
		return err
	})

	integ := func(t *testing.T) map[string]any {
		t.Helper()
		w := do(h, req(http.MethodGet, "/api/v1/platform/ecopa", f.cookie, ""))
		if w.Code != http.StatusOK {
			t.Fatalf("integration = %d %s", w.Code, w.Body)
		}
		return decodeAny(t, w.Body.Bytes())
	}
	if m := integ(t); m["registration_message_code"] != nil {
		t.Fatalf("fresh install code = %v", m["registration_message_code"])
	}
	if err := store.SetRegistrationMessage(ctx, nil, ecopaconfig.MsgConfiguredManuallyDev, "Dikonfigurasi manual (dev-configure, hanya development)."); err != nil {
		t.Fatal(err)
	}
	if m := integ(t); m["registration_message_code"] != "configured_manually_dev" || m["registration_message"] == nil {
		t.Fatalf("code = %v message = %v", m["registration_message_code"], m["registration_message"])
	}
	if err := store.SetRegistrationMessage(ctx, nil, "", ""); err != nil {
		t.Fatal(err)
	}
	if m := integ(t); m["registration_message_code"] != nil || m["registration_message"] != nil {
		t.Fatalf("cleared: %v", m)
	}

	for k, v := range map[string]string{ecopaconfig.KeyIntegrationStatus: "on", ecopaconfig.KeyRegistrationStatus: "active",
		ecopaconfig.KeyEcopaURL: "https://ecopa.example.test", ecopaconfig.KeyAppSlug: "palemo"} {
		if err := store.Set(ctx, nil, k, v); err != nil {
			t.Fatal(err)
		}
	}
	if err := store.SetSecret(ctx, nil, ecopaconfig.KeyAPIToken, []byte("tok-0123456789abcdef")); err != nil {
		t.Fatal(err)
	}
	r := req(http.MethodPost, "/api/v1/platform/ecopa/reconcile", f.cookie, "")
	r.Header.Set("Idempotency-Key", "gaps-p6-0001")
	if w := do(h, r); w.Code != http.StatusAccepted {
		t.Fatalf("reconcile = %d %s", w.Code, w.Body)
	}
	if _, err := f.db.Owner.Exec(ctx, `UPDATE river_job SET state = 'cancelled', finalized_at = now(),
		errors = ARRAY['{"at":"2026-12-13T00:00:00Z","attempt":1,"error":"JobCancelError: ecopa reconcile: prerequisites not met (integration on, registration active, api_token)","trace":""}'::jsonb],
		metadata = metadata || '{"output":{"checked":0,"revoked":0,"restored":0,"active":0,"pages":0,"rechecks":0,"error_code":"prerequisites_not_met","skip_reason":"api_token_missing"}}'::jsonb
		WHERE kind = 'ecopa_reconcile'`); err != nil {
		t.Fatal(err)
	}
	w := do(h, req(http.MethodGet, "/api/v1/platform/ecopa/reconcile/runs", f.cookie, ""))
	var runs struct {
		Items []map[string]any `json:"items"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &runs); err != nil || len(runs.Items) != 1 {
		t.Fatalf("runs = %d %s", w.Code, w.Body)
	}
	run := runs.Items[0]
	if run["state"] != "cancelled" || run["error_code"] != "prerequisites_not_met" || run["skip_reason"] != "api_token_missing" ||
		run["checked"] != nil || run["error"] == nil {
		t.Fatalf("run = %v", run)
	}
}
