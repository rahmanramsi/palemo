package server_test

import (
	"net/http"
	"testing"

	"github.com/palemo/palemo/api/internal/personalscore"
	"github.com/palemo/palemo/api/internal/platform/httpx"
)

func TestSupervisorReadsTheScoreOfEveryMemberOnlyWhileTheyAreAMember(t *testing.T) {
	t.Parallel()
	w := newPsWorld(t)
	h := w.at(t, "2026-01-10")
	otherTenant := w.db.SeedTenant(t, "Other")
	foreign := w.loginIn(t, otherTenant, w.addUser(t, otherTenant, "ps-foreign3@example.test", "admin"))
	divC := w.seedDivision(t, w.tenant, "Gamma")
	supCUser := w.addUser(t, w.tenant, "ps-supc@example.test", "")
	w.addMember(t, w.tenant, divC, supCUser, "supervisor")
	admin, supA, supB, supC, ann := w.cookie, w.login(t, w.supA), w.login(t, w.supB), w.login(t, supCUser), w.login(t, w.ann)
	member := w.addUser(t, w.tenant, "ps-member@example.test", "")
	w.addMember(t, w.tenant, w.divB, member, "staff")
	w.kpi(t, w.divB, w.objB, pct(90), member)
	followed := w.kpi(t, w.divA, w.objA, pct(1), member)
	w.exec(t, w.tenant, `UPDATE kpis SET tracking_only = true WHERE id = $1`, followed)

	membership := "/api/v1/divisions/" + w.divA.String() + "/members/" + member.String()
	check := func(cookie string) *http.Request {
		return dsIdem(http.MethodPost, psPath(member, "/check"), cookie, `{"year":2025,"division_id":"`+w.divA.String()+`"}`)
	}
	hidden := func(when string, cookies map[string]string) {
		t.Helper()
		for who, cookie := range cookies {
			if got := do(h, req(http.MethodGet, psPath(member, "?year=2025"), cookie, "")).Code; got != http.StatusNotFound {
				t.Errorf("%s: %s reads the score = %d, want 404", when, who, got)
			}
		}
	}
	outsiders := map[string]string{"supervisor C": supC, "a colleague": ann, "the admin of another tenant": foreign}
	closedToA := func(when string) {
		t.Helper()
		hidden(when, map[string]string{"supervisor A": supA})
		problemOf(t, do(h, check(supA)), http.StatusNotFound, httpx.CodeNotFound)
		if _, ok := w.people(t, h, supA, w.divA)[member]; ok {
			t.Errorf("%s: supervisor A has the person in the list", when)
		}
	}
	openToA := func(when string) {
		t.Helper()
		got := psGet(t, h, supA, member)
		wantNumber(t, when+": score for supervisor A", got.Score, pct(90))
		rest, err := got.OtherDivisions.Get()
		if err != nil || rest.KpiCount != 1 || len(got.Kpis) != 0 {
			t.Errorf("%s: supervisor A gets %d KPI rows and %+v (%v) of other divisions, want only a summary of 1", when, len(got.Kpis), rest, err)
		}
		row, ok := w.people(t, h, supA, w.divA)[member]
		if !ok {
			t.Fatalf("%s: supervisor A does not have the member in the list", when)
		}
		wantNumber(t, when+": score in the list", row.Score, pct(90))
		if n := len(psGet(t, h, supB, member).Kpis); n != 1 {
			t.Errorf("%s: supervisor B sees %d KPIs, want 1", when, n)
		}
		hidden(when, outsiders)
	}

	closedToA("before joining")
	hidden("before joining", outsiders)
	mustStatus(t, do(h, dsIdem(http.MethodPut, membership, supA, `{"role":"staff"}`)), http.StatusOK)
	if n := w.countRows(t, w.tenant, `SELECT count(*) FROM audit_events WHERE action = 'division.member_add'
		AND actor_id = '`+w.supA.String()+`' AND after->>'user_id' = '`+member.String()+`'`); n != 1 {
		t.Errorf("adding the member left %d audit events of supervisor A, want 1", n)
	}
	openToA("member")
	mustStatus(t, do(h, check(supA)), http.StatusOK)
	for who, cookie := range outsiders {
		if got := do(h, check(cookie)).Code; got != http.StatusForbidden && got != http.StatusNotFound {
			t.Errorf("%s checks the score = %d, want a refusal", who, got)
		}
	}

	body := psSetBody(psGet(t, h, admin, member), "")
	mustStatus(t, do(h, dsIdem(http.MethodPost, psPath(member, "/set"), supA, body)), http.StatusForbidden)
	mustStatus(t, do(h, dsIdem(http.MethodPost, psPath(member, "/set"), admin, body)), http.StatusOK)
	openToA("set")
	problemOf(t, do(h, check(supA)), http.StatusConflict, personalscore.CodeLocked)

	mustStatus(t, do(h, req(http.MethodDelete, membership, supA, "")), http.StatusNoContent)
	closedToA("after leaving")
	if got := psGet(t, h, supB, member); len(got.Kpis) != 1 {
		t.Errorf("supervisor B sees %d KPIs after the person left the other division, want 1", len(got.Kpis))
	}
}
