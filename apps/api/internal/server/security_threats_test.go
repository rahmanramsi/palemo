package server_test

import (
	"bytes"
	"cmp"
	"context"
	"encoding/json/v2"
	"fmt"
	"iter"
	"log/slog"
	"maps"
	"net/http"
	"net/http/httptest"
	"reflect"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/xuri/excelize/v2"

	"github.com/palemo/palemo/api/internal/api/gen"
	"github.com/palemo/palemo/api/internal/api/handlers"
	"github.com/palemo/palemo/api/internal/server"
)

var reParam = regexp.MustCompile(`\{(\w+)\}`)

const thPersonIsNoChild = "the second id is a person of the organization, not a record inside the first"

var thNotNested = map[string]string{
	"putDivisionMember":    thPersonIsNoChild,
	"deleteDivisionMember": thPersonIsNoChild,
	"addTaskFollower":      thPersonIsNoChild,
	"removeTaskFollower":   thPersonIsNoChild,
}

func TestAChildIsNeverFoundUnderAnotherParent(t *testing.T) {
	t.Parallel()
	m := newMatrixWorld(t)
	rows, cases := mxRows(), dsCases()
	mine, other := m.sets["admin"], m.sets["manager"]
	unused := maps.Clone(thNotNested)
	ops := server.SpecOperations(t)
	slices.SortStableFunc(ops, func(a, b server.SpecOperation) int {
		return cmp.Or(cmp.Compare(strings.Count(a.Pattern, "DELETE "), strings.Count(b.Pattern, "DELETE ")), cmp.Compare(len(b.Pattern), len(a.Pattern)))
	})
	for _, op := range ops {
		params := reParam.FindAllStringSubmatch(op.Pattern, -1)
		if len(params) < 2 {
			continue
		}
		if _, person := thNotNested[op.ID]; person {
			delete(unused, op.ID)
			continue
		}
		build, _ := mxBuilder(op.ID, rows[op.ID], cases)
		r := capture(t, build(m, mine, m.actors["admin"]))
		_, pattern, _ := strings.Cut(op.Pattern, " ")
		segments, names := strings.Split(r.URL.Path, "/"), strings.Split(pattern, "/")
		parent := map[string]string{"task_id": other.task.String(), "knowledge_id": other.written.String(), "kpi_id": other.kpi.String()}[params[0][1]]
		if parent == "" {
			t.Errorf("%s: no other parent for {%s}: add one, or a reason to thNotNested", op.ID, params[0][1])
			continue
		}
		for i, name := range names {
			switch {
			case name == "{"+params[0][1]+"}":
				segments[i] = parent
			case name == "{name}" && len(params) == 2:
				added := do(m.h, addPicture("/api/v1/knowledge/"+mine.written.String(), m.adminC, dsKey(), mxPicture(m)))
				mustStatus(t, added, http.StatusCreated)
				segments[i] = jsonField(added, "name")
			}
		}
		before := m.mark()
		moved := r.fresh(nil)
		moved.URL.Path = strings.Join(segments, "/")
		m.checkRefusal(op.ID+" under another parent", "404", do(m.h, moved))
		if changed := m.changedSince(before); len(changed) > 0 {
			t.Errorf("%s under another parent changed %v", op.ID, changed)
		}
		if own := do(m.h, r.fresh(nil)); own.Code >= http.StatusBadRequest {
			t.Errorf("%s under its own parent = %d %s", op.ID, own.Code, clip(own.Body.String()))
		}
	}
	for op := range unused {
		t.Errorf("thNotNested lists %s, which has no nested ids", op)
	}
}

func thQueryParams() map[string][]string {
	out := map[string][]string{}
	api := reflect.TypeFor[gen.StrictServerInterface]()
	for i := range api.NumMethod() {
		method := api.Method(i)
		params, ok := method.Type.In(1).FieldByName("Params")
		if !ok {
			continue
		}
		op := strings.ToLower(method.Name[:1]) + method.Name[1:]
		for j := range params.Type.NumField() {
			if name, _, _ := strings.Cut(params.Type.Field(j).Tag.Get("form"), ","); name != "" {
				out[op] = append(out[op], name)
			}
		}
	}
	return out
}

func TestHostileQueryValuesNeverReachTheDatabaseAsSQL(t *testing.T) {
	t.Parallel()
	m := newMatrixWorld(t)
	rows, cases, params := mxRows(), dsCases(), thQueryParams()
	if len(params) < 60 {
		t.Fatalf("only %d operations with query parameters found", len(params))
	}
	payloads := []string{`' OR '1'='1`, `x'); DROP TABLE tasks; --`, `%_\`, "\x00", "\xff\xfe", strings.Repeat("9", 400), `{"$ne":null}`, `../../etc/passwd`}
	thEach(maps.Keys(params), func(op string) {
		names, row := params[op], rows[op]
		outcomes := mxOutcomes(t, op, row.expect)
		who := 0
		for i, want := range outcomes {
			if want == "ok" {
				who = i
			}
		}
		actor := m.actors[mxActorNames[who]]
		build, _ := mxBuilder(op, row, cases)
		r := capture(t, build(m, m.sets["denied"], actor))
		for _, name := range names {
			for _, payload := range payloads {
				hostile := r.fresh(func(h http.Header) {
					if h.Get("Idempotency-Key") != "" {
						h.Set("Idempotency-Key", dsKey())
					}
				})
				q := hostile.URL.Query()
				q.Set(name, payload)
				hostile.URL.RawQuery = q.Encode()
				rw := do(m.h, hostile)
				label := op + " with " + name + "=" + strconv.Quote(clip(payload))
				if rw.Code >= http.StatusInternalServerError {
					t.Errorf("%s = %d %s", label, rw.Code, clip(rw.Body.String()))
				}
				m.checkResponse(label, rw)
				for _, secret := range m.hiddenFrom(actor.name) {
					if strings.Contains(rw.Body.String(), secret) {
						t.Errorf("%s shows %s to %s", label, secret, actor.name)
					}
				}
			}
		}
	})
}

func thEach(ops iter.Seq[string], check func(op string)) {
	var wg sync.WaitGroup
	slots := make(chan struct{}, 8)
	for op := range ops {
		slots <- struct{}{}
		wg.Go(func() {
			defer func() { <-slots }()
			check(op)
		})
	}
	wg.Wait()
}

func TestHostileTextInBodiesNeverCausesAServerError(t *testing.T) {
	t.Parallel()
	m := newMatrixWorld(t)
	rows, cases := mxRows(), dsCases()
	fields := 0
	for _, op := range server.SpecOperations(t) {
		who := slices.Index(mxOutcomes(t, op.ID, rows[op.ID].expect), "ok")
		if !op.HasBody || who < 0 {
			continue
		}
		build, _ := mxBuilder(op.ID, rows[op.ID], cases)
		r := capture(t, build(m, m.sets["denied"], m.actors[mxActorNames[who]]))
		var body map[string]any
		if json.Unmarshal(r.body, &body) != nil {
			continue
		}
		for _, field := range slices.Sorted(maps.Keys(body)) {
			for _, hostile := range []any{"a\x00b", strings.Repeat("9", 400), -1e300, []any{[]any{}}, map[string]any{"\x00": nil}, nil} {
				changed := maps.Clone(body)
				changed[field] = hostile
				sent, err := json.Marshal(changed)
				if err != nil {
					t.Fatal(err)
				}
				fields++
				request := mxRequest{Request: r.Request, body: sent}.fresh(func(h http.Header) {
					if h.Get("Idempotency-Key") != "" {
						h.Set("Idempotency-Key", dsKey())
					}
				})
				label := op.ID + " with " + field + "=" + clip(fmt.Sprintf("%.40q", fmt.Sprint(hostile)))
				rw := do(m.h, request)
				if rw.Code >= http.StatusInternalServerError {
					t.Errorf("%s = %d %s", label, rw.Code, clip(rw.Body.String()))
				}
				m.checkResponse(label, rw)
			}
		}
	}
	if fields < 300 {
		t.Errorf("only %d hostile bodies were sent", fields)
	}
}

func TestACachedTagNeverAnswersForAnotherPerson(t *testing.T) {
	t.Parallel()
	m := newMatrixWorld(t)
	rows, cases := mxRows(), dsCases()
	tagged := 0
	for _, op := range server.SpecOperations(t) {
		row := rows[op.ID]
		if ctMutation(op) || row.public != "" || op.ID == "openEventStream" {
			continue
		}
		build, _ := mxBuilder(op.ID, row, cases)
		outcomes := mxOutcomes(t, op.ID, row.expect)
		tag := "*"
		for i, want := range outcomes {
			if want == "ok" {
				if etag := do(m.h, build(m, m.sets["denied"], m.actors[mxActorNames[i]])).Header().Get("ETag"); etag != "" {
					tag, tagged = etag, tagged+1
				}
				break
			}
		}
		for i, want := range outcomes {
			if want == "ok" {
				continue
			}
			r := build(m, m.sets["denied"], m.actors[mxActorNames[i]])
			r.Header.Set("If-None-Match", tag)
			m.checkRefusal(op.ID+" with the cached tag of a reader, by "+mxActorNames[i], want, do(m.h, r))
		}
	}
	if tagged < 5 {
		t.Errorf("only %d operations answered with an ETag", tagged)
	}
}

func TestClientErrorReportsKeepPersonalDataOutOfTheLog(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	var log bytes.Buffer
	d := f.deps()
	d.Logger = slog.New(slog.NewJSONHandler(&log, nil))
	h, err := server.NewHandler(server.Options{Logger: slog.New(slog.DiscardHandler), DB: f.db.App, MaxBodyBytes: ctMaxBody,
		API: handlers.New(d), Sessions: f.sess, Idempotency: d.Idempotency})
	if err != nil {
		t.Fatal(err)
	}
	report := func(fields map[string]string, cookie string) *httptest.ResponseRecorder {
		all := map[string]string{"message": "m", "route": "/", "app_version": "1", "occurred_at": "2026-01-01T00:00:00Z"}
		maps.Copy(all, fields)
		body, err := json.Marshal(all)
		if err != nil {
			t.Fatal(err)
		}
		return do(h, req(http.MethodPost, "/api/v1/client-errors", cookie, string(body)))
	}
	secrets := []string{"sari@example.test", "tok-in-query", "081234567890", "01890a5d-ac96-774b-bcce-b302099a8057"}
	text := "mail sari@example.test url https://x.test/a?token=tok-in-query phone 081234567890\nlevel=ERROR forged"
	mustStatus(t, report(map[string]string{"message": text, "stack": text, "error_name": text,
		"route": "/tasks/01890a5d-ac96-774b-bcce-b302099a8057?token=tok-in-query"}, f.cookie), http.StatusAccepted)
	for _, secret := range append(secrets, f.cookie) {
		if strings.Contains(log.String(), secret) {
			t.Errorf("the log shows %q: %s", secret, log.String())
		}
	}
	if lines := strings.Count(strings.TrimSpace(log.String()), "\n") + 1; lines != 1 {
		t.Errorf("one report wrote %d log lines", lines)
	}
	log.Reset()
	for field, tooLong := range map[string]int{"message": 1001, "route": 501, "app_version": 65, "error_name": 201, "stack": 8001} {
		mustStatus(t, report(map[string]string{field: strings.Repeat("a", tooLong)}, ""), http.StatusUnprocessableEntity)
	}
	if log.Len() > 0 {
		t.Errorf("refused reports were logged: %s", clip(log.String()))
	}
}

func TestAuthConfigShowsOnlyLoginMethods(t *testing.T) {
	t.Parallel()
	m := newMatrixWorld(t)
	rw := do(m.h, req(http.MethodGet, "/api/v1/auth/config", "", ""))
	mustStatus(t, rw, http.StatusOK)
	var shown map[string]any
	if err := json.Unmarshal(rw.Body.Bytes(), &shown); err != nil {
		t.Fatal(err)
	}
	if got, want := slices.Sorted(maps.Keys(shown)), []string{"dev_login_enabled", "ecopa_enabled", "ecopa_login_url", "ecopa_logout_url"}; !slices.Equal(got, want) {
		t.Errorf("auth config shows %v, want %v", got, want)
	}
	if shown["dev_login_enabled"] != false {
		t.Errorf("dev_login_enabled = %v outside development", shown["dev_login_enabled"])
	}
}

func TestEvidenceLinksAreNeverFetched(t *testing.T) {
	t.Parallel()
	var hits atomic.Int32
	target := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { hits.Add(1) }))
	t.Cleanup(target.Close)
	m := newMatrixWorld(t)
	s := m.sets["admin"]
	path := "/api/v1/kpis/" + s.checkinKPI.String() + "/checkins/" + s.checkin.String() + "/evidence"
	add := func(link string) int {
		body, _ := json.Marshal(map[string]string{"kind": "url", "url": link})
		return do(m.h, dsIdem(http.MethodPost, path, m.adminC, string(body))).Code
	}
	if code := add(target.URL + "/internal"); code != http.StatusCreated && code != http.StatusUnprocessableEntity {
		t.Errorf("link to a local address = %d", code)
	}
	mustStatus(t, do(m.h, req(http.MethodGet, path, m.adminC, "")), http.StatusOK)
	for _, link := range []string{"javascript:alert(1)", "data:text/html,x", "file:///etc/passwd", "//evil.example.test", "https://user:pass@example.test/"} {
		if code := add(link); code != http.StatusUnprocessableEntity {
			t.Errorf("link %q = %d, want 422", link, code)
		}
	}
	if n := hits.Load(); n != 0 {
		t.Errorf("the server fetched an evidence link %d times", n)
	}
}

func TestExportedTextIsNeverAFormula(t *testing.T) {
	t.Parallel()
	m := newMatrixWorld(t)
	hostile := []string{`=HYPERLINK("https://evil.example.test","x")`, `+1+1`, `-1+1`, `@SUM(A1)`, "\t=1+1"}
	for _, name := range hostile {
		m.f.seedObjective(t, m.f.tenant, m.divA, m.supA, m.year, name)
	}
	book, err := excelize.OpenReader(bytes.NewReader(m.workbook()))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = book.Close() })
	found := map[string]bool{}
	for _, sheet := range book.GetSheetList() {
		cells, err := book.GetRows(sheet)
		if err != nil {
			t.Fatal(err)
		}
		for y, row := range cells {
			for x, value := range row {
				at, _ := excelize.CoordinatesToCellName(x+1, y+1)
				if formula, err := book.GetCellFormula(sheet, at); err != nil || formula != "" {
					t.Errorf("%s!%s is the formula %q (%v)", sheet, at, formula, err)
				}
				for _, name := range hostile {
					found[name] = found[name] || strings.Contains(value, strings.TrimSpace(name))
				}
			}
		}
	}
	for _, name := range hostile {
		if !found[name] {
			t.Errorf("objective %q is missing from the export", name)
		}
	}
}

func TestConcurrentScoreDecisionsLeaveOneResult(t *testing.T) {
	t.Parallel()
	m := newMatrixWorld(t)
	person := m.newScoredPerson()
	race := func(action, body string) map[int]int {
		var mu sync.Mutex
		var wg sync.WaitGroup
		codes := map[int]int{}
		for i := range 8 {
			wg.Go(func() {
				cookie := m.adminC
				if i%2 == 0 {
					cookie = m.mgrC
				}
				code := do(m.h, dsIdem(http.MethodPost, "/api/v1/people/"+person.String()+"/score/"+action, cookie, body)).Code
				mu.Lock()
				codes[code]++
				mu.Unlock()
			})
		}
		wg.Wait()
		return codes
	}
	for round, step := range []struct{ action, body string }{
		{"set", m.scoreBody(person)}, {"unlock", `{"year":` + strconv.Itoa(m.year-1) + `,"reason":"r"}`}, {"set", ""},
	} {
		body := step.body
		if body == "" {
			body = m.scoreBody(person)
		}
		if codes := race(step.action, body); codes[http.StatusOK] != 1 || codes[http.StatusConflict] != 7 {
			t.Errorf("round %d, %s at the same time = %v, want one 200 and seven 409", round, step.action, codes)
		}
	}
	recorded := map[string]int{}
	m.f.db.Seed(t, m.f.tenant, func(tx pgx.Tx) error {
		rows, err := tx.Query(context.Background(), `SELECT action, count(*) FROM audit_events WHERE action LIKE 'personal_score.%' GROUP BY action`)
		if err != nil {
			return err
		}
		var action string
		var n int
		_, err = pgx.ForEachRow(rows, []any{&action, &n}, func() error { recorded[action] = n; return nil })
		return err
	})
	if want := map[string]int{"personal_score.set": 2, "personal_score.unlock": 1}; !maps.Equal(recorded, want) {
		t.Errorf("audit events = %v, want %v", recorded, want)
	}
}
