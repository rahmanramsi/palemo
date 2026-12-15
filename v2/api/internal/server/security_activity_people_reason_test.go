package server_test

import (
	"net/http"
	"testing"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/server"
)

type activityPersonJSON struct {
	UserID string  `json:"user_id"`
	Name   *string `json:"name"`
	Role   string  `json:"role"`
}

type activityPeoplePage struct {
	Items []struct {
		Action  string `json:"action"`
		Changes []struct {
			Field        string                `json:"field"`
			Before       any                   `json:"before"`
			After        any                   `json:"after"`
			BeforePeople *[]activityPersonJSON `json:"before_people"`
			AfterPeople  *[]activityPersonJSON `json:"after_people"`
		} `json:"changes"`
	} `json:"items"`
}

func TestProjectActivityShowsCancellationReasonAndPeopleWithNamesAndRoles(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div, divB := f.seedDivision(t, f.tenant, "Ops"), f.seedDivision(t, f.tenant, "Other")
	member := f.addUser(t, f.tenant, "member@example.test", "staff")
	reviewer := f.addUser(t, f.tenant, "reviewer@example.test", "staff")
	outsider := f.addUser(t, f.tenant, "outsider@example.test", "staff")
	f.seedTeam(t, f.tenant, div, "Ops Team", member, reviewer)
	f.seedTeam(t, f.tenant, divB, "Other Team", outsider)
	prj := f.seedProject(t, f.tenant, div, f.admin, "Launch")
	path := "/api/v1/projects/" + prj.String()

	mustStatus(t, do(h, withIfMatch(http.MethodPut, path+"/people", f.cookie,
		`{"people":[{"user_id":"`+member.String()+`","role":"member"}]}`, "1")), http.StatusOK)
	mustStatus(t, do(h, withIfMatch(http.MethodPut, path+"/people", f.cookie,
		`{"people":[{"user_id":"`+reviewer.String()+`","role":"reviewer"}]}`, "2")), http.StatusOK)
	mustStatus(t, do(h, withIfMatch(http.MethodPatch, path, f.cookie, `{"status":"cancelled","status_reason":"No budget"}`, "3")), http.StatusOK)

	page := decodeJSON[activityPeoplePage](t, do(h, req(http.MethodGet, path+"/activity", f.login(t, member), "")), http.StatusOK)
	var sawReason, sawPeopleSwap bool
	for _, e := range page.Items {
		for _, c := range e.Changes {
			switch {
			case c.Field == "status_reason":
				sawReason = c.After == "No budget" && c.Before == nil
			case c.Field == "people" && c.BeforePeople != nil && c.AfterPeople != nil && len(*c.BeforePeople) == 1 && len(*c.AfterPeople) == 1:
				before, after := (*c.BeforePeople)[0], (*c.AfterPeople)[0]
				sawPeopleSwap = before.UserID == member.String() && before.Role == "member" && before.Name != nil && *before.Name != "" &&
					after.UserID == reviewer.String() && after.Role == "reviewer" && after.Name != nil && *after.Name != ""
			case c.Field != "people" && (c.BeforePeople != nil || c.AfterPeople != nil):
				t.Errorf("%s %s: people arrays on a non-people field", e.Action, c.Field)
			}
		}
	}
	if !sawReason {
		t.Errorf("cancellation reason not in project activity: %+v", page.Items)
	}
	if !sawPeopleSwap {
		t.Errorf("people change lacks names/roles: %+v", page.Items)
	}
	mustStatus(t, do(h, req(http.MethodGet, path+"/activity", f.login(t, outsider), "")), http.StatusNotFound)
}

func TestAuditEventsNameTheirEntity(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	mustStatus(t, do(h, idemReq(http.MethodPost, "/api/v1/divisions", f.cookie, `{"name":"Finance Division"}`)), http.StatusCreated)
	page := decodeJSON[struct {
		Items []struct {
			EntityType string  `json:"entity_type"`
			EntityName *string `json:"entity_name"`
		} `json:"items"`
	}](t, do(h, req(http.MethodGet, "/api/v1/audit?entity_type=division", f.cookie, "")), http.StatusOK)
	if len(page.Items) == 0 {
		t.Fatal("no division audit events")
	}
	for _, e := range page.Items {
		if e.EntityType != "division" || e.EntityName == nil || *e.EntityName != "Finance Division" {
			t.Errorf("division audit event entity_name = %v", e.EntityName)
		}
	}
}

func TestMeDefaultDivisionIsTheFirstSupervisedThenFirstTeamDivision(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	first, later, archived := f.seedDivision(t, f.tenant, "Zeta Operations"), f.seedDivision(t, f.tenant, "Alpha Projects"),
		f.seedDivision(t, f.tenant, "Archived")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	f.exec(t, f.tenant, `INSERT INTO division_supervisors (tenant_id, division_id, user_id, created_by, created_at)
		VALUES ($1, $2, $4, $5, now() - interval '3 days'), ($1, $3, $4, $5, now() - interval '1 day'),
		       ($1, $6, $4, $5, now() - interval '9 days')`, f.tenant, first, later, sup, f.admin, archived)
	f.exec(t, f.tenant, `UPDATE divisions SET archived_at = now() WHERE id = $1`, archived)
	f.seedTeam(t, f.tenant, later, "Alpha Team", staff)

	type me struct {
		DefaultDivisionID *string `json:"default_division_id"`
	}
	for name, c := range map[string]struct {
		cookie string
		want   *string
	}{
		"supervisor": {f.login(t, sup), new(first.String())},
		"staff":      {f.login(t, staff), new(later.String())},
		"admin":      {f.cookie, nil},
	} {
		got := decodeJSON[me](t, do(h, req(http.MethodGet, "/api/v1/me", c.cookie, "")), http.StatusOK)
		if (got.DefaultDivisionID == nil) != (c.want == nil) || (c.want != nil && *got.DefaultDivisionID != *c.want) {
			t.Errorf("%s default_division_id = %v, want %v", name, got.DefaultDivisionID, c.want)
		}
	}
}
