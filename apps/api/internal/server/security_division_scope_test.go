package server_test

import (
	"bytes"
	"cmp"
	"context"
	"encoding/json/v2"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/api/gen"
	"github.com/palemo/palemo/api/internal/api/handlers"
	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/docx"
	dt "github.com/palemo/palemo/api/internal/docx/docxtest"
	"github.com/palemo/palemo/api/internal/platform/httpx"
	"github.com/palemo/palemo/api/internal/server"
)

var dsPNG = append([]byte("\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"), bytes.Repeat([]byte{0}, 200)...)

type dsSet struct {
	objective, objective2, kpi, checkinKPI, checkin, evidence, evidenceFile uuid.UUID
	project, task, reviewTask, comment, attachment, label, review           uuid.UUID
	series, knowledge, document, version, written                           uuid.UUID
}

type dsWorld struct {
	t                               testing.TB
	f                               *fixture
	h                               http.Handler
	divA, divB                      uuid.UUID
	mgr, supA, staffA, supB, staffB uuid.UUID
	adminC, mgrC, supAC, staffAC    string
	supBC, staffBC                  string
	sets                            map[string]dsSet
	year                            int
	today, periodStart              string
}

type dsCase struct {
	phase int
	build func(w *dsWorld, s dsSet, cookie string) *http.Request
}

func dsKey() string { return "ds-" + uuid.NewV7().String() }

func dsIdem(method, path, cookie, body string) *http.Request {
	r := req(method, path, cookie, body)
	r.Header.Set("Idempotency-Key", dsKey())
	return r
}

func dsMatch(method, path, cookie, body, version string) *http.Request {
	r := req(method, path, cookie, body)
	r.Header.Set("If-Match", `"`+version+`"`)
	return r
}

func dsRaw(method, path, cookie, contentType string, body []byte) *http.Request {
	r := req(method, path, cookie, "")
	r.Body = io.NopCloser(bytes.NewReader(body))
	r.ContentLength = int64(len(body))
	r.Header.Set("Content-Type", contentType)
	r.Header.Set("Idempotency-Key", dsKey())
	return r
}

func (w *dsWorld) ver(table string, id uuid.UUID) string {
	var v int32
	w.f.db.Seed(w.t, w.f.tenant, func(tx pgx.Tx) error {
		return tx.QueryRow(context.Background(), `SELECT version FROM `+table+` WHERE id = $1`, id).Scan(&v)
	})
	return strconv.Itoa(int(v))
}

func (w *dsWorld) commentThread(s dsSet) string {
	id := uuid.NewV7()
	w.f.db.Seed(w.t, w.f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `INSERT INTO knowledge_document_comments (id, tenant_id, item_id, group_id, author_id, body)
			VALUES ($1, $2, $3, $4, $5, 'seeded')`, id, w.f.tenant, s.written, id.String(), w.staffA)
		return err
	})
	return id.String()
}

func (w *dsWorld) taskKey(id uuid.UUID) string {
	var k string
	w.f.db.Seed(w.t, w.f.tenant, func(tx pgx.Tx) error {
		return tx.QueryRow(context.Background(), `SELECT d.task_prefix || '-' || t.number FROM tasks t
			JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id WHERE t.id = $1`, id).Scan(&k)
	})
	return k
}

func dsID(t *testing.T, w *httptest.ResponseRecorder, want int, what string) uuid.UUID {
	t.Helper()
	if w.Code != want {
		t.Fatalf("%s = %d %s", what, w.Code, w.Body)
	}
	var b struct {
		ID string `json:"id"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &b); err != nil || b.ID == "" {
		t.Fatalf("%s body: %v %s", what, err, w.Body)
	}
	return uuid.MustParse(b.ID)
}

func dsPin(w *dsWorld, s dsSet, cookie string, task uuid.UUID) string {
	rw := do(w.h, dsIdem(http.MethodPost, "/api/v1/me/pins?division_id="+w.divA.String(), cookie,
		`{"item_type":"task","item_id":"`+task.String()+`"}`))
	var b struct {
		ID string `json:"id"`
	}
	if json.Unmarshal(rw.Body.Bytes(), &b) != nil || b.ID == "" {
		return uuid.NewV7().String()
	}
	return b.ID
}

func dsMine(w *dsWorld, cookie string) string {
	var me struct {
		User struct {
			ID string `json:"id"`
		} `json:"user"`
	}
	_ = json.Unmarshal(do(w.h, req(http.MethodGet, "/api/v1/me", cookie, "")).Body.Bytes(), &me)
	rw := do(w.h, dsIdem(http.MethodPost, "/api/v1/tasks", cookie,
		`{"division_id":"`+w.divA.String()+`","title":"Mine","assignee_ids":["`+me.User.ID+`"]}`))
	var b struct {
		ID string `json:"id"`
	}
	if json.Unmarshal(rw.Body.Bytes(), &b) != nil || b.ID == "" {
		return uuid.NewV7().String()
	}
	return b.ID
}

func dsMinePlace(method, path, cookie, body, version string) *http.Request {
	r := dsIdem(method, path, cookie, body)
	r.Header.Set("If-Match", `"`+version+`"`)
	return r
}

func dsSnooze(w *dsWorld, cookie string, task uuid.UUID) {
	do(w.h, dsIdem(http.MethodPut, "/api/v1/me/snoozes/"+task.String()+"?division_id="+w.divA.String(), cookie, `{"preset":"one_day"}`))
}

func dsLocationID(t *testing.T, w *httptest.ResponseRecorder, what string) uuid.UUID {
	t.Helper()
	if w.Code != http.StatusCreated {
		t.Fatalf("%s = %d %s", what, w.Code, w.Body)
	}
	loc := w.Header().Get("Location")
	if len(loc) < 36 {
		t.Fatalf("%s Location %q", what, loc)
	}
	return uuid.MustParse(loc[len(loc)-36:])
}

func (f *fixture) dsDivision(t *testing.T, tenant uuid.UUID, name string) uuid.UUID {
	t.Helper()
	id := uuid.NewV7()
	f.db.Seed(t, tenant, func(tx pgx.Tx) error {
		ctx := context.Background()
		if _, err := tx.Exec(ctx, `INSERT INTO divisions (id, tenant_id, name, task_prefix) VALUES ($1, $2, $3, upper(substr(md5($1::uuid::text), 1, 10)))`, id, tenant, name); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO division_missions (tenant_id, division_id, position, text) VALUES ($1, $2, 1, 'Mission')`, tenant, id)
		return err
	})
	return id
}

func dsNewWorld(t *testing.T) *dsWorld {
	t.Helper()
	f := newFixture(t)
	w := &dsWorld{t: t, f: f, h: f.handler(t, handlers.New(f.deps()), server.Options{}), sets: map[string]dsSet{}}
	now := time.Now().In(time.FixedZone("WIB", 7*3600))
	w.year = now.Year()
	w.today = now.Format(time.DateOnly)
	w.periodStart = time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC).Format(time.DateOnly)
	w.divA, w.divB = f.dsDivision(t, f.tenant, "Alpha"), f.dsDivision(t, f.tenant, "Beta")
	w.mgr = f.addUser(t, f.tenant, "ds-mgr@example.test", "manager")
	w.supA = f.addUser(t, f.tenant, "ds-supa@example.test", "")
	w.staffA = f.addUser(t, f.tenant, "ds-staffa@example.test", "")
	w.supB = f.addUser(t, f.tenant, "ds-supb@example.test", "")
	w.staffB = f.addUser(t, f.tenant, "ds-staffb@example.test", "")
	f.addMember(t, f.tenant, w.divA, w.supA, "supervisor")
	f.addMember(t, f.tenant, w.divA, w.staffA, "staff")
	f.addMember(t, f.tenant, w.divB, w.supB, "supervisor")
	f.addMember(t, f.tenant, w.divB, w.staffB, "staff")
	w.adminC, w.mgrC = f.cookie, f.login(t, w.mgr)
	w.supAC, w.staffAC = f.login(t, w.supA), f.login(t, w.staffA)
	w.supBC, w.staffBC = f.login(t, w.supB), f.login(t, w.staffB)
	for _, owner := range []string{"manager", "admin"} {
		w.sets[owner] = w.seedSet(t)
	}
	return w
}

func (w *dsWorld) seedSet(t *testing.T) dsSet {
	t.Helper()
	f, h, a := w.f, w.h, w.adminC
	s := dsSet{objective: uuid.NewV7(), objective2: uuid.NewV7(), kpi: uuid.NewV7(), checkinKPI: uuid.NewV7(),
		project: uuid.NewV7(), task: uuid.NewV7()}
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		ctx := context.Background()
		mission := `(SELECT m.id FROM division_missions m WHERE m.tenant_id = $2 AND m.division_id = $3 ORDER BY m.position LIMIT 1)`
		for _, st := range []struct {
			sql  string
			args []any
		}{
			{`INSERT INTO objectives (id, tenant_id, division_id, year, name, created_by, mission_id) VALUES ($1, $2, $3, $4, 'O', $5, ` + mission + `)`,
				[]any{s.objective, f.tenant, w.divA, w.year, w.supA}},
			{`INSERT INTO objectives (id, tenant_id, division_id, year, name, created_by, mission_id) VALUES ($1, $2, $3, $4, 'O2', $5, ` + mission + `)`,
				[]any{s.objective2, f.tenant, w.divA, w.year, w.supA}},
			{`INSERT INTO kpis (id, tenant_id, division_id, objective_id, name, target, weight, created_by) VALUES ($1, $2, $3, $4, 'K', 10, 100, $5)`,
				[]any{s.kpi, f.tenant, w.divA, s.objective, w.supA}},
			{`INSERT INTO kpis (id, tenant_id, division_id, objective_id, name, target, actual_source, frequency, aggregation, weight, pic_id, created_by)
				VALUES ($1, $2, $3, $4, 'CK', 120, 'checkins', 'monthly', 'sum', 100, $5, $6)`,
				[]any{s.checkinKPI, f.tenant, w.divA, s.objective2, w.staffA, w.supA}},
			{`INSERT INTO projects (id, tenant_id, division_id, name, start_date, finish_date, created_by) VALUES ($1, $2, $3, 'P', current_date, current_date + 30, $4)`,
				[]any{s.project, f.tenant, w.divA, w.supA}},
			{`INSERT INTO tasks (id, tenant_id, division_id, project_id, title, assignee_id, due_date, created_by, number) VALUES ($1, $2, $3, $4, 'T', $5, current_date, $6, (('x' || substr(md5(random()::text), 1, 13))::bit(52)::bigint + 1))`,
				[]any{s.task, f.tenant, w.divA, s.project, w.staffA, w.supA}},
		} {
			if _, err := tx.Exec(ctx, st.sql, st.args...); err != nil {
				return err
			}
		}
		return nil
	})
	A := w.divA.String()
	s.label = dsID(t, do(h, dsIdem(http.MethodPost, "/api/v1/divisions/"+A+"/labels", a, `{"name":"L`+dsKey()[31:]+`","color":"blue"}`)), http.StatusCreated, "create label")
	s.comment = dsID(t, do(h, dsIdem(http.MethodPost, "/api/v1/tasks/"+s.task.String()+"/comments", a, `{"body":"hello"}`)), http.StatusCreated, "create comment")
	s.attachment = dsID(t, do(h, dsRaw(http.MethodPost, "/api/v1/tasks/"+s.task.String()+"/attachments?name=a.png", a, "application/octet-stream", dsPNG)), http.StatusCreated, "create attachment")
	ck := "/api/v1/kpis/" + s.checkinKPI.String() + "/checkins"
	s.checkin = dsID(t, do(h, dsIdem(http.MethodPost, ck, w.staffAC, `{"period_start":"`+w.periodStart+`","value":5}`)), http.StatusCreated, "create checkin")
	ev := ck + "/" + s.checkin.String() + "/evidence"
	s.evidence = dsID(t, do(h, dsIdem(http.MethodPost, ev, w.staffAC, `{"kind":"url","url":"https://example.com/proof"}`)), http.StatusCreated, "create evidence link")
	s.evidenceFile = dsID(t, do(h, dsRaw(http.MethodPost, ev+"/files?name=e.png", w.staffAC, "application/octet-stream", dsPNG)), http.StatusCreated, "create evidence file")
	s.knowledge = dsLocationID(t, do(h, dsIdem(http.MethodPost, "/api/v1/knowledge", a, `{"division_id":"`+A+`","kind":"guide","title":"K","status":"published"}`)), "create knowledge")
	s.document = dsLocationID(t, do(h, dsIdem(http.MethodPost, "/api/v1/knowledge", a, `{"division_id":"`+A+`","kind":"sop","title":"D"}`)), "create document item")
	doc := "/api/v1/knowledge/" + s.document.String() + "/document"
	for i, body := range [][]byte{dt.Minimal("first"), dt.Minimal("second")} {
		r := httptest.NewRequest(http.MethodPut, doc, bytes.NewReader(body))
		r.Header.Set("Content-Type", docx.MediaDocx)
		r.Header.Set("Sec-Fetch-Site", "same-origin")
		r.Header.Set("Cookie", a)
		r.Header.Set("If-Match", `"`+w.ver("knowledge_items", s.document)+`"`)
		if rw := do(h, r); rw.Code != http.StatusOK {
			t.Fatalf("upload document %d = %d %s", i, rw.Code, rw.Body)
		}
	}
	var vs struct {
		Items []struct {
			ID        string `json:"id"`
			IsCurrent bool   `json:"is_current"`
		} `json:"items"`
	}
	if rw := do(h, req(http.MethodGet, doc+"/versions", a, "")); rw.Code != http.StatusOK || json.Unmarshal(rw.Body.Bytes(), &vs) != nil || len(vs.Items) != 2 {
		t.Fatalf("versions = %d %s", rw.Code, rw.Body)
	}
	for _, v := range vs.Items {
		if !v.IsCurrent {
			s.version = uuid.MustParse(v.ID)
		}
	}
	s.written = dsLocationID(t, do(h, dsIdem(http.MethodPost, "/api/v1/knowledge", a, `{"division_id":"`+A+`","kind":"sop","title":"C"}`)), "create written item")
	if rw := do(h, putContent("/api/v1/knowledge/"+s.written.String(), a, "1", richText("first"))); rw.Code != http.StatusOK {
		t.Fatalf("save content = %d %s", rw.Code, rw.Body)
	}
	s.series = dsID(t, do(h, dsIdem(http.MethodPost, "/api/v1/recurring-series", a, `{"division_id":"`+A+`","title":"Daily","frequency":"daily","start_date":"`+w.today+`"}`)), http.StatusCreated, "create series")
	if rw := do(h, req(http.MethodPut, "/api/v1/tasks/"+s.task.String()+"/followers/"+w.staffA.String(), a, "")); rw.Code/100 != 2 {
		t.Fatalf("add follower = %d %s", rw.Code, rw.Body)
	}
	s.reviewTask = dsID(t, do(h, dsIdem(http.MethodPost, "/api/v1/tasks", a, `{"division_id":"`+A+`","title":"Review me","assignee_ids":["`+w.staffA.String()+`"]}`)), http.StatusCreated, "create review task")
	sub := do(h, dsIdem(http.MethodPost, "/api/v1/tasks/"+s.reviewTask.String()+"/submit", w.staffAC, `{}`))
	var sb struct {
		Reviews []struct {
			ID string `json:"id"`
		} `json:"reviews"`
	}
	if sub.Code != http.StatusOK || json.Unmarshal(sub.Body.Bytes(), &sb) != nil || len(sb.Reviews) == 0 {
		t.Fatalf("submit = %d %s", sub.Code, sub.Body)
	}
	s.review = uuid.MustParse(sb.Reviews[0].ID)
	return s
}

func dsCases() map[string]dsCase {
	id := func(u uuid.UUID) string { return u.String() }
	task := func(s dsSet) string { return "/api/v1/tasks/" + id(s.task) }
	kpi := func(s dsSet) string { return "/api/v1/kpis/" + id(s.kpi) }
	ck := func(s dsSet) string { return "/api/v1/kpis/" + id(s.checkinKPI) + "/checkins/" + id(s.checkin) }
	obj := func(s dsSet) string { return "/api/v1/objectives/" + id(s.objective) }
	proj := func(s dsSet) string { return "/api/v1/projects/" + id(s.project) }
	know := func(s dsSet) string { return "/api/v1/knowledge/" + id(s.knowledge) }
	written := func(s dsSet) string { return "/api/v1/knowledge/" + id(s.written) }
	doc := func(s dsSet) string { return "/api/v1/knowledge/" + id(s.document) }
	divA := func(w *dsWorld) string { return "/api/v1/divisions/" + id(w.divA) }
	get := func(p func(w *dsWorld, s dsSet) string) dsCase {
		return dsCase{build: func(w *dsWorld, s dsSet, c string) *http.Request { return req(http.MethodGet, p(w, s), c, "") }}
	}
	idem := func(phase int, method string, p func(w *dsWorld, s dsSet) string, body func(w *dsWorld, s dsSet) string) dsCase {
		return dsCase{phase: phase, build: func(w *dsWorld, s dsSet, c string) *http.Request {
			b := ""
			if body != nil {
				b = body(w, s)
			}
			return dsIdem(method, p(w, s), c, b)
		}}
	}
	plain := func(phase int, method string, p func(w *dsWorld, s dsSet) string) dsCase {
		return dsCase{phase: phase, build: func(w *dsWorld, s dsSet, c string) *http.Request { return req(method, p(w, s), c, "") }}
	}
	match := func(phase int, method string, p func(w *dsWorld, s dsSet) string, table string, row func(s dsSet) uuid.UUID, body string) dsCase {
		return dsCase{phase: phase, build: func(w *dsWorld, s dsSet, c string) *http.Request {
			return dsMatch(method, p(w, s), c, body, w.ver(table, row(s)))
		}}
	}
	raw := func(phase int, p func(w *dsWorld, s dsSet) string, contentType string, body []byte) dsCase {
		return dsCase{phase: phase, build: func(w *dsWorld, s dsSet, c string) *http.Request {
			return dsRaw(http.MethodPost, p(w, s), c, contentType, body)
		}}
	}
	const xlsx = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
	q := func(w *dsWorld) string { return "?division_id=" + id(w.divA) }
	return map[string]dsCase{
		"listMyReviews":                get(func(w *dsWorld, _ dsSet) string { return "/api/v1/me/reviews" + q(w) }),
		"listMyNotifications":          get(func(w *dsWorld, _ dsSet) string { return "/api/v1/me/notifications" + q(w) }),
		"getMyActualsToFillCount":      get(func(w *dsWorld, _ dsSet) string { return "/api/v1/me/kpis/actuals-to-fill-count" + q(w) }),
		"getMyUnreadNotificationCount": get(func(w *dsWorld, _ dsSet) string { return "/api/v1/me/notifications/unread-count" + q(w) }),
		"markMyNotificationsUnread": {build: func(w *dsWorld, s dsSet, c string) *http.Request {
			return req(http.MethodPost, "/api/v1/me/notifications/unread"+q(w), c, `{"subject_ids":["`+id(s.task)+`"]}`)
		}},
		"archiveMyNotifications": {build: func(w *dsWorld, s dsSet, c string) *http.Request {
			return req(http.MethodPost, "/api/v1/me/notifications/archive"+q(w), c, `{"subject_ids":["`+id(s.task)+`"]}`)
		}},
		"unarchiveMyNotifications": {build: func(w *dsWorld, s dsSet, c string) *http.Request {
			return req(http.MethodPost, "/api/v1/me/notifications/unarchive"+q(w), c, `{"subject_ids":["`+id(s.task)+`"]}`)
		}},
		"bulkMyNotifications": idem(0, http.MethodPost, func(w *dsWorld, _ dsSet) string { return "/api/v1/me/notifications/bulk" + q(w) },
			func(*dsWorld, dsSet) string { return `{"action":"read"}` }),
		"unfollowArchiveMyNotifications": idem(0, http.MethodPost, func(w *dsWorld, _ dsSet) string { return "/api/v1/me/notifications/unfollow-archive" + q(w) },
			func(_ *dsWorld, s dsSet) string { return `{"subject_id":"` + id(s.task) + `"}` }),
		"undoMyNotifications": {build: func(w *dsWorld, _ dsSet, c string) *http.Request {
			return req(http.MethodPost, "/api/v1/me/notifications/undo"+q(w), c, `{"undo_token":"dsdsdsdsdsdsdsdsdsdsdsdsdsdsdsdsdsdsdsdsdsd"}`)
		}},
		"listMySnoozes": get(func(w *dsWorld, _ dsSet) string { return "/api/v1/me/snoozes" + q(w) }),
		"getMySnooze":   get(func(w *dsWorld, s dsSet) string { return "/api/v1/me/snoozes/" + id(s.task) + q(w) }),
		"snoozeMyTask": idem(0, http.MethodPut, func(w *dsWorld, s dsSet) string { return "/api/v1/me/snoozes/" + id(s.task) + q(w) },
			func(*dsWorld, dsSet) string { return `{"preset":"one_hour"}` }),
		"returnMySnooze": {phase: 1, build: func(w *dsWorld, s dsSet, c string) *http.Request {
			dsSnooze(w, c, s.reviewTask)
			return dsIdem(http.MethodPost, "/api/v1/me/snoozes/"+id(s.reviewTask)+"/return"+q(w), c, "")
		}},
		"deleteMySnooze": {phase: 2, build: func(w *dsWorld, s dsSet, c string) *http.Request {
			dsSnooze(w, c, s.reviewTask)
			return req(http.MethodDelete, "/api/v1/me/snoozes/"+id(s.reviewTask)+q(w), c, "")
		}},
		"listMyAssignedTasks": get(func(w *dsWorld, _ dsSet) string { return "/api/v1/me/assigned-tasks" + q(w) }),
		"moveMyAssignedTask": {build: func(w *dsWorld, _ dsSet, c string) *http.Request {
			return dsMinePlace(http.MethodPut, "/api/v1/me/assigned-tasks/"+dsMine(w, c)+"/place"+q(w), c, `{"group":"today"}`, "1")
		}},
		"undoMyAssignedTaskMove": {build: func(w *dsWorld, _ dsSet, c string) *http.Request {
			mine := "/api/v1/me/assigned-tasks/" + dsMine(w, c) + "/place"
			do(w.h, dsMinePlace(http.MethodPut, mine+q(w), c, `{"group":"today"}`, "1"))
			return dsMinePlace(http.MethodPost, mine+"/undo"+q(w), c, "", "2")
		}},
		"listMyPins": get(func(w *dsWorld, _ dsSet) string { return "/api/v1/me/pins" + q(w) }),
		"createMyPin": idem(0, http.MethodPost, func(w *dsWorld, _ dsSet) string { return "/api/v1/me/pins" + q(w) },
			func(_ *dsWorld, s dsSet) string { return `{"item_type":"task","item_id":"` + id(s.task) + `"}` }),
		"moveMyPin": {phase: 1, build: func(w *dsWorld, s dsSet, c string) *http.Request {
			pin := dsPin(w, s, c, s.task)
			return req(http.MethodPut, "/api/v1/me/pins/order"+q(w), c, `{"pin_id":"`+pin+`","after_id":"`+dsPin(w, s, c, s.reviewTask)+`"}`)
		}},
		"deleteMyPin": {phase: 2, build: func(w *dsWorld, s dsSet, c string) *http.Request {
			return req(http.MethodDelete, "/api/v1/me/pins/"+dsPin(w, s, c, s.task)+q(w), c, "")
		}},
		"startTimer":    idem(0, http.MethodPost, func(*dsWorld, dsSet) string { return "/api/v1/time-entries/start" }, func(_ *dsWorld, s dsSet) string { return `{"task_id":"` + id(s.task) + `"}` }),
		"listKnowledge": get(func(w *dsWorld, _ dsSet) string { return "/api/v1/knowledge" + q(w) }),
		"createKnowledge": idem(0, http.MethodPost, func(*dsWorld, dsSet) string { return "/api/v1/knowledge" }, func(w *dsWorld, _ dsSet) string {
			return `{"division_id":"` + id(w.divA) + `","kind":"note","title":"New"}`
		}),
		"importKnowledge": {build: func(w *dsWorld, _ dsSet, c string) *http.Request {
			return dsRaw(http.MethodPost, "/api/v1/knowledge/import"+q(w)+"&file_name=New.docx", c, docx.MediaDocx, dt.Minimal("new"))
		}},
		"updateKnowledge": match(0, http.MethodPatch, func(_ *dsWorld, s dsSet) string { return know(s) }, "knowledge_items", func(s dsSet) uuid.UUID { return s.knowledge }, `{"title":"Renamed"}`),
		"deleteKnowledge": match(3, http.MethodDelete, func(_ *dsWorld, s dsSet) string { return know(s) }, "knowledge_items", func(s dsSet) uuid.UUID { return s.knowledge }, ""),
		"putKnowledgeDocument": {build: func(w *dsWorld, s dsSet, c string) *http.Request {
			r := dsRaw(http.MethodPut, doc(s)+"/document", c, docx.MediaDocx, dt.Minimal("third"))
			r.Header.Del("Idempotency-Key")
			r.Header.Set("If-Match", `"`+w.ver("knowledge_items", s.document)+`"`)
			return r
		}},
		"restoreKnowledgeDocumentVersion": {phase: 1, build: func(w *dsWorld, s dsSet, c string) *http.Request {
			r := dsIdem(http.MethodPost, doc(s)+"/document/versions/"+id(s.version)+"/restore", c, "")
			r.Header.Set("If-Match", `"`+w.ver("knowledge_items", s.document)+`"`)
			return r
		}},
		"createKnowledgeDocumentVersion": {phase: 1, build: func(w *dsWorld, s dsSet, c string) *http.Request {
			r := dsIdem(http.MethodPost, doc(s)+"/document/versions", c, `{"name":"v"}`)
			r.Header.Set("If-Match", `"`+w.ver("knowledge_items", s.document)+`"`)
			return r
		}},
		"closeKnowledgeEditor": idem(1, http.MethodPost, func(_ *dsWorld, s dsSet) string { return doc(s) + "/close" }, nil),
		"putKnowledgeDocumentContent": {build: func(w *dsWorld, s dsSet, c string) *http.Request {
			return putContent(written(s), c, w.ver("knowledge_items", s.written), richText("second"))
		}},
		"addKnowledgeDocumentMedia": {build: func(_ *dsWorld, s dsSet, c string) *http.Request {
			return dsRaw(http.MethodPost, written(s)+"/document/media", c, "application/octet-stream", dt.PNG)
		}},
		"createKnowledgeComment": idem(0, http.MethodPost, func(_ *dsWorld, s dsSet) string { return written(s) + "/comments" },
			func(*dsWorld, dsSet) string {
				return `{"group_id":"` + dsKey() + `","anchor_text":"first","text":"hello"}`
			}),
		"createKnowledgeCommentReply": idem(0, http.MethodPost, func(w *dsWorld, s dsSet) string { return written(s) + "/comments/" + w.commentThread(s) + "/replies" },
			func(*dsWorld, dsSet) string { return `{"text":"hello"}` }),
		"updateKnowledgeComment": {build: func(w *dsWorld, s dsSet, c string) *http.Request {
			return dsMatch(http.MethodPatch, written(s)+"/comments/"+w.commentThread(s), c, `{"text":"changed"}`, "1")
		}},
		"deleteKnowledgeComment": {build: func(w *dsWorld, s dsSet, c string) *http.Request {
			return req(http.MethodDelete, written(s)+"/comments/"+w.commentThread(s), c, "")
		}},
		"resolveKnowledgeComment": idem(0, http.MethodPost, func(w *dsWorld, s dsSet) string { return written(s) + "/comments/" + w.commentThread(s) + "/resolve" }, nil),
		"reopenKnowledgeComment":  idem(0, http.MethodPost, func(w *dsWorld, s dsSet) string { return written(s) + "/comments/" + w.commentThread(s) + "/reopen" }, nil),
		"listRecurringSeries":     get(func(w *dsWorld, _ dsSet) string { return "/api/v1/recurring-series" + q(w) }),
		"createRecurringSeries": idem(0, http.MethodPost, func(*dsWorld, dsSet) string { return "/api/v1/recurring-series" }, func(w *dsWorld, _ dsSet) string {
			return `{"division_id":"` + id(w.divA) + `","title":"Weekly","frequency":"daily","start_date":"` + w.today + `"}`
		}),
		"getRecurringSeries":        get(func(_ *dsWorld, s dsSet) string { return "/api/v1/recurring-series/" + id(s.series) }),
		"updateRecurringSeries":     match(0, http.MethodPatch, func(_ *dsWorld, s dsSet) string { return "/api/v1/recurring-series/" + id(s.series) }, "recurring_series", func(s dsSet) uuid.UUID { return s.series }, `{"title":"Renamed"}`),
		"endRecurringSeries":        idem(1, http.MethodPost, func(_ *dsWorld, s dsSet) string { return "/api/v1/recurring-series/" + id(s.series) + "/end" }, nil),
		"listTaskActivity":          get(func(_ *dsWorld, s dsSet) string { return task(s) + "/activity" }),
		"listTaskFeed":              get(func(_ *dsWorld, s dsSet) string { return task(s) + "/feed" }),
		"listTaskComments":          get(func(_ *dsWorld, s dsSet) string { return task(s) + "/comments" }),
		"listTaskAttachments":       get(func(_ *dsWorld, s dsSet) string { return task(s) + "/attachments" }),
		"createTaskAttachment":      raw(0, func(_ *dsWorld, s dsSet) string { return task(s) + "/attachments?name=" + url.QueryEscape("b.png") }, "application/octet-stream", dsPNG),
		"deleteTaskAttachment":      plain(1, http.MethodDelete, func(_ *dsWorld, s dsSet) string { return task(s) + "/attachments/" + id(s.attachment) }),
		"getTaskAttachmentFile":     get(func(_ *dsWorld, s dsSet) string { return task(s) + "/attachments/" + id(s.attachment) + "/file" }),
		"createTaskComment":         idem(0, http.MethodPost, func(_ *dsWorld, s dsSet) string { return task(s) + "/comments" }, func(*dsWorld, dsSet) string { return `{"body":"another"}` }),
		"updateTaskComment":         match(0, http.MethodPatch, func(_ *dsWorld, s dsSet) string { return task(s) + "/comments/" + id(s.comment) }, "task_comments", func(s dsSet) uuid.UUID { return s.comment }, `{"body":"edited"}`),
		"deleteTaskComment":         plain(1, http.MethodDelete, func(_ *dsWorld, s dsSet) string { return task(s) + "/comments/" + id(s.comment) }),
		"listTaskCommentRevisions":  get(func(_ *dsWorld, s dsSet) string { return task(s) + "/comments/" + id(s.comment) + "/revisions" }),
		"getTaskFollow":             get(func(_ *dsWorld, s dsSet) string { return task(s) + "/follow" }),
		"followTask":                plain(0, http.MethodPut, func(_ *dsWorld, s dsSet) string { return task(s) + "/follow" }),
		"unfollowTask":              plain(1, http.MethodDelete, func(_ *dsWorld, s dsSet) string { return task(s) + "/follow" }),
		"listTaskFollowers":         get(func(_ *dsWorld, s dsSet) string { return task(s) + "/followers" }),
		"addTaskFollower":           plain(0, http.MethodPut, func(w *dsWorld, s dsSet) string { return task(s) + "/followers/" + id(w.supA) }),
		"removeTaskFollower":        plain(1, http.MethodDelete, func(w *dsWorld, s dsSet) string { return task(s) + "/followers/" + id(w.staffA) }),
		"listMentionCandidates":     get(func(_ *dsWorld, s dsSet) string { return task(s) + "/mention-candidates" }),
		"listProjectActivity":       get(func(_ *dsWorld, s dsSet) string { return proj(s) + "/activity" }),
		"listObjectiveActivity":     get(func(_ *dsWorld, s dsSet) string { return obj(s) + "/activity" }),
		"listDivisionActivity":      get(func(w *dsWorld, _ dsSet) string { return divA(w) + "/activity" }),
		"listDivisionLabels":        get(func(w *dsWorld, _ dsSet) string { return divA(w) + "/labels" }),
		"createLabel":               idem(0, http.MethodPost, func(w *dsWorld, _ dsSet) string { return divA(w) + "/labels" }, func(*dsWorld, dsSet) string { return `{"name":"N` + dsKey()[31:] + `","color":"red"}` }),
		"updateLabel":               match(0, http.MethodPatch, func(_ *dsWorld, s dsSet) string { return "/api/v1/labels/" + id(s.label) }, "task_labels", func(s dsSet) uuid.UUID { return s.label }, `{"color":"green"}`),
		"deleteLabel":               plain(1, http.MethodDelete, func(_ *dsWorld, s dsSet) string { return "/api/v1/labels/" + id(s.label) }),
		"getDivision":               get(func(w *dsWorld, _ dsSet) string { return divA(w) }),
		"listDivisionMembers":       get(func(w *dsWorld, _ dsSet) string { return divA(w) + "/members" }),
		"getDivisionMissionSummary": get(func(w *dsWorld, _ dsSet) string { return divA(w) + "/mission-summary" }),
		"listObjectives":            get(func(w *dsWorld, _ dsSet) string { return "/api/v1/objectives" + q(w) }),
		"createObjective": idem(0, http.MethodPost, func(*dsWorld, dsSet) string { return "/api/v1/objectives" }, func(w *dsWorld, _ dsSet) string {
			return `{"division_id":"` + id(w.divA) + `","year":` + strconv.Itoa(w.year) + `,"name":"New"}`
		}),
		"getObjective":       get(func(_ *dsWorld, s dsSet) string { return obj(s) }),
		"updateObjective":    match(0, http.MethodPatch, func(_ *dsWorld, s dsSet) string { return obj(s) }, "objectives", func(s dsSet) uuid.UUID { return s.objective }, `{"name":"Renamed"}`),
		"deleteObjective":    plain(4, http.MethodDelete, func(_ *dsWorld, s dsSet) string { return obj(s) }),
		"setObjectivePeople": match(0, http.MethodPut, func(_ *dsWorld, s dsSet) string { return obj(s) + "/people" }, "objectives", func(s dsSet) uuid.UUID { return s.objective }, `{"people":[]}`),
		"setObjectiveKpiWeights": {build: func(w *dsWorld, s dsSet, c string) *http.Request {
			return dsMatch(http.MethodPut, obj(s)+"/kpi-weights", c, `{"weights":[{"kpi_id":"`+id(s.kpi)+`","weight":100}]}`, w.ver("objectives", s.objective))
		}},
		"listObjectiveKpis": get(func(_ *dsWorld, s dsSet) string { return obj(s) + "/kpis" }),
		"createKpi": idem(0, http.MethodPost, func(_ *dsWorld, s dsSet) string { return obj(s) + "/kpis" }, func(*dsWorld, dsSet) string {
			return `{"name":"New","unit":"x","direction":"higher_is_better","actual_source":"checkins"}`
		}),
		"getKpi":                       get(func(_ *dsWorld, s dsSet) string { return kpi(s) }),
		"listKpis":                     get(func(w *dsWorld, _ dsSet) string { return "/api/v1/kpis" + q(w) }),
		"updateKpi":                    match(0, http.MethodPatch, func(_ *dsWorld, s dsSet) string { return kpi(s) }, "kpis", func(s dsSet) uuid.UUID { return s.kpi }, `{"name":"Renamed"}`),
		"deleteKpi":                    plain(3, http.MethodDelete, func(_ *dsWorld, s dsSet) string { return kpi(s) }),
		"listKpiActivity":              get(func(_ *dsWorld, s dsSet) string { return kpi(s) + "/activity" }),
		"listKpiCheckins":              get(func(_ *dsWorld, s dsSet) string { return "/api/v1/kpis/" + id(s.checkinKPI) + "/checkins" }),
		"listKpiCheckinEvidence":       get(func(_ *dsWorld, s dsSet) string { return ck(s) + "/evidence" }),
		"createKpiCheckinEvidenceLink": idem(0, http.MethodPost, func(_ *dsWorld, s dsSet) string { return ck(s) + "/evidence" }, func(*dsWorld, dsSet) string { return `{"kind":"url","url":"https://example.com/more"}` }),
		"createKpiCheckinEvidenceFile": raw(0, func(_ *dsWorld, s dsSet) string { return ck(s) + "/evidence/files?name=f.png" }, "application/octet-stream", dsPNG),
		"deleteKpiCheckinEvidence":     plain(1, http.MethodDelete, func(_ *dsWorld, s dsSet) string { return ck(s) + "/evidence/" + id(s.evidence) }),
		"getKpiCheckinEvidenceFile":    get(func(_ *dsWorld, s dsSet) string { return ck(s) + "/evidence/" + id(s.evidenceFile) + "/file" }),
		"createKpiEvidenceUpload": raw(0, func(_ *dsWorld, s dsSet) string {
			return "/api/v1/kpis/" + id(s.checkinKPI) + "/evidence-uploads?name=u.png"
		}, "application/octet-stream", dsPNG),
		"listKpiCheckinFeedback":     get(func(_ *dsWorld, s dsSet) string { return ck(s) + "/feedback" }),
		"createKpiCheckinFeedback":   idem(0, http.MethodPost, func(_ *dsWorld, s dsSet) string { return ck(s) + "/feedback" }, func(*dsWorld, dsSet) string { return `{"kind":"note","note":"ok"}` }),
		"upsertKpiCheckin":           idem(0, http.MethodPost, func(_ *dsWorld, s dsSet) string { return "/api/v1/kpis/" + id(s.checkinKPI) + "/checkins" }, func(w *dsWorld, _ dsSet) string { return `{"period_start":"` + w.periodStart + `","value":6}` }),
		"updateKpiCheckin":           match(0, http.MethodPatch, func(_ *dsWorld, s dsSet) string { return ck(s) }, "kpi_checkins", func(s dsSet) uuid.UUID { return s.checkin }, `{"value":7}`),
		"deleteKpiCheckin":           match(2, http.MethodDelete, func(_ *dsWorld, s dsSet) string { return ck(s) }, "kpi_checkins", func(s dsSet) uuid.UUID { return s.checkin }, ""),
		"getObjectiveImportTemplate": get(func(w *dsWorld, _ dsSet) string { return divA(w) + "/imports/objectives/template" }),
		"previewObjectiveImport": raw(0, func(w *dsWorld, _ dsSet) string {
			return divA(w) + "/imports/objectives/preview?year=" + strconv.Itoa(w.year)
		}, xlsx, []byte("not a workbook")),
		"commitObjectiveImport": raw(0, func(w *dsWorld, _ dsSet) string { return divA(w) + "/imports/objectives?year=" + strconv.Itoa(w.year) }, xlsx, []byte("not a workbook")),
		"exportObjectives":      get(func(w *dsWorld, _ dsSet) string { return divA(w) + "/exports/objectives?year=" + strconv.Itoa(w.year) }),
		"listProjects":          get(func(w *dsWorld, _ dsSet) string { return "/api/v1/projects" + q(w) }),
		"createProject": idem(0, http.MethodPost, func(*dsWorld, dsSet) string { return "/api/v1/projects" }, func(w *dsWorld, _ dsSet) string {
			return `{"division_id":"` + id(w.divA) + `","name":"New","start_date":"` + w.today + `","finish_date":"` + w.today + `"}`
		}),
		"getProject":    get(func(_ *dsWorld, s dsSet) string { return proj(s) }),
		"updateProject": match(0, http.MethodPatch, func(_ *dsWorld, s dsSet) string { return proj(s) }, "projects", func(s dsSet) uuid.UUID { return s.project }, `{"name":"Renamed"}`),
		"getProjectTimeline": get(func(_ *dsWorld, s dsSet) string {
			return proj(s) + "/timeline?from=2030-01-01&to=2030-03-31"
		}),
		"listBoardColumns": get(func(_ *dsWorld, s dsSet) string { return proj(s) + "/board-columns" }),
		"replaceBoardColumns": idem(0, http.MethodPost, func(_ *dsWorld, s dsSet) string { return proj(s) + "/board-columns" }, func(*dsWorld, dsSet) string {
			return `{"columns":[{"name":"Todo","category":"todo"},{"name":"Doing","category":"in_progress"},{"name":"Review","category":"review"},{"name":"Done","category":"done"}]}`
		}),
		"deleteProject":              plain(4, http.MethodDelete, func(_ *dsWorld, s dsSet) string { return proj(s) }),
		"setProjectPeople":           match(0, http.MethodPut, func(_ *dsWorld, s dsSet) string { return proj(s) + "/people" }, "projects", func(s dsSet) uuid.UUID { return s.project }, `{"people":[]}`),
		"listTasks":                  get(func(w *dsWorld, _ dsSet) string { return "/api/v1/tasks" + q(w) }),
		"createTask":                 idem(0, http.MethodPost, func(*dsWorld, dsSet) string { return "/api/v1/tasks" }, func(w *dsWorld, _ dsSet) string { return `{"division_id":"` + id(w.divA) + `","title":"New"}` }),
		"getTask":                    get(func(_ *dsWorld, s dsSet) string { return task(s) }),
		"getTaskByKey":               get(func(w *dsWorld, s dsSet) string { return "/api/v1/tasks/by-key" + q(w) + "&key=" + w.taskKey(s.task) }),
		"updateTask":                 match(0, http.MethodPatch, func(_ *dsWorld, s dsSet) string { return task(s) }, "tasks", func(s dsSet) uuid.UUID { return s.task }, `{"title":"Renamed"}`),
		"deleteTask":                 plain(3, http.MethodDelete, func(_ *dsWorld, s dsSet) string { return task(s) }),
		"restoreTask":                idem(3, http.MethodPost, func(_ *dsWorld, s dsSet) string { return task(s) + "/restore" }, nil),
		"submitTask":                 idem(0, http.MethodPost, func(_ *dsWorld, s dsSet) string { return task(s) + "/submit" }, func(*dsWorld, dsSet) string { return `{}` }),
		"moveTask":                   idem(0, http.MethodPost, func(_ *dsWorld, s dsSet) string { return task(s) + "/move" }, func(*dsWorld, dsSet) string { return `{"status":"in_progress"}` }),
		"setTaskLabels":              idem(0, http.MethodPost, func(_ *dsWorld, s dsSet) string { return task(s) + "/labels" }, func(_ *dsWorld, s dsSet) string { return `{"label_ids":["` + id(s.label) + `"]}` }),
		"archiveTask":                idem(1, http.MethodPost, func(_ *dsWorld, s dsSet) string { return task(s) + "/archive" }, nil),
		"unarchiveTask":              idem(2, http.MethodPost, func(_ *dsWorld, s dsSet) string { return task(s) + "/unarchive" }, nil),
		"getReview":                  get(func(_ *dsWorld, s dsSet) string { return "/api/v1/reviews/" + id(s.review) }),
		"updateReviewNotes":          idem(0, http.MethodPost, func(_ *dsWorld, s dsSet) string { return "/api/v1/reviews/" + id(s.review) + "/notes" }, func(*dsWorld, dsSet) string { return `{"submit_notes":"n"}` }),
		"decideReview":               idem(1, http.MethodPost, func(_ *dsWorld, s dsSet) string { return "/api/v1/reviews/" + id(s.review) + "/decision" }, func(*dsWorld, dsSet) string { return `{"decision":"approve"}` }),
		"undoReviewDecision":         idem(2, http.MethodPost, func(_ *dsWorld, s dsSet) string { return "/api/v1/reviews/" + id(s.review) + "/decision/undo" }, nil),
		"getDashboardDivision":       get(func(w *dsWorld, _ dsSet) string { return "/api/v1/dashboard/divisions/" + id(w.divA) }),
		"getDashboardWorkload":       get(func(w *dsWorld, _ dsSet) string { return "/api/v1/dashboard/workload" + q(w) }),
		"listDivisionPersonalScores": get(func(w *dsWorld, _ dsSet) string { return "/api/v1/dashboard/divisions/" + id(w.divA) + "/people" }),
		"checkPersonalScore": idem(0, http.MethodPost, func(w *dsWorld, _ dsSet) string { return "/api/v1/people/" + id(w.staffA) + "/score/check" },
			func(w *dsWorld, _ dsSet) string { return `{"year":2026,"division_id":"` + id(w.divA) + `"}` }),
	}
}

func TestDivisionScopeCatalog(t *testing.T) {
	t.Parallel()
	cases := dsCases()
	var division []string
	for op, p := range authz.Policies {
		switch p.Scope {
		case authz.ScopeDivision:
			division = append(division, op)
		case authz.ScopeTenant, authz.ScopeCrossDivision:
		default:
			t.Errorf("policy %s has no scope", op)
		}
	}
	for _, op := range division {
		if _, ok := cases[op]; !ok {
			t.Errorf("division-scoped operation %s has no case in dsCases (add one so it is tested for the 404-for-other-division rule)", op)
		}
	}
	for op := range cases {
		if p, ok := authz.Policies[op]; !ok || p.Scope != authz.ScopeDivision {
			t.Errorf("dsCases lists %s, which is not a division-scoped policy", op)
		}
	}
}

type dsOutcome struct {
	op     string
	actor  string
	status int
}

func dsOrdered(cases map[string]dsCase) []string {
	ops := make([]string, 0, len(cases))
	for op := range cases {
		ops = append(ops, op)
	}
	slices.SortFunc(ops, func(a, b string) int {
		return cmp.Or(cmp.Compare(cases[a].phase, cases[b].phase), strings.Compare(a, b))
	})
	return ops
}

func TestDivisionScopeEveryOperation(t *testing.T) {
	t.Parallel()
	w := dsNewWorld(t)
	cases := dsCases()
	ops := dsOrdered(cases)
	var log []dsOutcome
	outsiders := []struct{ name, cookie string }{{"supervisor of B", w.supBC}, {"staff of B", w.staffBC}}
	for _, op := range ops {
		for _, o := range outsiders {
			rw := do(w.h, cases[op].build(w, w.sets["manager"], o.cookie))
			log = append(log, dsOutcome{op, o.name, rw.Code})
			if rw.Code != http.StatusNotFound {
				t.Errorf("%s by %s = %d, want 404; body %s", op, o.name, rw.Code, rw.Body)
				continue
			}
			var p httpx.Problem
			if err := json.Unmarshal(rw.Body.Bytes(), &p); err != nil || p.Code != httpx.CodeNotFound {
				t.Errorf("%s by %s: problem %+v (%v), want code %s", op, o.name, p, err, httpx.CodeNotFound)
			}
		}
	}
	for _, actor := range []struct{ name, cookie string }{{"manager", w.mgrC}, {"admin", w.adminC}} {
		for _, op := range ops {
			r := cases[op].build(w, w.sets[actor.name], actor.cookie)
			rw := do(w.h, r)
			log = append(log, dsOutcome{op, actor.name, rw.Code})
			switch {
			case rw.Code == http.StatusNotFound || rw.Code >= 500:
				t.Errorf("%s by %s = %d, want the normal outcome; body %s", op, actor.name, rw.Code, rw.Body)
			case r.Method == http.MethodGet && rw.Code/100 != 2:
				t.Errorf("%s by %s = %d, want 2xx; body %s", op, actor.name, rw.Code, rw.Body)
			}
		}
	}
	dsWriteEvidence(t, "every-operation.txt", log)
}

func dsWriteEvidence(t *testing.T, name string, log []dsOutcome) {
	t.Helper()
	var b strings.Builder
	for _, o := range log {
		fmt.Fprintf(&b, "%-34s %-16s %d\n", o.op, o.actor, o.status)
	}
	t.Logf("%s:\n%s", name, b.String())
}

func TestDivisionScopeCrossTenantIs404(t *testing.T) {
	t.Parallel()
	w := dsNewWorld(t)
	other := w.f.db.SeedTenant(t, "Other")
	foreignAdmin := w.f.addUser(t, other, "ds-fadmin@example.test", "admin")
	foreignMgr := w.f.addUser(t, other, "ds-fmgr@example.test", "manager")
	foreignDiv := w.f.dsDivision(t, other, "Alpha")
	foreignSup := w.f.addUser(t, other, "ds-fsup@example.test", "")
	w.f.addMember(t, other, foreignDiv, foreignSup, "supervisor")
	cases := dsCases()
	for _, op := range dsOrdered(cases) {
		for _, a := range []struct {
			name string
			user uuid.UUID
		}{{"foreign admin", foreignAdmin}, {"foreign manager", foreignMgr}, {"foreign supervisor", foreignSup}} {
			cookie := w.f.loginIn(t, other, a.user)
			r := cases[op].build(w, w.sets["manager"], cookie)
			if dsBodyDivision[op] {
				dsSameAsUnknownDivision(t, w, op, a.name, r, cases[op].build(w, w.sets["manager"], cookie))
				continue
			}
			if rw := do(w.h, r); rw.Code != http.StatusNotFound {
				t.Errorf("%s by %s = %d, want 404; body %s", op, a.name, rw.Code, rw.Body)
			}
		}
	}
}

var dsBodyDivision = map[string]bool{"createKnowledge": true, "createObjective": true, "createProject": true,
	"createRecurringSeries": true, "createTask": true, "importKnowledge": true}

func dsSameAsUnknownDivision(t *testing.T, w *dsWorld, op, actor string, real, control *http.Request) {
	t.Helper()
	body, err := io.ReadAll(control.Body)
	if err != nil {
		t.Fatal(err)
	}
	unknown := uuid.NewV7().String()
	swapped := bytes.ReplaceAll(body, []byte(w.divA.String()), []byte(unknown))
	control.URL.RawQuery = strings.ReplaceAll(control.URL.RawQuery, w.divA.String(), unknown)
	control.Body = io.NopCloser(bytes.NewReader(swapped))
	control.ContentLength = int64(len(swapped))
	got, want := do(w.h, real), do(w.h, control)
	var gp, wp httpx.Problem
	_ = json.Unmarshal(got.Body.Bytes(), &gp)
	_ = json.Unmarshal(want.Body.Bytes(), &wp)
	if got.Code/100 == 2 || got.Code != want.Code || gp.Code != wp.Code || len(gp.Errors) != len(wp.Errors) {
		t.Errorf("%s by %s = %d %s; an unknown division gives %d %s", op, actor, got.Code, got.Body, want.Code, want.Body)
	}
}

type dsNoScopeAPI struct {
	gen.StrictServerInterface
	tasks, review bool
}

func (a *dsNoScopeAPI) ListTasks(context.Context, gen.ListTasksRequestObject) (gen.ListTasksResponseObject, error) {
	a.tasks = true
	return gen.ListTasks200JSONResponse{}, nil
}

func (a *dsNoScopeAPI) GetReview(ctx context.Context, _ gen.GetReviewRequestObject) (gen.GetReviewResponseObject, error) {
	a.review = true
	if err := authz.Require(ctx, authz.ActionMeRead, authz.Resource{}); err != nil {
		return nil, err
	}
	return gen.GetReview200JSONResponse{}, nil
}

func TestDivisionScopeHandlerWithoutScopeIs500(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	div, other := f.dsDivision(t, f.tenant, "Alpha"), f.dsDivision(t, f.tenant, "Beta")
	staff := f.addUser(t, f.tenant, "ds-staff@example.test", "")
	f.addMember(t, f.tenant, div, staff, "staff")
	staffC := f.login(t, staff)
	api := &dsNoScopeAPI{}
	h := f.handler(t, api, server.Options{})

	rw := do(h, req(http.MethodGet, "/api/v1/reviews/"+uuid.NewV7().String(), f.cookie, ""))
	if !api.review {
		t.Fatal("GetReview stub did not run")
	}
	problemOf(t, rw, http.StatusInternalServerError, httpx.CodeInternal)

	if rw := do(h, req(http.MethodGet, "/api/v1/tasks?division_id="+div.String(), staffC, "")); rw.Code != http.StatusOK || !api.tasks {
		t.Fatalf("list with a guard-installed scope = %d (ran %v) %s", rw.Code, api.tasks, rw.Body)
	}
	api.tasks = false
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/tasks?division_id="+other.String(), staffC, "")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/tasks?division_id="+uuid.NewV7().String(), staffC, "")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/tasks", staffC, "")), http.StatusBadRequest, httpx.CodeInvalidParameter)
	if api.tasks {
		t.Fatal("ListTasks ran for an unknown or missing division")
	}
}
