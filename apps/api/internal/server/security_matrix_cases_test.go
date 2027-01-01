package server_test

import (
	"bytes"
	"context"
	"crypto/rand"
	"image"
	"image/png"
	"net/http"
	"strconv"
	"strings"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
)

type mxBuild func(m *mxWorld, s mxSet, a mxActor) *http.Request

type mxRow struct {
	expect string
	build  mxBuild
	phase  int
	public string
}

const (
	mxEveryone     = "ok ok ok ok ok ok ok ok ok ok"
	mxAdminOnly    = "403 403 403 ok 403 403 403 403 403 ok"
	mxPlatformOnly = "403 403 403 403 403 403 ok 403 403 403"
	mxNobody404    = "404 404 404 404 404 404 404 404 404 404"
	mxNobody401    = "401 401 401 401 401 401 401 401 401 401"
	mxMembers      = "ok ok ok ok"
	mxLeaders      = "403 ok ok ok"
	mxBodyDivision = "ok ok ok ok 404 404 404 404 422 422"
)

func mxGet(path func(m *mxWorld, s mxSet) string) mxBuild {
	return func(m *mxWorld, s mxSet, a mxActor) *http.Request {
		return req(http.MethodGet, path(m, s), a.cookie, "")
	}
}

func mxFixed(path string) mxBuild {
	return mxGet(func(*mxWorld, mxSet) string { return path })
}

func mxIdem(method string, path, body func(m *mxWorld, s mxSet) string) mxBuild {
	return func(m *mxWorld, s mxSet, a mxActor) *http.Request {
		b := ""
		if body != nil {
			b = body(m, s)
		}
		return dsIdem(method, path(m, s), a.cookie, b)
	}
}

func mxText(s string) func(*mxWorld, mxSet) string {
	return func(*mxWorld, mxSet) string { return s }
}

func mxTask(assigned bool, status, method, suffix, body string) mxBuild {
	return func(m *mxWorld, _ mxSet, a mxActor) *http.Request {
		return dsIdem(method, "/api/v1/tasks/"+m.newTask(assigned, status).String()+suffix, a.cookie, body)
	}
}

func mxWrittenDoc(s mxSet) string { return "/api/v1/knowledge/" + s.written.String() + "/document" }

func mxVersion(s mxSet) string { return mxWrittenDoc(s) + "/versions/" + s.writtenVersion.String() }

func mxComment(s mxSet) string {
	return "/api/v1/knowledge/" + s.written.String() + "/comments/" + s.thread.String()
}

func (m *mxWorld) versionOf(tenant uuid.UUID, table string, id uuid.UUID) string {
	var v int32
	m.f.db.Seed(m.t, tenant, func(tx pgx.Tx) error {
		return tx.QueryRow(context.Background(), `SELECT version FROM `+table+` WHERE id = $1`, id).Scan(&v)
	})
	return strconv.Itoa(int(v))
}

func (m *mxWorld) idemMatch(method, path, cookie, body, version string) *http.Request {
	r := dsIdem(method, path, cookie, body)
	r.Header.Set("If-Match", `"`+version+`"`)
	return r
}

func mxPicture(m *mxWorld) []byte {
	pixel := image.NewNRGBA(image.Rect(0, 0, 4, 4))
	_, _ = rand.Read(pixel.Pix)
	var b bytes.Buffer
	if err := png.Encode(&b, pixel); err != nil {
		m.test().Fatal(err)
	}
	return b.Bytes()
}

func (m *mxWorld) setEcopaToken() {
	rw := do(m.h, req(http.MethodPut, "/api/v1/platform/ecopa/api-token", m.actors["platform admin"].cookie, `{"api_token":"`+dsKey()+`"}`))
	if rw.Code >= http.StatusBadRequest {
		m.tt.Fatalf("set the Ecopa token = %d %s", rw.Code, rw.Body)
	}
}

func mxRows() map[string]mxRow {
	year := strconv.Itoa(time.Now().In(mxZone).Year())
	lastYear := strconv.Itoa(time.Now().In(mxZone).Year() - 1)
	inA := func(m *mxWorld) string { return "?division_id=" + m.divA.String() }
	divA := func(m *mxWorld, _ mxSet) string { return "/api/v1/divisions/" + m.divA.String() }
	doc := func(suffix string) mxBuild {
		return mxGet(func(_ *mxWorld, s mxSet) string { return mxWrittenDoc(s) + suffix })
	}
	version := func(suffix string) mxBuild {
		return mxGet(func(_ *mxWorld, s mxSet) string { return mxVersion(s) + suffix })
	}
	know := func(suffix string) mxBuild {
		return mxGet(func(_ *mxWorld, s mxSet) string { return "/api/v1/knowledge/" + s.written.String() + suffix })
	}
	thread := func(expect, method, suffix, body string) mxRow {
		return mxRow{expect: expect, build: mxIdem(method, func(_ *mxWorld, s mxSet) string { return mxComment(s) + suffix }, mxText(body))}
	}
	loginAgain := func(path string) mxBuild {
		return func(m *mxWorld, _ mxSet, a mxActor) *http.Request {
			return req(http.MethodPost, path, m.f.loginIn(m.test(), a.tenant, a.user), "")
		}
	}
	score := func(action, body string, set bool) mxBuild {
		return func(m *mxWorld, _ mxSet, a mxActor) *http.Request {
			person := m.newScoredPerson()
			b := body
			if set {
				m.setScore(person)
			} else {
				b = m.scoreBody(person)
			}
			return dsIdem(http.MethodPost, "/api/v1/people/"+person.String()+"/score/"+action, a.cookie, b)
		}
	}
	teamMatch := func(method, suffix string, body func(m *mxWorld) string) mxBuild {
		return func(m *mxWorld, s mxSet, a mxActor) *http.Request {
			return dsMatch(method, "/api/v1/teams/"+s.team.String()+suffix, a.cookie, body(m), m.versionOf(m.f.tenant, "teams", s.team))
		}
	}
	archive := func(action string) mxBuild {
		return func(m *mxWorld, _ mxSet, a mxActor) *http.Request {
			d := m.divA
			if a.name == "admin" {
				d = m.f.dsDivision(m.test(), m.f.tenant, "Division "+dsKey())
				if action == "unarchive" {
					m.f.exec(m.test(), m.f.tenant, `UPDATE divisions SET archived_at = now() WHERE id = $1`, d)
				}
			}
			return m.idemMatch(http.MethodPost, "/api/v1/divisions/"+d.String()+"/"+action, a.cookie, "", m.versionOf(m.f.tenant, "divisions", d))
		}
	}
	workbook := func(path string) mxBuild {
		return func(m *mxWorld, _ mxSet, a mxActor) *http.Request {
			return dsRaw(http.MethodPost, "/api/v1/divisions/"+m.divA.String()+path+"?year="+year, a.cookie, mxXLSX, m.workbook())
		}
	}
	review := func(state, suffix, body string) mxBuild {
		return func(m *mxWorld, _ mxSet, a mxActor) *http.Request {
			return dsIdem(http.MethodPost, "/api/v1/reviews/"+m.newReview(state).String()+suffix, a.cookie, body)
		}
	}
	unfollow := func(m *mxWorld, a mxActor) (string, *http.Request) {
		task := m.newTask(false, "todo").String()
		return task, dsIdem(http.MethodPost, "/api/v1/me/notifications/unfollow-archive"+inA(m), a.cookie, `{"subject_id":"`+task+`"}`)
	}

	return map[string]mxRow{
		"getLivez":           {expect: mxEveryone, build: mxFixed("/livez"), public: "ok"},
		"getReadyz":          {expect: mxEveryone, build: mxFixed("/readyz"), public: "ok"},
		"ecopaLoginRedirect": {expect: mxEveryone, build: mxFixed("/auth/ecopa/redirect"), public: "ok"},
		"ecopaLoginCallback": {expect: mxEveryone, build: mxFixed("/auth/ecopa/callback?code=x&state=y"), public: "ok"},
		"ecopaWebhook": {expect: mxNobody401, public: "401", build: func(_ *mxWorld, _ mxSet, a mxActor) *http.Request {
			r := req(http.MethodPost, "/webhooks/ecopa", a.cookie, `{"event_id":"e","event_type":"user.updated","data":{}}`)
			r.Header.Set("X-Ecopa-Event", "user.updated")
			r.Header.Set("X-Ecopa-Delivery", uuid.NewV7().String())
			r.Header.Set("X-Ecopa-Signature", "sha256="+strings.Repeat("0", 64))
			return r
		}},
		"oidcBackchannelLogout": {expect: strings.TrimSpace(strings.Repeat("400 ", 10)), public: "400", build: func(_ *mxWorld, _ mxSet, a mxActor) *http.Request {
			r := req(http.MethodPost, "/oidc/backchannel-logout", a.cookie, "logout_token=forged")
			r.Header.Set("Content-Type", "application/x-www-form-urlencoded")
			return r
		}},
		"getAuthConfig":      {expect: mxEveryone, build: mxFixed("/api/v1/auth/config"), public: "ok"},
		"getEcopaOnboarding": {expect: mxNobody401, build: mxFixed("/api/v1/auth/ecopa/onboarding"), public: "401"},
		"createEcopaWorkspace": {expect: mxNobody401, public: "401",
			build: mxIdem(http.MethodPost, mxText("/api/v1/auth/ecopa/onboarding/workspace"), mxText(`{"name":"Taken over"}`))},
		"devLogin": {expect: mxNobody404, public: "404", build: func(_ *mxWorld, _ mxSet, a mxActor) *http.Request {
			return req(http.MethodPost, "/api/v1/auth/dev-login", a.cookie, `{"email":"admin@example.test"}`)
		}},
		"reportClientError": {expect: mxEveryone, public: "ok", build: func(_ *mxWorld, _ mxSet, a mxActor) *http.Request {
			return req(http.MethodPost, "/api/v1/client-errors", a.cookie, `{"message":"m","route":"/","app_version":"1","occurred_at":"2026-01-01T00:00:00Z"}`)
		}},

		"logout":    {expect: mxEveryone, build: loginAgain("/api/v1/auth/logout")},
		"logoutAll": {expect: mxEveryone, build: loginAgain("/api/v1/auth/logout-all"), phase: 9},
		"getMe":     {expect: mxEveryone, build: mxFixed("/api/v1/me")},
		"updateMe": {expect: mxEveryone, build: func(_ *mxWorld, _ mxSet, a mxActor) *http.Request {
			return req(http.MethodPatch, "/api/v1/me", a.cookie, `{"theme":"dark"}`)
		}},
		"openEventStream":      {expect: mxEveryone, build: mxFixed("/api/v1/stream")},
		"listMyTimeEntries":    {expect: mxEveryone, build: mxFixed("/api/v1/me/time-entries")},
		"getMyActiveTimeEntry": {expect: mxEveryone, build: mxFixed("/api/v1/me/time-entries/active")},
		"stopTimer": {expect: "ok ok ok ok ok ok 409 ok ok ok", phase: 1, build: func(m *mxWorld, _ mxSet, a mxActor) *http.Request {
			m.runTimer(a)
			return dsIdem(http.MethodPost, "/api/v1/time-entries/stop", a.cookie, "")
		}},
		"startTimer": {expect: "ok 403 403 403", build: func(m *mxWorld, _ mxSet, a mxActor) *http.Request {
			return dsIdem(http.MethodPost, "/api/v1/time-entries/start", a.cookie, `{"task_id":"`+m.newTask(true, "todo").String()+`"}`)
		}},
		"markMyNotificationsRead": {expect: mxEveryone, build: func(_ *mxWorld, s mxSet, a mxActor) *http.Request {
			return req(http.MethodPost, "/api/v1/me/notifications/read", a.cookie, `{"subject_ids":["`+s.task.String()+`"]}`)
		}},

		"getTenant": {expect: mxEveryone, build: mxFixed("/api/v1/tenant")},
		"updateTenant": {expect: mxAdminOnly, build: func(m *mxWorld, _ mxSet, a mxActor) *http.Request {
			return dsMatch(http.MethodPatch, "/api/v1/tenant", a.cookie, `{"name":"Renamed `+dsKey()+`"}`, m.versionOf(a.tenant, "tenants", a.tenant))
		}},
		"listDivisions": {expect: mxEveryone, build: mxFixed("/api/v1/divisions")},
		"createDivision": {expect: mxAdminOnly, build: mxIdem(http.MethodPost, mxText("/api/v1/divisions"),
			func(*mxWorld, mxSet) string { return `{"name":"Division ` + dsKey() + `"}` })},
		"updateDivision": {expect: mxLeaders, build: func(m *mxWorld, s mxSet, a mxActor) *http.Request {
			return dsMatch(http.MethodPatch, divA(m, s), a.cookie, `{"vision":"`+dsKey()+`"}`, m.versionOf(m.f.tenant, "divisions", m.divA))
		}},
		"updateDivision#name": {expect: "403 403 403 ok", build: func(m *mxWorld, s mxSet, a mxActor) *http.Request {
			return dsMatch(http.MethodPatch, divA(m, s), a.cookie, `{"name":"Alpha"}`, m.versionOf(m.f.tenant, "divisions", m.divA))
		}},
		"archiveDivision":   {expect: "403 403 403 ok", build: archive("archive")},
		"unarchiveDivision": {expect: "403 403 403 ok", build: archive("unarchive")},
		"putDivisionMember": {expect: "403 ok 403 ok", build: func(m *mxWorld, s mxSet, a mxActor) *http.Request {
			return dsIdem(http.MethodPut, divA(m, s)+"/members/"+m.newPerson("").String(), a.cookie, `{"role":"staff"}`)
		}},
		"putDivisionMember#supervisor": {expect: "403 403 403 ok", build: func(m *mxWorld, s mxSet, a mxActor) *http.Request {
			return dsIdem(http.MethodPut, divA(m, s)+"/members/"+m.newPerson("").String(), a.cookie, `{"role":"supervisor"}`)
		}},
		"putDivisionMember#promote-self": {expect: "403 403 403 ok", build: func(m *mxWorld, s mxSet, a mxActor) *http.Request {
			role := "supervisor"
			if a.name == "manager" || a.name == "admin" {
				role = "staff"
			}
			return dsIdem(http.MethodPut, divA(m, s)+"/members/"+a.user.String(), a.cookie, `{"role":"`+role+`"}`)
		}, phase: 8},
		"deleteDivisionMember": {expect: "403 ok 403 ok", build: func(m *mxWorld, s mxSet, a mxActor) *http.Request {
			return req(http.MethodDelete, divA(m, s)+"/members/"+m.newPerson("staff").String(), a.cookie, "")
		}},
		"deleteDivisionMember#supervisor": {expect: "403 403 403 ok", build: func(m *mxWorld, s mxSet, a mxActor) *http.Request {
			return req(http.MethodDelete, divA(m, s)+"/members/"+m.newPerson("supervisor").String(), a.cookie, "")
		}},
		"listTeams": {expect: mxEveryone, build: mxFixed("/api/v1/teams")},
		"createTeam": {expect: "403 403 403 ok 403 403 403 403 403 422", build: func(m *mxWorld, _ mxSet, a mxActor) *http.Request {
			return dsIdem(http.MethodPost, "/api/v1/teams", a.cookie, `{"division_id":"`+m.divA.String()+`","name":"Team `+dsKey()+`"}`)
		}},
		"getTeam":    {expect: mxMembers, build: mxGet(func(_ *mxWorld, s mxSet) string { return "/api/v1/teams/" + s.team.String() })},
		"updateTeam": {expect: "403 403 403 ok", build: teamMatch(http.MethodPatch, "", func(*mxWorld) string { return `{"name":"Team ` + dsKey() + `"}` })},
		"setTeamMembers": {expect: "403 403 403 ok", phase: 1, build: teamMatch(http.MethodPut, "/members",
			func(m *mxWorld) string { return `{"user_ids":["` + m.staffA.String() + `"]}` })},

		"listUsers": {expect: mxAdminOnly, build: mxFixed("/api/v1/users")},
		"createUser": {expect: mxAdminOnly, build: mxIdem(http.MethodPost, mxText("/api/v1/users"),
			func(*mxWorld, mxSet) string { return `{"email":"` + dsKey() + `@example.test","name":"New"}` })},
		"listPeople":      {expect: mxEveryone, build: mxFixed("/api/v1/people")},
		"getUser":         {expect: "403 403 403 ok 403 403 403 403 403 404", build: mxGet(func(m *mxWorld, _ mxSet) string { return "/api/v1/users/" + m.other.String() })},
		"getUser#himself": {expect: "ok 403 403 ok 403 403 403 403 403 404", build: mxGet(func(m *mxWorld, _ mxSet) string { return "/api/v1/users/" + m.staffA.String() })},
		"updateUser": {expect: "403 403 403 ok 403 403 403 403 403 404", build: func(m *mxWorld, _ mxSet, a mxActor) *http.Request {
			return dsMatch(http.MethodPatch, "/api/v1/users/"+m.other.String(), a.cookie, `{"name":"`+dsKey()+`"}`, m.versionOf(m.f.tenant, "users", m.other))
		}},
		"updateUser#promote-self": {expect: "403 403 403 422 403 403 403 403 403 422", build: func(m *mxWorld, _ mxSet, a mxActor) *http.Request {
			role := `"admin"`
			if a.name == "admin" || a.name == "foreign admin" {
				role = "null"
			}
			return dsMatch(http.MethodPatch, "/api/v1/users/"+a.user.String(), a.cookie, `{"tenant_role":`+role+`}`, m.versionOf(a.tenant, "users", a.user))
		}},
		"revokeUserSessions": {expect: "403 403 403 ok 403 403 403 403 403 404", build: func(m *mxWorld, _ mxSet, a mxActor) *http.Request {
			return req(http.MethodDelete, "/api/v1/users/"+m.other.String()+"/sessions", a.cookie, "")
		}},
		"listAuditEvents": {expect: mxAdminOnly, build: mxFixed("/api/v1/audit")},
		"getAuditEvent": {expect: "403 403 403 ok 403 403 403 403 403 404",
			build: mxGet(func(m *mxWorld, _ mxSet) string { return "/api/v1/audit/" + m.auditEvent.String() })},

		"getDashboardOverview": {expect: "403 ok ok ok 403 ok 403 403 ok ok", build: mxFixed("/api/v1/dashboard/overview")},
		"getGoalTree":          {expect: "403 403 ok ok 403 403 403 403 ok ok", build: mxFixed("/api/v1/goals/tree")},
		"getGoalTree#division": {expect: mxMembers, build: mxGet(func(m *mxWorld, _ mxSet) string { return "/api/v1/goals/tree" + inA(m) })},
		"search":               {expect: mxEveryone, build: mxFixed("/api/v1/search?q=mxsecret")},
		"listShareTargets":     {expect: mxEveryone, build: mxFixed("/api/v1/share-targets")},
		"getPersonalScore": {expect: mxMembers,
			build: mxGet(func(m *mxWorld, _ mxSet) string { return "/api/v1/people/" + m.staffA.String() + "/score?year=" + year })},
		"getPersonalScore#colleague": {expect: "404 ok ok ok",
			build: mxGet(func(m *mxWorld, _ mxSet) string {
				return "/api/v1/people/" + m.scored.String() + "/score?year=" + lastYear
			})},
		"getPersonalScore#member without counted work": {expect: "404 ok ok ok",
			build: mxGet(func(m *mxWorld, _ mxSet) string {
				return "/api/v1/people/" + m.scored.String() + "/score?year=" + year
			})},
		"setPersonalScore":    {expect: "403 403 ok ok 403 403 403 404 404 404", build: score("set", "", false)},
		"unlockPersonalScore": {expect: "403 403 ok ok 403 403 403 404 404 404", build: score("unlock", `{"year":`+lastYear+`,"reason":"r"}`, true)},
		"setPersonalScore#self": {expect: "403 403 403 403 403 403 403 403 403 403", build: func(_ *mxWorld, _ mxSet, a mxActor) *http.Request {
			return dsIdem(http.MethodPost, "/api/v1/people/"+a.user.String()+"/score/set", a.cookie, `{"year":`+lastYear+`,"calculation":"`+strings.Repeat("0", 64)+`"}`)
		}},
		"checkPersonalScore": {expect: "403 ok 403 403", build: func(m *mxWorld, _ mxSet, a mxActor) *http.Request {
			return dsIdem(http.MethodPost, "/api/v1/people/"+m.staffA.String()+"/score/check", a.cookie, `{"year":`+year+`,"division_id":"`+m.divA.String()+`","note":"n"}`)
		}},
		"checkPersonalScore#member without counted work": {expect: "403 ok 403 403", build: func(m *mxWorld, _ mxSet, a mxActor) *http.Request {
			return dsIdem(http.MethodPost, "/api/v1/people/"+m.scored.String()+"/score/check", a.cookie, `{"year":`+year+`,"division_id":"`+m.divA.String()+`","note":"n"}`)
		}},

		"getEcopaIntegration": {expect: mxPlatformOnly, build: mxFixed("/api/v1/platform/ecopa")},
		"putEcopaApiToken": {expect: mxPlatformOnly, build: func(_ *mxWorld, _ mxSet, a mxActor) *http.Request {
			return req(http.MethodPut, "/api/v1/platform/ecopa/api-token", a.cookie, `{"api_token":"`+dsKey()+`"}`)
		}},
		"runEcopaReconcile": {expect: mxPlatformOnly, build: func(m *mxWorld, _ mxSet, a mxActor) *http.Request {
			m.setEcopaToken()
			return dsIdem(http.MethodPost, "/api/v1/platform/ecopa/reconcile", a.cookie, "")
		}},
		"listEcopaReconcileRuns": {expect: mxPlatformOnly, build: mxFixed("/api/v1/platform/ecopa/reconcile/runs")},
		"deleteEcopaApiToken": {expect: mxPlatformOnly, build: func(m *mxWorld, _ mxSet, a mxActor) *http.Request {
			m.setEcopaToken()
			return req(http.MethodDelete, "/api/v1/platform/ecopa/api-token", a.cookie, "")
		}},

		"listRecentKnowledge": {expect: mxEveryone, build: mxFixed("/api/v1/me/recent-knowledge")},
		"listSharedKnowledge": {expect: mxEveryone, build: mxFixed("/api/v1/me/shared-knowledge")},
		"recordKnowledgeOpen": {expect: mxMembers, build: func(_ *mxWorld, s mxSet, a mxActor) *http.Request {
			return req(http.MethodPut, "/api/v1/me/recent-knowledge/"+s.written.String(), a.cookie, "")
		}},
		"getKnowledge": {expect: mxMembers, build: know("")},
		"getKnowledge#shared": {expect: "ok ok ok ok ok ok 404 404 404 404",
			build: mxGet(func(m *mxWorld, _ mxSet) string { return "/api/v1/knowledge/" + m.shared.String() })},
		"updateKnowledge#shared": {expect: "403 ok ok ok 404 404 404 404 404 404", build: func(m *mxWorld, _ mxSet, a mxActor) *http.Request {
			return dsMatch(http.MethodPatch, "/api/v1/knowledge/"+m.shared.String(), a.cookie, `{"title":"Shared `+dsKey()+`"}`, m.versionOf(m.f.tenant, "knowledge_items", m.shared))
		}},
		"getKnowledge#draft": {expect: "404 404 404 ok",
			build: mxGet(func(m *mxWorld, _ mxSet) string { return "/api/v1/knowledge/" + m.draft.String() })},
		"getKnowledgeDocument":               {expect: mxMembers, build: doc("")},
		"getKnowledgeDocumentContent":        {expect: mxMembers, build: doc("/content")},
		"getKnowledgeDocumentMedia":          {expect: mxMembers, build: mxGet(func(_ *mxWorld, s mxSet) string { return mxWrittenDoc(s) + "/media/" + s.picture })},
		"listKnowledgeDocumentVersions":      {expect: mxMembers, build: doc("/versions")},
		"getKnowledgeDocumentVersion":        {expect: mxMembers, build: version("")},
		"getKnowledgeDocumentVersionFile":    {expect: mxMembers, build: version("/file")},
		"getKnowledgeDocumentVersionContent": {expect: mxMembers, build: version("/content")},
		"getKnowledgeDocumentVersionMedia":   {expect: mxMembers, build: mxGet(func(_ *mxWorld, s mxSet) string { return mxVersion(s) + "/media/" + s.picture })},
		"getKnowledgeDocumentVersionOriginal": {expect: mxMembers, build: mxGet(func(_ *mxWorld, s mxSet) string {
			return "/api/v1/knowledge/" + s.document.String() + "/document/versions/" + s.version.String() + "/original"
		})},
		"listKnowledgeActivity": {expect: mxMembers, build: know("/activity")},
		"listKnowledgeComments": {expect: mxMembers, build: know("/comments")},
		"createKnowledgeComment": {expect: mxMembers, build: func(_ *mxWorld, s mxSet, a mxActor) *http.Request {
			return passageComment("/api/v1/knowledge/"+s.written.String(), a.cookie, "see")
		}},
		"createKnowledgeCommentReply": thread(mxMembers, http.MethodPost, "/replies", `{"text":"r"}`),
		"resolveKnowledgeComment":     thread(mxLeaders, http.MethodPost, "/resolve", ""),
		"reopenKnowledgeComment": {expect: mxLeaders, build: func(m *mxWorld, s mxSet, a mxActor) *http.Request {
			mustStatus(m.test(), do(m.h, dsIdem(http.MethodPost, mxComment(s)+"/resolve", m.adminC, "")), http.StatusOK)
			return dsIdem(http.MethodPost, mxComment(s)+"/reopen", a.cookie, "")
		}},
		"updateKnowledgeComment": {expect: "403 403 403 ok", build: func(m *mxWorld, s mxSet, a mxActor) *http.Request {
			return dsMatch(http.MethodPatch, mxComment(s), a.cookie, `{"text":"edited"}`, m.versionOf(m.f.tenant, "knowledge_document_comments", s.thread))
		}},
		"deleteKnowledgeComment": {expect: mxLeaders, phase: 5, build: func(_ *mxWorld, s mxSet, a mxActor) *http.Request {
			return req(http.MethodDelete, mxComment(s), a.cookie, "")
		}},
		"listKnowledge":                   {expect: mxMembers},
		"createKnowledge":                 {expect: mxBodyDivision},
		"importKnowledge":                 {expect: mxBodyDivision},
		"updateKnowledge":                 {expect: mxLeaders},
		"deleteKnowledge":                 {expect: mxLeaders},
		"putKnowledgeDocument":            {expect: mxLeaders},
		"restoreKnowledgeDocumentVersion": {expect: mxLeaders},
		"createKnowledgeDocumentVersion":  {expect: mxLeaders, phase: 2},
		"closeKnowledgeEditor": {expect: mxLeaders, phase: 3, build: func(m *mxWorld, s mxSet, a mxActor) *http.Request {
			item := "/api/v1/knowledge/" + s.written.String()
			mustStatus(m.test(), do(m.h, autosaveContent(item, m.adminC, m.ver("knowledge_items", s.written), richText(dsKey()))), http.StatusOK)
			return dsIdem(http.MethodPost, item+"/close", a.cookie, "")
		}},
		"putKnowledgeDocumentContent": {expect: mxLeaders, build: func(m *mxWorld, s mxSet, a mxActor) *http.Request {
			return putContent("/api/v1/knowledge/"+s.written.String(), a.cookie, m.ver("knowledge_items", s.written), pictureDoc(s.picture))
		}},
		"addKnowledgeDocumentMedia": {expect: mxLeaders, build: func(m *mxWorld, s mxSet, a mxActor) *http.Request {
			return addPicture("/api/v1/knowledge/"+s.written.String(), a.cookie, dsKey(), mxPicture(m))
		}},

		"listMyReviews":                {expect: mxMembers},
		"listMyNotifications":          {expect: mxMembers},
		"getMyActualsToFillCount":      {expect: mxMembers},
		"getMyUnreadNotificationCount": {expect: mxMembers},
		"markMyNotificationsUnread":    {expect: mxMembers},
		"archiveMyNotifications":       {expect: mxMembers},
		"unarchiveMyNotifications":     {expect: mxMembers},
		"bulkMyNotifications":          {expect: mxMembers},
		"unfollowArchiveMyNotifications": {expect: mxMembers, build: func(m *mxWorld, _ mxSet, a mxActor) *http.Request {
			_, r := unfollow(m, a)
			return r
		}},
		"undoMyNotifications": {expect: mxMembers, build: func(m *mxWorld, _ mxSet, a mxActor) *http.Request {
			_, r := unfollow(m, a)
			token := jsonField(do(m.h, r), "undo_token")
			if token == "" {
				token = strings.Repeat("d", 43)
			}
			return req(http.MethodPost, "/api/v1/me/notifications/undo"+inA(m), a.cookie, `{"undo_token":"`+token+`"}`)
		}},
		"listMySnoozes": {expect: mxMembers},
		"getMySnooze": {expect: mxMembers, build: func(m *mxWorld, s mxSet, a mxActor) *http.Request {
			dsSnooze(&m.dsWorld, a.cookie, s.task)
			return req(http.MethodGet, "/api/v1/me/snoozes/"+s.task.String()+inA(m), a.cookie, "")
		}},
		"snoozeMyTask":           {expect: mxMembers},
		"returnMySnooze":         {expect: mxMembers},
		"deleteMySnooze":         {expect: mxMembers},
		"listMyAssignedTasks":    {expect: mxMembers},
		"moveMyAssignedTask":     {expect: mxMembers},
		"undoMyAssignedTaskMove": {expect: mxMembers},
		"listMyPins":             {expect: mxMembers},
		"createMyPin":            {expect: mxMembers},
		"moveMyPin":              {expect: mxMembers},
		"deleteMyPin":            {expect: mxMembers},

		"listRecurringSeries":   {expect: mxMembers},
		"createRecurringSeries": {expect: mxBodyDivision},
		"getRecurringSeries":    {expect: mxMembers},
		"updateRecurringSeries": {expect: mxLeaders},
		"endRecurringSeries":    {expect: mxLeaders},

		"listTaskActivity":    {expect: mxMembers},
		"listTaskFeed":        {expect: mxMembers},
		"listTaskComments":    {expect: mxMembers},
		"listTaskAttachments": {expect: mxMembers},
		"createTaskAttachment": {expect: mxMembers, build: func(m *mxWorld, _ mxSet, a mxActor) *http.Request {
			return dsRaw(http.MethodPost, "/api/v1/tasks/"+m.newTask(true, "todo").String()+"/attachments?name=b.png", a.cookie, "application/octet-stream", dsPNG)
		}},
		"deleteTaskAttachment":     {expect: "403 403 403 ok"},
		"getTaskAttachmentFile":    {expect: mxMembers},
		"createTaskComment":        {expect: mxMembers},
		"updateTaskComment":        {expect: "403 403 403 ok"},
		"deleteTaskComment":        {expect: "403 403 403 ok"},
		"listTaskCommentRevisions": {expect: mxMembers},
		"getTaskFollow":            {expect: mxMembers},
		"followTask":               {expect: mxMembers},
		"unfollowTask":             {expect: mxMembers},
		"listTaskFollowers":        {expect: mxMembers},
		"addTaskFollower":          {expect: "ok ok 403 ok"},
		"removeTaskFollower":       {expect: "ok ok 403 ok"},
		"listMentionCandidates":    {expect: mxMembers},
		"listProjectActivity":      {expect: mxMembers},
		"listObjectiveActivity":    {expect: mxMembers},
		"listDivisionActivity":     {expect: mxMembers},
		"listDivisionLabels":       {expect: mxMembers},
		"createLabel":              {expect: mxLeaders},
		"updateLabel":              {expect: mxLeaders},
		"deleteLabel":              {expect: mxLeaders, phase: 6},

		"getDivision":               {expect: mxMembers},
		"listDivisionMembers":       {expect: mxMembers},
		"getDivisionMissionSummary": {expect: mxMembers},

		"listObjectives": {expect: mxMembers},
		"createObjective": {expect: "403 ok ok ok 404 404 404 404 422 422", build: func(m *mxWorld, _ mxSet, a mxActor) *http.Request {
			return dsIdem(http.MethodPost, "/api/v1/objectives", a.cookie,
				`{"division_id":"`+m.divA.String()+`","mission_id":"`+m.mission.String()+`","year":`+year+`,"name":"New `+dsKey()+`"}`)
		}},
		"getObjective":    {expect: mxMembers},
		"updateObjective": {expect: mxLeaders},
		"deleteObjective": {expect: mxLeaders, build: func(m *mxWorld, _ mxSet, a mxActor) *http.Request {
			objective, _ := m.newObjective(false)
			return req(http.MethodDelete, "/api/v1/objectives/"+objective.String(), a.cookie, "")
		}},
		"setObjectivePeople": {expect: mxLeaders},
		"setObjectiveKpiWeights": {expect: mxLeaders, build: func(m *mxWorld, _ mxSet, a mxActor) *http.Request {
			objective, kpi := m.newObjective(true)
			return dsMatch(http.MethodPut, "/api/v1/objectives/"+objective.String()+"/kpi-weights", a.cookie,
				`{"weights":[{"kpi_id":"`+kpi.String()+`","weight":100}]}`, m.ver("objectives", objective))
		}},
		"listObjectiveKpis": {expect: mxMembers},
		"createKpi":         {expect: mxLeaders},
		"getKpi":            {expect: mxMembers},
		"listKpis":          {expect: mxMembers},
		"updateKpi":         {expect: mxLeaders},
		"deleteKpi": {expect: mxLeaders, build: func(m *mxWorld, _ mxSet, a mxActor) *http.Request {
			_, kpi := m.newObjective(true)
			return req(http.MethodDelete, "/api/v1/kpis/"+kpi.String(), a.cookie, "")
		}},
		"listKpiActivity":              {expect: mxMembers},
		"listKpiCheckins":              {expect: mxMembers},
		"listKpiCheckinEvidence":       {expect: mxMembers},
		"createKpiCheckinEvidenceLink": {expect: mxMembers},
		"createKpiCheckinEvidenceFile": {expect: mxMembers},
		"deleteKpiCheckinEvidence":     {expect: mxMembers},
		"getKpiCheckinEvidenceFile":    {expect: mxMembers},
		"createKpiEvidenceUpload":      {expect: mxMembers},
		"listKpiCheckinFeedback":       {expect: mxMembers},
		"createKpiCheckinFeedback":     {expect: mxLeaders},
		"upsertKpiCheckin":             {expect: mxMembers},
		"updateKpiCheckin":             {expect: mxMembers, phase: 1},
		"deleteKpiCheckin":             {expect: mxMembers},
		"getObjectiveImportTemplate":   {expect: mxMembers},
		"previewObjectiveImport":       {expect: mxLeaders, build: workbook("/imports/objectives/preview")},
		"commitObjectiveImport":        {expect: mxLeaders, build: workbook("/imports/objectives")},
		"exportObjectives":             {expect: mxMembers},

		"listProjects":        {expect: mxMembers},
		"createProject":       {expect: "ok ok ok 403 404 404 404 404 422 403"},
		"getProject":          {expect: mxMembers},
		"updateProject":       {expect: mxLeaders},
		"getProjectTimeline":  {expect: mxMembers},
		"listBoardColumns":    {expect: mxMembers},
		"replaceBoardColumns": {expect: mxLeaders},
		"deleteProject": {expect: mxLeaders, build: func(m *mxWorld, _ mxSet, a mxActor) *http.Request {
			p := m.f.seedProject(m.test(), m.f.tenant, m.divA, m.supA, "Empty "+dsKey())
			return req(http.MethodDelete, "/api/v1/projects/"+p.String(), a.cookie, "")
		}},
		"setProjectPeople": {expect: mxLeaders},

		"listTasks":    {expect: mxMembers},
		"getTaskBoard": {expect: mxMembers},
		"createTask":   {expect: mxBodyDivision},
		"getTask":      {expect: mxMembers},
		"getTaskByKey": {expect: mxMembers},
		"updateTask":   {expect: mxMembers},
		"deleteTask":   {expect: mxLeaders, build: mxTask(true, "todo", http.MethodDelete, "", "")},
		"restoreTask": {expect: mxLeaders, build: func(m *mxWorld, _ mxSet, a mxActor) *http.Request {
			task := "/api/v1/tasks/" + m.newTask(true, "todo").String()
			if rw := do(m.h, req(http.MethodDelete, task, a.cookie, "")); rw.Code != http.StatusNoContent {
				mustStatus(m.test(), do(m.h, req(http.MethodDelete, task, m.adminC, "")), http.StatusNoContent)
			}
			return dsIdem(http.MethodPost, task+"/restore", a.cookie, "")
		}},
		"submitTask":    {expect: mxMembers, build: mxTask(true, "todo", http.MethodPost, "/submit", `{}`)},
		"moveTask":      {expect: mxMembers, build: mxTask(true, "todo", http.MethodPost, "/move", `{"status":"in_progress"}`)},
		"setTaskLabels": {expect: mxMembers},
		"archiveTask":   {expect: mxMembers, build: mxTask(true, "done", http.MethodPost, "/archive", "")},
		"unarchiveTask": {expect: mxMembers, build: func(m *mxWorld, _ mxSet, a mxActor) *http.Request {
			task := m.newTask(true, "done")
			m.f.exec(m.test(), m.f.tenant, `UPDATE tasks SET archived_at = now(), archived_by = created_by WHERE id = $1`, task)
			return dsIdem(http.MethodPost, "/api/v1/tasks/"+task.String()+"/unarchive", a.cookie, "")
		}},
		"getReview":          {expect: mxMembers},
		"updateReviewNotes":  {expect: "ok 403 403 403", build: review("pending", "/notes", `{"submit_notes":"n"}`)},
		"decideReview":       {expect: "403 ok 403 403", build: review("pending", "/decision", `{"decision":"approve"}`)},
		"undoReviewDecision": {expect: "403 ok 403 403", build: review("approved", "/decision/undo", "")},

		"getDashboardDivision":       {expect: mxLeaders},
		"getDashboardWorkload":       {expect: mxLeaders},
		"listDivisionPersonalScores": {expect: mxLeaders},
	}
}

const (
	mxPrivateState = "private state of the actor, not a business change (api-http-behavior.md)"
	mxOwnSession   = "ends the actor's own session: the session row keeps revoked_at"
)

var mxUnaudited = map[string]string{
	"logout":                         mxOwnSession,
	"reportClientError":              "telemetry: written to the server log",
	"markMyNotificationsRead":        mxPrivateState,
	"markMyNotificationsUnread":      mxPrivateState,
	"archiveMyNotifications":         mxPrivateState,
	"unarchiveMyNotifications":       mxPrivateState,
	"bulkMyNotifications":            mxPrivateState,
	"unfollowArchiveMyNotifications": mxPrivateState,
	"undoMyNotifications":            mxPrivateState,
	"followTask":                     mxPrivateState,
	"unfollowTask":                   mxPrivateState,
	"createMyPin":                    mxPrivateState,
	"moveMyPin":                      mxPrivateState,
	"deleteMyPin":                    mxPrivateState,
	"snoozeMyTask":                   mxPrivateState,
	"returnMySnooze":                 mxPrivateState,
	"deleteMySnooze":                 mxPrivateState,
	"moveMyAssignedTask":             mxPrivateState,
	"undoMyAssignedTaskMove":         mxPrivateState,
	"recordKnowledgeOpen":            mxPrivateState,
	"createKpiEvidenceUpload":        "audited when the upload becomes evidence",
	"previewObjectiveImport":         "a dry run changes nothing",
}

var mxReadsThatWrite = map[string]string{
	"ecopaLoginRedirect": "stores the state, nonce and PKCE verifier of the sign-in",
}
