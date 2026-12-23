package server_test

import (
	"context"
	"net/http"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/riverqueue/river"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/collab"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
	"github.com/palemo/palemo/v2/api/internal/tasks"
)

type seriesBody struct {
	ID                 string  `json:"id"`
	Version            int     `json:"version"`
	LatestTaskID       *string `json:"latest_task_id"`
	NextOccurrenceDate *string `json:"next_occurrence_date"`
	EndReason          *string `json:"end_reason"`
	EndedAt            *string `json:"ended_at"`
	CanManage          bool    `json:"can_manage"`
	Weekdays           []int   `json:"weekdays"`
	Assignees          []struct {
		ID string `json:"id"`
	} `json:"assignees"`
}

type seriesList struct {
	Items []seriesBody `json:"items"`
}

type recurringFixture struct {
	*fixture
	h     http.Handler
	div   uuid.UUID
	staff uuid.UUID
}

func newRecurringFixture(t *testing.T) recurringFixture {
	t.Helper()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "Ops")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	f.seedTeam(t, f.tenant, div, "Team", staff)
	return recurringFixture{fixture: f, h: h, div: div, staff: staff}
}

func jakartaToday() time.Time {
	loc, _ := time.LoadLocation("Asia/Jakarta")
	return tasks.LocalDate(time.Now(), loc)
}

func (r recurringFixture) createSeries(t *testing.T, cookie, key, body string, want int) seriesBody {
	t.Helper()
	rq := req(http.MethodPost, "/api/v1/recurring-series", cookie, body)
	rq.Header.Set("Idempotency-Key", key)
	return decodeJSON[seriesBody](t, do(r.h, rq), want)
}

func (r recurringFixture) dailyBody(start time.Time, extra string) string {
	return `{"division_id":"` + r.div.String() + `","title":"Daily report","frequency":"daily","start_date":"` +
		start.Format(time.DateOnly) + `","assignee_ids":["` + r.staff.String() + `"]` + extra + `}`
}

func (r recurringFixture) occurrences(t *testing.T, series string) int {
	t.Helper()
	return r.countRows(t, r.tenant, `SELECT count(*) FROM tasks WHERE recurring_series_id = $1`, uuid.MustParse(series))
}

func (r recurringFixture) tick(t *testing.T, now time.Time) []river.JobArgs {
	t.Helper()
	var got []river.JobArgs
	collect := func(_ pgx.Tx, args []river.JobArgs) error {
		got = append(got, args...)
		return nil
	}
	if err := tasks.TickTenant(context.Background(), r.db.App, r.tenant, now, collect); err != nil {
		t.Fatal(err)
	}
	var divisions []uuid.UUID
	for _, a := range got {
		if d, ok := a.(tasks.RecurringTickArgs); ok {
			if d.TenantID != r.tenant {
				t.Fatalf("tenant tick enqueued %+v", d)
			}
			divisions = append(divisions, d.DivisionID)
		}
	}
	for _, d := range divisions {
		if err := tasks.TickDivision(context.Background(), r.db.App, r.tenant, d, now, collect); err != nil {
			t.Fatal(err)
		}
	}
	return got
}

func occurrenceArgsOf(args []river.JobArgs) []tasks.OccurrenceArgs {
	var out []tasks.OccurrenceArgs
	for _, a := range args {
		if o, ok := a.(tasks.OccurrenceArgs); ok {
			out = append(out, o)
		}
	}
	return out
}

func noonIn(t *testing.T, d time.Time, zone string) time.Time {
	t.Helper()
	loc, err := time.LoadLocation(zone)
	if err != nil {
		t.Fatal(err)
	}
	return time.Date(d.Year(), d.Month(), d.Day(), 12, 0, 0, 0, loc)
}

func TestRecurringSeriesCreateIsIdempotentAndCreatesTodaysTask(t *testing.T) {
	t.Parallel()
	r := newRecurringFixture(t)
	body := r.dailyBody(jakartaToday(), "")
	first := r.createSeries(t, r.cookie, "series-key-0001", body, http.StatusCreated)
	second := r.createSeries(t, r.cookie, "series-key-0001", body, http.StatusCreated)
	if first.ID != second.ID || first.LatestTaskID == nil {
		t.Fatalf("first = %+v, second = %+v", first, second)
	}
	if n := r.countRows(t, r.tenant, `SELECT count(*) FROM recurring_series`); n != 1 {
		t.Fatalf("series rows = %d", n)
	}
	if n := r.occurrences(t, first.ID); n != 1 {
		t.Fatalf("occurrences = %d", n)
	}
	task := decodeJSON[struct {
		Status     string `json:"status"`
		DueDate    string `json:"due_date"`
		Recurrence *struct {
			SeriesID string `json:"series_id"`
			Active   bool   `json:"active"`
		} `json:"recurrence"`
	}](t, do(r.h, req(http.MethodGet, "/api/v1/tasks/"+*first.LatestTaskID, r.login(t, r.staff), "")), http.StatusOK)
	if task.Recurrence == nil || task.Recurrence.SeriesID != first.ID || !task.Recurrence.Active || task.Status != "todo" ||
		task.DueDate != jakartaToday().Format(time.DateOnly) {
		t.Fatalf("task = %+v", task)
	}
	if n := r.countRows(t, r.tenant, `SELECT count(*) FROM audit_events WHERE action = 'recurring_series.create'`); n != 1 {
		t.Fatalf("audit rows = %d", n)
	}
	rq := req(http.MethodPost, "/api/v1/recurring-series", r.cookie, r.dailyBody(jakartaToday(), `,"due_offset_days":2`))
	rq.Header.Set("Idempotency-Key", "series-key-0001")
	problemOf(t, do(r.h, rq), http.StatusUnprocessableEntity, "idempotency_key_reused")
}

func TestRecurringOccurrenceJobTwiceCreatesOneTask(t *testing.T) {
	t.Parallel()
	r := newRecurringFixture(t)
	tomorrow := jakartaToday().AddDate(0, 0, 1)
	s := r.createSeries(t, r.cookie, "series-key-0002", r.dailyBody(tomorrow, `,"due_offset_days":1`), http.StatusCreated)
	if s.LatestTaskID != nil || s.NextOccurrenceDate == nil || *s.NextOccurrenceDate != tomorrow.Format(time.DateOnly) {
		t.Fatalf("series = %+v", s)
	}
	now := noonIn(t, tomorrow, "Asia/Jakarta")
	occ := occurrenceArgsOf(r.tick(t, now))
	if len(occ) != 1 || occ[0].Date != tomorrow.Format(time.DateOnly) || occ[0].SeriesID.String() != s.ID {
		t.Fatalf("tick = %+v", occ)
	}
	created, err := tasks.RunOccurrence(context.Background(), r.db.App, occ[0], now)
	if err != nil || !created {
		t.Fatalf("first run = %v %v", created, err)
	}
	created, err = tasks.RunOccurrence(context.Background(), r.db.App, occ[0], now)
	if err != nil || created {
		t.Fatalf("second run = %v %v", created, err)
	}
	if n := r.occurrences(t, s.ID); n != 1 {
		t.Fatalf("occurrences = %d", n)
	}
	if again := occurrenceArgsOf(r.tick(t, now.Add(time.Hour))); len(again) != 0 {
		t.Fatalf("tick after restart = %+v", again)
	}
	if n := r.countRows(t, r.tenant, `SELECT count(*) FROM tasks WHERE recurring_series_id = $1 AND due_date = $2
		AND assignee_id = $3 AND created_by = $4`, uuid.MustParse(s.ID), tomorrow.AddDate(0, 0, 1), r.staff, r.admin); n != 1 {
		t.Fatal("occurrence task fields differ from the series")
	}
	if n := r.countRows(t, r.tenant, `SELECT count(*) FROM audit_events WHERE action = 'task.create' AND actor_type = 'system'`); n != 1 {
		t.Fatalf("system audit rows = %d", n)
	}
}

func TestRecurringSeriesStopsWhenProjectClosed(t *testing.T) {
	t.Parallel()
	r := newRecurringFixture(t)
	prj := r.seedProject(t, r.tenant, r.div, r.admin, "Launch")
	tomorrow := jakartaToday().AddDate(0, 0, 1)
	s := r.createSeries(t, r.cookie, "series-key-0003", r.dailyBody(tomorrow, `,"project_id":"`+prj.String()+`"`), http.StatusCreated)
	now := noonIn(t, tomorrow, "Asia/Jakarta")
	occ := occurrenceArgsOf(r.tick(t, now))
	r.exec(t, r.tenant, `UPDATE projects SET status = 'cancelled' WHERE id = $1`, prj)
	if created, err := tasks.RunOccurrence(context.Background(), r.db.App, occ[0], now); err != nil || created {
		t.Fatalf("run on cancelled project = %v %v", created, err)
	}
	got := decodeJSON[seriesBody](t, do(r.h, req(http.MethodGet, "/api/v1/recurring-series/"+s.ID, r.cookie, "")), http.StatusOK)
	if got.EndReason == nil || *got.EndReason != "project_closed" || got.NextOccurrenceDate != nil {
		t.Fatalf("series = %+v", got)
	}
	if n := r.occurrences(t, s.ID); n != 0 {
		t.Fatalf("occurrences = %d", n)
	}
	list := decodeJSON[seriesList](t, do(r.h, req(http.MethodGet, "/api/v1/recurring-series?division_id="+r.div.String(), r.cookie, "")), http.StatusOK)
	if len(list.Items) != 0 {
		t.Fatalf("active list = %+v", list.Items)
	}
	rq := req(http.MethodPost, "/api/v1/recurring-series", r.cookie, r.dailyBody(tomorrow, `,"project_id":"`+prj.String()+`"`))
	rq.Header.Set("Idempotency-Key", "series-key-0004")
	problemOf(t, do(r.h, rq), http.StatusConflict, tasks.CodeProjectClosed)

	other := r.seedProject(t, r.tenant, r.div, r.admin, "Other")
	s2 := r.createSeries(t, r.cookie, "series-key-0005", r.dailyBody(tomorrow, `,"project_id":"`+other.String()+`"`), http.StatusCreated)
	r.exec(t, r.tenant, `UPDATE projects SET status = 'completed', completed_at = now() WHERE id = $1`, other)
	if occ := occurrenceArgsOf(r.tick(t, now)); len(occ) != 0 {
		t.Fatalf("tick created work for a completed project: %+v", occ)
	}
	got = decodeJSON[seriesBody](t, do(r.h, req(http.MethodGet, "/api/v1/recurring-series/"+s2.ID, r.cookie, "")), http.StatusOK)
	if got.EndReason == nil || *got.EndReason != "project_closed" {
		t.Fatalf("series after tick = %+v", got)
	}
}

func TestRecurringSeriesCrossTenantIs404(t *testing.T) {
	t.Parallel()
	r := newRecurringFixture(t)
	s := r.createSeries(t, r.cookie, "series-key-0006", r.dailyBody(jakartaToday().AddDate(0, 0, 1), ""), http.StatusCreated)
	other := r.db.SeedTenant(t, "Other")
	otherAdmin := r.addUser(t, other, "admin@other.test", "admin")
	cookie := r.loginIn(t, other, otherAdmin)
	path := "/api/v1/recurring-series/" + s.ID
	problemOf(t, do(r.h, req(http.MethodGet, path, cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(r.h, withIfMatch(http.MethodPatch, path, cookie, `{"title":"X"}`, "1")), http.StatusNotFound, httpx.CodeNotFound)
	end := req(http.MethodPost, path+"/end", cookie, "")
	end.Header.Set("Idempotency-Key", "series-end-0006")
	problemOf(t, do(r.h, end), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(r.h, req(http.MethodGet, "/api/v1/recurring-series?division_id="+r.div.String(), cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
	if created, err := tasks.RunOccurrence(context.Background(), r.db.App,
		tasks.OccurrenceArgs{TenantID: other, DivisionID: r.div, SeriesID: uuid.MustParse(s.ID), Date: jakartaToday().AddDate(0, 0, 1).Format(time.DateOnly)},
		noonIn(t, jakartaToday().AddDate(0, 0, 1), "Asia/Jakarta")); err != nil || created {
		t.Fatalf("job with another tenant = %v %v", created, err)
	}
}

func TestRecurringSeriesManageRulesAndValidation(t *testing.T) {
	t.Parallel()
	r := newRecurringFixture(t)
	tomorrow := jakartaToday().AddDate(0, 0, 1)
	staffCookie := r.login(t, r.staff)
	s := r.createSeries(t, staffCookie, "series-key-0007", `{"division_id":"`+r.div.String()+`","title":"Weekly","frequency":"weekly","weekdays":[5,1,1],"start_date":"`+tomorrow.Format(time.DateOnly)+`"}`, http.StatusCreated)
	if len(s.Weekdays) != 2 || s.Weekdays[0] != 1 || s.Weekdays[1] != 5 || !s.CanManage {
		t.Fatalf("series = %+v", s)
	}
	path := "/api/v1/recurring-series/" + s.ID
	problemOf(t, do(r.h, withIfMatch(http.MethodPatch, path, staffCookie, `{"title":"New"}`, "9")), http.StatusPreconditionFailed, httpx.CodeVersionMismatch)
	other := r.addUser(t, r.tenant, "other@example.test", "staff")
	r.seedTeam(t, r.tenant, r.div, "Team 2", other)
	problemOf(t, do(r.h, withIfMatch(http.MethodPatch, path, r.login(t, other), `{"title":"New"}`, "1")), http.StatusForbidden, "forbidden")
	w := do(r.h, withIfMatch(http.MethodPatch, path, staffCookie, `{"frequency":"monthly","month_day":31}`, "1"))
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), `"weekdays":[]`) {
		t.Fatalf("patch = %d %s", w.Code, w.Body)
	}
	end := req(http.MethodPost, path+"/end", staffCookie, "")
	end.Header.Set("Idempotency-Key", "series-end-0007")
	ended := decodeJSON[seriesBody](t, do(r.h, end), http.StatusOK)
	if ended.EndReason == nil || *ended.EndReason != "stopped" || ended.EndedAt == nil {
		t.Fatalf("ended = %+v", ended)
	}
	problemOf(t, do(r.h, withIfMatch(http.MethodPatch, path, staffCookie, `{"title":"New"}`, "3")), http.StatusConflict, tasks.CodeRecurringSeriesEnded)

	bad := []struct{ body, field string }{
		{`{"division_id":"` + r.div.String() + `","title":"W","frequency":"weekly","start_date":"` + tomorrow.Format(time.DateOnly) + `"}`, "weekdays"},
		{`{"division_id":"` + r.div.String() + `","title":"M","frequency":"monthly","start_date":"` + tomorrow.Format(time.DateOnly) + `"}`, "month_day"},
		{`{"division_id":"` + r.div.String() + `","title":"P","frequency":"daily","start_date":"2020-01-01"}`, "start_date"},
		{`{"division_id":"` + r.div.String() + `","title":"E","frequency":"daily","start_date":"` + tomorrow.Format(time.DateOnly) + `","end_date":"2020-01-01"}`, "end_date"},
	}
	for i, b := range bad {
		rq := req(http.MethodPost, "/api/v1/recurring-series", staffCookie, b.body)
		rq.Header.Set("Idempotency-Key", "series-bad-000"+string(rune('0'+i)))
		w := do(r.h, rq)
		if w.Code != http.StatusUnprocessableEntity || !strings.Contains(w.Body.String(), `"`+b.field+`"`) {
			t.Errorf("%s: %d %s", b.field, w.Code, w.Body)
		}
	}
	outsider := r.addUser(t, r.tenant, "outsider@example.test", "staff")
	rq := req(http.MethodPost, "/api/v1/recurring-series", r.login(t, outsider), r.dailyBody(tomorrow, ""))
	rq.Header.Set("Idempotency-Key", "series-key-0008")
	problemOf(t, do(r.h, rq), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(r.h, req(http.MethodGet, "/api/v1/recurring-series?division_id="+r.div.String(), r.login(t, outsider), "")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(r.h, req(http.MethodGet, "/api/v1/recurring-series", staffCookie, "")), http.StatusBadRequest, httpx.CodeInvalidParameter)
}

func TestRecurringTickUsesTenantTimeZone(t *testing.T) {
	t.Parallel()
	r := newRecurringFixture(t)
	start := jakartaToday().AddDate(0, 0, 1)
	r.createSeries(t, r.cookie, "series-key-0009", r.dailyBody(start, ""), http.StatusCreated)
	instant := time.Date(start.Year(), start.Month(), start.Day(), 15, 30, 0, 0, time.UTC)
	occ := occurrenceArgsOf(r.tick(t, instant))
	if len(occ) != 1 || occ[0].Date != start.Format(time.DateOnly) {
		t.Fatalf("Jakarta tick = %+v", occ)
	}
	r.exec(t, r.tenant, `UPDATE tenants SET timezone = 'Asia/Jayapura' WHERE id = $1`, r.tenant)
	occ = occurrenceArgsOf(r.tick(t, instant))
	if len(occ) != 1 || occ[0].Date != start.AddDate(0, 0, 1).Format(time.DateOnly) {
		t.Fatalf("Jayapura tick = %+v", occ)
	}
	var due []collab.DueSoonArgs
	for _, a := range r.tick(t, instant) {
		if d, ok := a.(collab.DueSoonArgs); ok {
			due = append(due, d)
		}
	}
	if len(due) != 0 {
		t.Fatalf("due-soon before 06:00 local = %+v", due)
	}
}

func TestDueSoonNotificationsOncePerTaskAndDay(t *testing.T) {
	t.Parallel()
	r := newRecurringFixture(t)
	today := jakartaToday()
	mk := func(title string, due time.Time, key string) string {
		rq := req(http.MethodPost, "/api/v1/tasks", r.cookie, `{"division_id":"`+r.div.String()+`","title":"`+title+
			`","assignee_ids":["`+r.staff.String()+`"],"due_date":"`+due.Format(time.DateOnly)+`"}`)
		rq.Header.Set("Idempotency-Key", key)
		return decodeTask(t, do(r.h, rq), http.StatusCreated).ID
	}
	dueToday := mk("Today", today, "due-key-0001")
	mk("Tomorrow", today.AddDate(0, 0, 1), "due-key-0002")
	mk("Later", today.AddDate(0, 0, 3), "due-key-0003")
	done := mk("Done", today, "due-key-0004")
	r.exec(t, r.tenant, `UPDATE tasks SET status = 'done', completed_at = now() WHERE id = $1`, uuid.MustParse(done))
	args := collab.DueSoonArgs{TenantID: r.tenant, DivisionID: r.div, Date: today.Format(time.DateOnly)}
	for i, want := range []int64{2, 0} {
		n, err := collab.NotifyDueSoon(context.Background(), r.db.App, args)
		if err != nil || n != want {
			t.Fatalf("run %d inserted %d (%v), want %d", i, n, err, want)
		}
	}
	if n := r.countRows(t, r.tenant, `SELECT count(*) FROM notifications WHERE recipient_id = $1 AND kind = 'due_today' AND task_id = $2`,
		r.staff, uuid.MustParse(dueToday)); n != 1 {
		t.Fatalf("due_today rows = %d", n)
	}
	if n := r.countRows(t, r.tenant, `SELECT count(*) FROM notifications WHERE kind = 'due_tomorrow'`); n != 1 {
		t.Fatalf("due_tomorrow rows = %d", n)
	}
	inbox := do(r.h, req(http.MethodGet, inboxPath("/api/v1/me/notifications", r.div, ""), r.login(t, r.staff), ""))
	if inbox.Code != http.StatusOK || !strings.Contains(inbox.Body.String(), `"due_today"`) || !strings.Contains(inbox.Body.String(), `"actor":null`) {
		t.Fatalf("inbox = %d %s", inbox.Code, inbox.Body)
	}
	other := r.db.SeedTenant(t, "Other")
	if n, err := collab.NotifyDueSoon(context.Background(), r.db.App, collab.DueSoonArgs{TenantID: other, DivisionID: r.div, Date: args.Date}); err != nil || n != 0 {
		t.Fatalf("other tenant run = %d %v", n, err)
	}
}
