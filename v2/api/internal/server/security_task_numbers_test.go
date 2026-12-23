package server_test

import (
	"context"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/kpiimport"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
)

type numberedTask struct {
	ID      string `json:"id"`
	Number  int64  `json:"number"`
	Key     string `json:"key"`
	Version int32  `json:"version"`
}

type prefixedDivision struct {
	ID          string `json:"id"`
	TaskPrefix  string `json:"task_prefix"`
	Version     int32  `json:"version"`
	Permissions struct {
		CanChangeTaskPrefix bool `json:"can_change_task_prefix"`
	} `json:"permissions"`
}

func createDivisionAPI(t *testing.T, h http.Handler, cookie, name string) prefixedDivision {
	t.Helper()
	return decodeJSON[prefixedDivision](t, do(h, idemReq(http.MethodPost, "/api/v1/divisions", cookie, `{"name":"`+name+`"}`)), http.StatusCreated)
}

func createNumbered(t *testing.T, h http.Handler, cookie, body string) numberedTask {
	t.Helper()
	return decodeJSON[numberedTask](t, do(h, withIdemKey(req(http.MethodPost, "/api/v1/tasks", cookie, body))), http.StatusCreated)
}

func taskNumbers(t *testing.T, f *fixture, division uuid.UUID) []int64 {
	t.Helper()
	var out []int64
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		rows, err := tx.Query(context.Background(), `SELECT number FROM tasks WHERE division_id = $1 ORDER BY number`, division)
		if err != nil {
			return err
		}
		out, err = pgx.CollectRows(rows, pgx.RowTo[int64])
		return err
	})
	return out
}

func counterOf(t *testing.T, f *fixture, division uuid.UUID) int64 {
	t.Helper()
	var n int64
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		return tx.QueryRow(context.Background(), `SELECT task_counter FROM divisions WHERE id = $1`, division).Scan(&n)
	})
	return n
}

func seq(from, to int64) []int64 {
	out := make([]int64, 0, to-from+1)
	for i := from; i <= to; i++ {
		out = append(out, i)
	}
	return out
}

func TestDivisionAutoTaskPrefix(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	for _, c := range []struct{ name, want string }{
		{"Pemasaran", "PEM"}, {"Pembelian", "PEM2"}, {"Pémbangunan", "PEM3"}, {"123 !!", "DIV"}, {"IT", "IT"},
		{"Ölçüm", "OLC"}, {"456", "DIV2"},
	} {
		if d := createDivisionAPI(t, h, f.cookie, c.name); d.TaskPrefix != c.want || !d.Permissions.CanChangeTaskPrefix {
			t.Errorf("division %q: prefix = %q (flag %v), want %q", c.name, d.TaskPrefix, d.Permissions.CanChangeTaskPrefix, c.want)
		}
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'division.create' AND after->>'task_prefix' = 'PEM2'`); n != 1 {
		t.Fatalf("division.create audit with task_prefix = %d", n)
	}
}

func TestTaskNumbersPerCreationPath(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := createDivisionAPI(t, h, f.cookie, "Keuangan")
	divID := uuid.MustParse(div.ID)
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	f.seedTeam(t, f.tenant, divID, "Team", staff)
	staffC := f.login(t, staff)
	base := `{"division_id":"` + div.ID + `","assignee_ids":["` + staff.String() + `"],`

	dialog := createNumbered(t, h, staffC, base+`"title":"Dialog"}`)
	if dialog.Number != 1 || dialog.Key != "KEU-1" {
		t.Fatalf("dialog task = %+v", dialog)
	}
	quick := createNumbered(t, h, staffC, base+`"title":"Quick","status":"in_progress"}`)
	if quick.Number != 2 || quick.Key != "KEU-2" {
		t.Fatalf("quick card = %+v", quick)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'task.create' AND entity_id = $1 AND (after->>'number')::bigint = 2`,
		uuid.MustParse(quick.ID)); n != 1 {
		t.Fatalf("task.create audit with number = %d", n)
	}

	loc, _ := time.LoadLocation("Asia/Jakarta")
	today := time.Now().In(loc).Format(time.DateOnly)
	series := decodeJSON[seriesBody](t, do(h, idempotent(req(http.MethodPost, "/api/v1/recurring-series", f.cookie,
		`{"division_id":"`+div.ID+`","title":"Daily","frequency":"daily","start_date":"`+today+`","assignee_ids":["`+staff.String()+`"]}`), "series-num")),
		http.StatusCreated)
	if series.LatestTaskID == nil {
		t.Fatalf("series created no task: %+v", series)
	}
	occ := decodeJSON[numberedTask](t, do(h, req(http.MethodGet, "/api/v1/tasks/"+*series.LatestTaskID, f.cookie, "")), http.StatusOK)
	if occ.Number != 3 || occ.Key != "KEU-3" {
		t.Fatalf("recurring occurrence = %+v", occ)
	}

	if got := taskNumbers(t, f, divID); !slices.Equal(got, seq(1, 3)) || counterOf(t, f, divID) != 3 {
		t.Fatalf("numbers = %v counter = %d", got, counterOf(t, f, divID))
	}
	if got := listIDsOrdered(t, h, f.cookie, "division_id="+div.ID+"&q=keu-2"); len(got) != 1 {
		t.Fatalf("q=keu-2 = %v", got)
	}
}

func TestTaskNumbersFromKpiImport(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	year := time.Now().Year()
	div := f.seedDivision(t, f.tenant, "BD")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	f.seedSupervisor(t, f.tenant, div, sup, f.admin)
	f.exec(t, f.tenant, `UPDATE divisions SET task_counter = 7 WHERE id = $1`, div)
	commit := "/api/v1/divisions/" + div.String() + "/imports/objectives?year=" + strconv.Itoa(year)
	res := decodeImport(t, do(h, idempotent(xlsxReq(http.MethodPost, commit, f.login(t, sup), kpiimport.MediaTypeXLSX,
		ownerLikeWorkbook(t, year, "1. Grow revenue")), "imp-num")))
	if !res.Committed {
		t.Fatalf("import not committed: %+v", res.Summary)
	}
	got := taskNumbers(t, f, div)
	if len(got) == 0 || !slices.Equal(got, seq(8, int64(7+len(got)))) || counterOf(t, f, div) != int64(7+len(got)) {
		t.Fatalf("imported numbers = %v counter = %d", got, counterOf(t, f, div))
	}
}

func TestTaskNumbersConcurrentCreatesAreUniqueWithoutGaps(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "Ops")
	body := `{"division_id":"` + div.String() + `","title":"Parallel"}`
	const n = 50
	codes := make([]int, n)
	var wg sync.WaitGroup
	for i := range n {
		wg.Go(func() {
			codes[i] = do(h, withIdemKey(req(http.MethodPost, "/api/v1/tasks", f.cookie, body))).Code
		})
	}
	wg.Wait()
	for i, c := range codes {
		if c != http.StatusCreated {
			t.Fatalf("create %d = %d", i, c)
		}
	}
	if got := taskNumbers(t, f, div); !slices.Equal(got, seq(1, n)) || counterOf(t, f, div) != n {
		t.Fatalf("numbers = %v counter = %d", got, counterOf(t, f, div))
	}
}

func TestTaskCounterRepairAndNoReuse(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "Ops")
	body := `{"division_id":"` + div.String() + `","title":"T"}`
	first := createNumbered(t, h, f.cookie, body)
	second := createNumbered(t, h, f.cookie, body)
	mustStatus(t, do(h, withIfMatch(http.MethodDelete, "/api/v1/tasks/"+second.ID, f.cookie, "", strconv.Itoa(int(second.Version)))), http.StatusNoContent)
	if third := createNumbered(t, h, f.cookie, body); first.Number != 1 || third.Number != 3 {
		t.Fatalf("numbers after delete = %d, %d", first.Number, third.Number)
	}
	f.exec(t, f.tenant, `UPDATE divisions SET task_counter = 1 WHERE id = $1`, div)
	if fourth := createNumbered(t, h, f.cookie, body); fourth.Number != 4 {
		t.Fatalf("number after lagging counter = %d, want 4", fourth.Number)
	}
}

func TestTaskCreateReplayKeepsNumber(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "Ops")
	body := `{"division_id":"` + div.String() + `","title":"Once"}`
	first := decodeJSON[numberedTask](t, do(h, idempotent(req(http.MethodPost, "/api/v1/tasks", f.cookie, body), "task-num-1")), http.StatusCreated)
	again := decodeJSON[numberedTask](t, do(h, idempotent(req(http.MethodPost, "/api/v1/tasks", f.cookie, body), "task-num-1")), http.StatusCreated)
	if first.ID != again.ID || first.Number != 1 || again.Number != 1 || counterOf(t, f, div) != 1 {
		t.Fatalf("first = %+v again = %+v counter = %d", first, again, counterOf(t, f, div))
	}
}

func byKeyPath(division, key string) string {
	return "/api/v1/tasks/by-key?division_id=" + division + "&key=" + url.QueryEscape(key)
}

func TestTaskByKeyAndPrefixSecurity(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	divA := createDivisionAPI(t, h, f.cookie, "Keuangan")
	divB := createDivisionAPI(t, h, f.cookie, "Operasi")
	a, b := uuid.MustParse(divA.ID), uuid.MustParse(divB.ID)
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	mgr := f.addUser(t, f.tenant, "mgr@example.test", "manager")
	f.seedTeam(t, f.tenant, a, "Team", staff)
	f.seedSupervisor(t, f.tenant, a, sup, f.admin)
	staffC, supC, mgrC := f.login(t, staff), f.login(t, sup), f.login(t, mgr)

	mine := createNumbered(t, h, staffC, `{"division_id":"`+divA.ID+`","assignee_ids":["`+staff.String()+`"],"title":"Mine"}`)
	inB := createNumbered(t, h, f.cookie, `{"division_id":"`+divB.ID+`","title":"In B"}`)
	if mine.Key != "KEU-1" || inB.Key != "OPE-1" {
		t.Fatalf("keys = %s, %s", mine.Key, inB.Key)
	}
	for _, key := range []string{"KEU-1", "keu-1", " Keu-1 "} {
		if got := decodeJSON[numberedTask](t, do(h, req(http.MethodGet, byKeyPath(divA.ID, key), staffC, "")), http.StatusOK); got.ID != mine.ID {
			t.Fatalf("by-key %q = %+v", key, got)
		}
	}
	for _, c := range []struct {
		cookie, division, key string
	}{
		{staffC, divA.ID, "KEU-2"},
		{staffC, divA.ID, "OPE-1"},
		{f.cookie, divA.ID, "OPE-1"},
		{f.cookie, divB.ID, "KEU-1"},
		{staffC, divB.ID, "OPE-1"},
	} {
		problemOf(t, do(h, req(http.MethodGet, byKeyPath(c.division, c.key), c.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
	}
	for _, bad := range []string{"KEU", "KEU-0", "KEU-01", "-1", "KEU_1", "TOOLONGPREFIX-1", "KEU-12345678901234567"} {
		problemOf(t, do(h, req(http.MethodGet, byKeyPath(divA.ID, bad), staffC, "")), http.StatusBadRequest, httpx.CodeInvalidParameter)
	}
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/tasks/by-key?division_id="+divA.ID, staffC, "")), http.StatusBadRequest, httpx.CodeInvalidParameter)

	other := f.db.SeedTenant(t, "Other")
	otherC := f.loginIn(t, other, f.addUser(t, other, "admin@other.test", "admin"))
	otherDiv := f.seedDivision(t, other, "Keuangan")
	problemOf(t, do(h, req(http.MethodGet, byKeyPath(divA.ID, "KEU-1"), otherC, "")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, req(http.MethodGet, byKeyPath(otherDiv.String(), "KEU-1"), f.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, withIfMatch(http.MethodPatch, "/api/v1/divisions/"+divA.ID, otherC, `{"task_prefix":"FIN"}`, "1")), http.StatusNotFound, httpx.CodeNotFound)

	f.addMember(t, f.tenant, b, staff, "staff")
	hidden := createNumbered(t, h, f.cookie, `{"division_id":"`+divB.ID+`","title":"Hidden"}`)
	f.exec(t, f.tenant, `DELETE FROM division_members WHERE division_id = $1 AND user_id = $2`, b, staff)
	problemOf(t, do(h, req(http.MethodGet, byKeyPath(divB.ID, hidden.Key), staffC, "")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, withIfMatch(http.MethodPatch, "/api/v1/divisions/"+divB.ID, supC, `{"task_prefix":"FIN"}`, strconv.Itoa(int(divB.Version)))),
		http.StatusNotFound, httpx.CodeNotFound)

	for _, c := range []string{supC, mgrC, staffC} {
		problemOf(t, do(h, withIfMatch(http.MethodPatch, "/api/v1/divisions/"+divA.ID, c, `{"task_prefix":"FIN"}`, strconv.Itoa(int(divA.Version)))),
			http.StatusForbidden, httpx.CodeForbidden)
	}
	if d := decodeJSON[prefixedDivision](t, do(h, req(http.MethodGet, "/api/v1/divisions/"+divA.ID, supC, "")), http.StatusOK); d.Permissions.CanChangeTaskPrefix {
		t.Fatal("supervisor sees can_change_task_prefix")
	}
	for _, bad := range []string{"fin", "", "FIN-1", "ABCDEFGHIJK", "FİN"} {
		fieldCode(t, do(h, withIfMatch(http.MethodPatch, "/api/v1/divisions/"+divA.ID, f.cookie, `{"task_prefix":"`+bad+`"}`, strconv.Itoa(int(divA.Version)))),
			"task_prefix", "invalid_format")
	}
	problemOf(t, do(h, withIfMatch(http.MethodPatch, "/api/v1/divisions/"+divA.ID, f.cookie, `{"task_prefix":"OPE"}`, strconv.Itoa(int(divA.Version)))),
		http.StatusConflict, "task_prefix_taken")

	changed := decodeJSON[prefixedDivision](t, do(h, withIfMatch(http.MethodPatch, "/api/v1/divisions/"+divA.ID, f.cookie, `{"task_prefix":"FIN"}`,
		strconv.Itoa(int(divA.Version)))), http.StatusOK)
	if changed.TaskPrefix != "FIN" {
		t.Fatalf("prefix = %q", changed.TaskPrefix)
	}
	if got := decodeJSON[numberedTask](t, do(h, req(http.MethodGet, "/api/v1/tasks/"+mine.ID, staffC, "")), http.StatusOK); got.Key != "FIN-1" || got.Number != 1 {
		t.Fatalf("task after prefix change = %+v", got)
	}
	decodeJSON[numberedTask](t, do(h, req(http.MethodGet, byKeyPath(divA.ID, "fin-1"), staffC, "")), http.StatusOK)
	problemOf(t, do(h, req(http.MethodGet, byKeyPath(divA.ID, "KEU-1"), staffC, "")), http.StatusNotFound, httpx.CodeNotFound)
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'division.update' AND entity_id = $1
		AND before->>'task_prefix' = 'KEU' AND after->>'task_prefix' = 'FIN' AND request_id IS NOT NULL`, a); n != 1 {
		t.Fatalf("division.update prefix audit = %d", n)
	}
	f.exec(t, f.tenant, `UPDATE divisions SET archived_at = now() WHERE id = $1`, b)
	problemOf(t, do(h, withIfMatch(http.MethodPatch, "/api/v1/divisions/"+divB.ID, f.cookie, `{"task_prefix":"OPS"}`, strconv.Itoa(int(divB.Version)))),
		http.StatusConflict, "division_archived")
}

func TestTaskListQueryMatchesKey(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	divA := createDivisionAPI(t, h, f.cookie, "Keuangan")
	divB := createDivisionAPI(t, h, f.cookie, "Operasi")
	one := createNumbered(t, h, f.cookie, `{"division_id":"`+divA.ID+`","title":"Budget"}`)
	createNumbered(t, h, f.cookie, `{"division_id":"`+divA.ID+`","title":"Report"}`)
	titled := createNumbered(t, h, f.cookie, `{"division_id":"`+divA.ID+`","title":"Note OPE-1"}`)
	createNumbered(t, h, f.cookie, `{"division_id":"`+divB.ID+`","title":"Elsewhere"}`)
	list := func(q string) []string {
		return listIDsOrdered(t, h, f.cookie, "division_id="+divA.ID+"&q="+url.QueryEscape(q))
	}
	for _, q := range []string{"KEU-1", "keu-1", "  KEU-1 "} {
		if got := list(q); !slices.Equal(got, []string{one.ID}) {
			t.Fatalf("q=%q = %v", q, got)
		}
	}
	if got := list("KEU-99"); len(got) != 0 {
		t.Fatalf("q=KEU-99 = %v", got)
	}
	if got := list("OPE-1"); !slices.Equal(got, []string{titled.ID}) {
		t.Fatalf("foreign prefix should search titles: %v", got)
	}
	if got := listIDsOrdered(t, h, f.cookie, "division_id="+divA.ID+"&q=KEU-1&status=todo&open=true"); !slices.Equal(got, []string{one.ID}) {
		t.Fatalf("key with filters = %v", got)
	}
	for _, sort := range []string{"board", "title", "newest", "due"} {
		if got := listIDsOrdered(t, h, f.cookie, "division_id="+divA.ID+"&q=KEU-1&sort="+sort); !slices.Equal(got, []string{one.ID}) {
			t.Fatalf("sort=%s key search = %v", sort, got)
		}
	}
}
