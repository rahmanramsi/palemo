package server_test

import (
	"context"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/riverqueue/river"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/collab"
	"github.com/palemo/palemo/v2/api/internal/files"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
)

type feedbackListJSON struct {
	Items []struct {
		ID        string  `json:"id"`
		CheckinID string  `json:"checkin_id"`
		Kind      string  `json:"kind"`
		Note      *string `json:"note"`
		CreatedBy struct {
			ID string `json:"id"`
		} `json:"created_by"`
	} `json:"items"`
}

type followerListJSON struct {
	Items []struct {
		User struct {
			ID string `json:"id"`
		} `json:"user"`
		Reason string `json:"reason"`
	} `json:"items"`
	CanManage bool `json:"can_manage"`
}

func (l followerListJSON) reasonOf(id uuid.UUID) string {
	for _, it := range l.Items {
		if it.User.ID == id.String() {
			return it.Reason
		}
	}
	return ""
}

type kpiVersionJSON struct {
	Version          int  `json:"version"`
	EvidenceRequired bool `json:"evidence_required"`
}

func TestKpiFeedbackRightsAndNotification(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	deps := f.deps()
	deps.Now = func() time.Time { return checkinClock }
	h := f.handler(t, handlers.New(deps), server.Options{})

	div := f.seedDivision(t, f.tenant, "Sales")
	divB := f.seedDivision(t, f.tenant, "Ops")
	pic := f.addUser(t, f.tenant, "pic@example.test", "staff")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	supB := f.addUser(t, f.tenant, "supb@example.test", "supervisor")
	mgr := f.addUser(t, f.tenant, "mgr@example.test", "manager")
	f.seedTeam(t, f.tenant, div, "Team", pic, staff)
	f.addMember(t, f.tenant, div, sup, "supervisor")
	f.addMember(t, f.tenant, divB, supB, "supervisor")
	picCookie, staffCookie, supCookie, supBCookie, mgrCookie := f.login(t, pic), f.login(t, staff), f.login(t, sup), f.login(t, supB), f.login(t, mgr)
	obj := f.seedObjective(t, f.tenant, div, f.admin, 2027, "Grow")
	kpi := f.seedCheckinKPI(t, f.tenant, div, obj, f.admin, &pic)
	checkin := uuid.NewV7()
	f.exec(t, f.tenant, `INSERT INTO kpi_checkins (id, tenant_id, kpi_id, period_start, value, created_by, updated_by)
		VALUES ($1, $2, $3, '2027-07-01', 5, $4, $4)`, checkin, f.tenant, kpi, pic)
	base := "/api/v1/kpis/" + kpi.String() + "/checkins/" + checkin.String() + "/feedback"

	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	oDiv := f.seedDivision(t, other, "Secret")
	oObj := f.seedObjective(t, other, oDiv, otherAdmin, 2027, "Secret")
	oKpi := f.seedCheckinKPI(t, other, oDiv, oObj, otherAdmin, nil)
	oCheckin := uuid.NewV7()
	f.exec(t, other, `INSERT INTO kpi_checkins (id, tenant_id, kpi_id, period_start, value, created_by, updated_by)
		VALUES ($1, $2, $3, '2027-07-01', 5, $4, $4)`, oCheckin, other, oKpi, otherAdmin)
	ob := "/api/v1/kpis/" + oKpi.String() + "/checkins/" + oCheckin.String() + "/feedback"
	for _, r := range []*http.Request{
		req(http.MethodGet, ob, f.cookie, ""),
		idemReq(http.MethodPost, ob, f.cookie, `{"kind":"evidence_missing"}`),
		req(http.MethodGet, "/api/v1/kpis/"+kpi.String()+"/checkins/"+oCheckin.String()+"/feedback", f.cookie, ""),
		idemReq(http.MethodPost, "/api/v1/kpis/"+kpi.String()+"/checkins/"+oCheckin.String()+"/feedback", f.cookie, `{"kind":"evidence_missing"}`),
	} {
		problemOf(t, do(h, r), http.StatusNotFound, httpx.CodeNotFound)
	}
	if n := f.countRows(t, other, `SELECT count(*) FROM kpi_checkin_feedback`); n != 0 {
		t.Fatalf("feedback stored in another tenant: %d", n)
	}

	for _, c := range []string{picCookie, staffCookie} {
		problemOf(t, do(h, idemReq(http.MethodPost, base, c, `{"kind":"note","note":"x"}`)), http.StatusForbidden, httpx.CodeForbidden)
	}
	problemOf(t, do(h, idemReq(http.MethodPost, base, supBCookie, `{"kind":"note","note":"x"}`)), http.StatusNotFound, httpx.CodeNotFound)
	if r := req(http.MethodPost, base, supCookie, `{"kind":"evidence_missing"}`); do(h, r).Code != http.StatusBadRequest {
		t.Fatal("feedback without Idempotency-Key accepted")
	}
	for _, body := range []string{`{"kind":"note"}`, `{"kind":"note","note":"   "}`, `{"kind":"praise","note":"x"}`,
		`{"kind":"note","note":"` + strings.Repeat("x", 1001) + `"}`} {
		problemOf(t, do(h, idemReq(http.MethodPost, base, supCookie, body)), http.StatusUnprocessableEntity, httpx.CodeValidation)
	}

	for _, c := range []struct {
		cookie, body string
	}{
		{supCookie, `{"kind":"evidence_missing"}`},
		{mgrCookie, `{"kind":"note","note":"  Tambahkan laporan  "}`},
		{f.cookie, `{"kind":"evidence_missing","note":"Lampiran kosong"}`},
	} {
		if w := do(h, idemReq(http.MethodPost, base, c.cookie, c.body)); w.Code != http.StatusCreated {
			t.Fatalf("feedback = %d %s", w.Code, w.Body)
		}
	}
	l := jsonOf[feedbackListJSON](t, do(h, req(http.MethodGet, base, staffCookie, "")).Body.Bytes())
	if len(l.Items) != 3 || l.Items[1].Note == nil || *l.Items[1].Note != "Tambahkan laporan" || l.Items[2].CreatedBy.ID != sup.String() {
		t.Fatalf("feedback list = %+v", l)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM kpi_checkins WHERE id = $1 AND value = 5 AND version = 1`, checkin); n != 1 {
		t.Fatal("feedback changed the check-in")
	}
	checkins := do(h, req(http.MethodGet, "/api/v1/kpis/"+kpi.String()+"/checkins", picCookie, ""))
	if !strings.Contains(checkins.Body.String(), `"feedback_count":3`) {
		t.Fatalf("check-in list = %s", checkins.Body)
	}
	kd := do(h, req(http.MethodGet, "/api/v1/kpis/"+kpi.String(), supCookie, ""))
	if !strings.Contains(kd.Body.String(), `"can_give_feedback":true`) {
		t.Fatalf("supervisor KPI permissions = %s", kd.Body)
	}
	if pd := do(h, req(http.MethodGet, "/api/v1/kpis/"+kpi.String(), picCookie, "")); !strings.Contains(pd.Body.String(), `"can_give_feedback":false`) {
		t.Fatalf("PIC KPI permissions = %s", pd.Body)
	}

	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE recipient_id = $1 AND kind = 'kpi_feedback' AND kpi_id = $2`, pic, kpi); n != 3 {
		t.Fatalf("PIC kpi_feedback notifications = %d", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE recipient_id <> $1`, pic); n != 0 {
		t.Fatalf("notifications to others = %d", n)
	}
	box := do(h, req(http.MethodGet, inboxPath("/api/v1/me/notifications", div, ""), picCookie, ""))
	if !strings.Contains(box.Body.String(), `"subject_type":"kpi"`) || !strings.Contains(box.Body.String(), `"subject_id":"`+kpi.String()+`"`) {
		t.Fatalf("PIC inbox = %s", box.Body)
	}
	if w := do(h, req(http.MethodPost, "/api/v1/me/notifications/read", picCookie, `{"subject_ids":["`+kpi.String()+`"]}`)); w.Code != http.StatusNoContent {
		t.Fatalf("mark read = %d %s", w.Code, w.Body)
	}
	if n, _ := unreadCount(t, h, picCookie, div); n != 0 {
		t.Fatalf("unread after mark read = %d", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'kpi.checkin_feedback_add' AND entity_id = $1`, kpi); n != 3 {
		t.Fatalf("feedback audits = %d", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'kpi.checkin_feedback_add' AND after::text LIKE '%Tambahkan%'`); n != 0 {
		t.Fatal("audit stores the feedback note")
	}
}

func TestKpiEvidenceRequiredRejectsActualWithoutEvidence(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	deps := f.deps()
	deps.Now = func() time.Time { return checkinClock }
	deps.Files = &files.Service{Store: f.store}
	h := f.handler(t, handlers.New(deps), server.Options{})

	div := f.seedDivision(t, f.tenant, "Sales")
	pic := f.addUser(t, f.tenant, "pic@example.test", "staff")
	co := f.addUser(t, f.tenant, "co@example.test", "staff")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	f.seedTeam(t, f.tenant, div, "Team", pic, co)
	f.addMember(t, f.tenant, div, sup, "supervisor")
	picCookie, supCookie := f.login(t, pic), f.login(t, sup)
	obj := f.seedObjective(t, f.tenant, div, f.admin, 2027, "Grow")
	kpi := f.seedCheckinKPI(t, f.tenant, div, obj, f.admin, &pic)
	kp := "/api/v1/kpis/" + kpi.String()
	old := uuid.NewV7()
	f.exec(t, f.tenant, `INSERT INTO kpi_checkins (id, tenant_id, kpi_id, period_start, value, created_by, updated_by)
		VALUES ($1, $2, $3, '2027-03-01', 5, $4, $4)`, old, f.tenant, kpi, pic)

	problemOf(t, do(h, withIfMatch(http.MethodPatch, kp, picCookie, `{"evidence_required":true}`, "1")), http.StatusForbidden, httpx.CodeForbidden)
	k := decodeJSON[kpiVersionJSON](t, do(h, withIfMatch(http.MethodPatch, kp, supCookie, `{"evidence_required":true}`, "1")), http.StatusOK)
	if !k.EvidenceRequired {
		t.Fatal("evidence_required not set")
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'kpi.update' AND entity_id = $1 AND after::text LIKE '%evidence_required%'`, kpi); n != 1 {
		t.Fatalf("evidence_required audits = %d", n)
	}

	problemOf(t, do(h, idemReq(http.MethodPost, kp+"/checkins", picCookie, `{"period_start":"2027-07-01","value":3}`)),
		http.StatusUnprocessableEntity, "evidence_required")
	problemOf(t, do(h, idemReq(http.MethodPost, kp+"/checkins", picCookie, `{"period_start":"2027-07-01","value":3,"evidence":[]}`)),
		http.StatusUnprocessableEntity, "evidence_required")
	problemOf(t, do(h, idemReq(http.MethodPost, kp+"/checkins", picCookie, `{"period_start":"2027-07-01","value":3,"evidence":[{"kind":"url","url":"javascript:alert(1)"}]}`)),
		http.StatusUnprocessableEntity, httpx.CodeValidation)
	problemOf(t, do(h, withIfMatch(http.MethodPatch, kp+"/checkins/"+old.String(), picCookie, `{"value":9}`, "1")),
		http.StatusUnprocessableEntity, "evidence_required")
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM kpi_checkins WHERE kpi_id = $1`, kpi); n != 1 {
		t.Fatalf("rejected actuals stored: %d check-ins", n)
	}

	created := do(h, idemReq(http.MethodPost, kp+"/checkins", picCookie, `{"period_start":"2027-07-01","value":3,"evidence":[{"kind":"url","url":"https://example.test/r","title":"Laporan"}]}`))
	if created.Code != http.StatusCreated {
		t.Fatalf("actual with url evidence = %d %s", created.Code, created.Body)
	}
	c := jsonOf[kpiCheckinJSON](t, created.Body.Bytes())
	ev := jsonOf[evidenceListJSON](t, do(h, req(http.MethodGet, kp+"/checkins/"+c.ID+"/evidence", picCookie, "")).Body.Bytes())
	if len(ev.Items) != 1 {
		t.Fatalf("evidence after upsert = %+v", ev)
	}
	problemOf(t, do(h, req(http.MethodDelete, kp+"/checkins/"+c.ID+"/evidence/"+ev.Items[0].ID, picCookie, "")),
		http.StatusConflict, "evidence_required")
	if w := do(h, withIfMatch(http.MethodPatch, kp+"/checkins/"+c.ID, picCookie, `{"value":4}`, strconv.Itoa(c.Version))); w.Code != http.StatusOK {
		t.Fatalf("patch with evidence = %d %s", w.Code, w.Body)
	}

	coUpload := jsonOf[struct {
		FileID string `json:"file_id"`
	}](t, do(h, rawUpload(kp+"/evidence-uploads", f.login(t, co), "x.pdf", pdfBytes)).Body.Bytes())
	if coUpload.FileID != "" {
		t.Fatal("non-PIC staff staged an evidence upload")
	}
	adminUp := do(h, rawUpload(kp+"/evidence-uploads", f.cookie, "admin.pdf", pdfBytes))
	if adminUp.Code != http.StatusCreated {
		t.Fatalf("admin upload = %d %s", adminUp.Code, adminUp.Body)
	}
	adminFile := jsonOf[struct {
		FileID string `json:"file_id"`
	}](t, adminUp.Body.Bytes()).FileID
	problemOf(t, do(h, idemReq(http.MethodPost, kp+"/checkins", picCookie, `{"period_start":"2027-06-01","value":2,"evidence":[{"kind":"file","file_id":"`+adminFile+`"}]}`)),
		http.StatusUnprocessableEntity, httpx.CodeValidation)

	up := do(h, rawUpload(kp+"/evidence-uploads", picCookie, "bukti.pdf", pdfBytes))
	if up.Code != http.StatusCreated {
		t.Fatalf("staged upload = %d %s", up.Code, up.Body)
	}
	fileID := jsonOf[struct {
		FileID string `json:"file_id"`
	}](t, up.Body.Bytes()).FileID
	june := do(h, idemReq(http.MethodPost, kp+"/checkins", picCookie, `{"period_start":"2027-06-01","value":2,"evidence":[{"kind":"file","file_id":"`+fileID+`"}]}`))
	if june.Code != http.StatusCreated {
		t.Fatalf("actual with staged file = %d %s", june.Code, june.Body)
	}
	problemOf(t, do(h, idemReq(http.MethodPost, kp+"/checkins", picCookie, `{"period_start":"2027-05-01","value":2,"evidence":[{"kind":"file","file_id":"`+fileID+`"}]}`)),
		http.StatusUnprocessableEntity, httpx.CodeValidation)
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'kpi.checkin_evidence_add' AND entity_id = $1`, kpi); n != 2 {
		t.Fatalf("evidence audits = %d", n)
	}

	cur := jsonOf[kpiVersionJSON](t, do(h, req(http.MethodGet, kp, supCookie, "")).Body.Bytes())
	if w := do(h, withIfMatch(http.MethodPatch, kp, supCookie, `{"evidence_required":false}`, strconv.Itoa(cur.Version))); w.Code != http.StatusOK {
		t.Fatalf("turn off = %d %s", w.Code, w.Body)
	}
	if w := do(h, idemReq(http.MethodPost, kp+"/checkins", picCookie, `{"period_start":"2027-05-01","value":1}`)); w.Code != http.StatusCreated {
		t.Fatalf("actual after turning off = %d %s", w.Code, w.Body)
	}
}

func TestTaskFollowersManageAndStatusNotifications(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, h := e.f, e.h
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	f.addMember(t, f.tenant, e.divA, sup, "supervisor")
	supCookie := f.login(t, sup)
	fp := "/api/v1/tasks/" + e.task.String() + "/followers"
	put := func(cookie string, user uuid.UUID) *http.Request {
		return req(http.MethodPut, fp+"/"+user.String(), cookie, "")
	}

	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	foreign := f.seedTaskWork(t, other, f.seedDivision(t, other, "Secret"), otherAdmin, &otherAdmin)
	for _, r := range []*http.Request{
		req(http.MethodGet, "/api/v1/tasks/"+foreign.task.String()+"/followers", f.cookie, ""),
		req(http.MethodPut, "/api/v1/tasks/"+foreign.task.String()+"/followers/"+otherAdmin.String(), f.cookie, ""),
		req(http.MethodDelete, "/api/v1/tasks/"+foreign.task.String()+"/followers/"+otherAdmin.String(), f.cookie, ""),
		req(http.MethodGet, fp, e.bCookie, ""),
		put(e.bCookie, e.staffB),
	} {
		problemOf(t, do(h, r), http.StatusNotFound, httpx.CodeNotFound)
	}

	l := jsonOf[followerListJSON](t, do(h, req(http.MethodGet, fp, e.cCookie, "")).Body.Bytes())
	if l.CanManage {
		t.Fatal("non-PIC reader can manage followers")
	}
	if pl := jsonOf[followerListJSON](t, do(h, req(http.MethodGet, fp, e.aCookie, "")).Body.Bytes()); !pl.CanManage {
		t.Fatal("PIC cannot manage followers")
	}
	problemOf(t, do(h, put(e.cCookie, e.staffC)), http.StatusForbidden, httpx.CodeForbidden)
	problemOf(t, do(h, put(e.mgrCookie, e.staffC)), http.StatusForbidden, httpx.CodeForbidden)
	problemOf(t, do(h, put(e.aCookie, e.staffB)), http.StatusUnprocessableEntity, httpx.CodeValidation)
	problemOf(t, do(h, put(e.aCookie, uuid.NewV7())), http.StatusUnprocessableEntity, httpx.CodeValidation)

	for range 2 {
		l = decodeJSON[followerListJSON](t, do(h, put(e.aCookie, e.staffC)), http.StatusOK)
	}
	if l.reasonOf(e.staffC) != "added" {
		t.Fatalf("followers after add = %+v", l)
	}
	l = decodeJSON[followerListJSON](t, do(h, put(supCookie, sup)), http.StatusOK)
	if l.reasonOf(sup) != "added" {
		t.Fatalf("supervisor added = %+v", l)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'task.follower_add' AND entity_id = $1`, e.task); n != 2 {
		t.Fatalf("follower_add audits = %d (repeat must not audit)", n)
	}

	path := "/api/v1/tasks/" + e.task.String()
	tk := decodeTask(t, do(h, withIfMatch(http.MethodPatch, path, e.aCookie, `{"status":"in_progress"}`, "1")), http.StatusOK)
	for _, u := range []uuid.UUID{e.staffC, sup} {
		if got := e.kinds(t, u); !slices.Equal(got, []string{collab.KindTaskStatusChanged}) {
			t.Fatalf("added follower %s got %v", u, got)
		}
	}
	for _, u := range []uuid.UUID{e.staffA, f.admin, e.mgr, e.staffB} {
		if got := e.kinds(t, u); len(got) != 0 {
			t.Fatalf("%s got %v", u, got)
		}
	}
	box := do(h, req(http.MethodGet, inboxPath("/api/v1/me/notifications", e.divA, ""), e.cCookie, ""))
	if !strings.Contains(box.Body.String(), `"task_status":"in_progress"`) || !strings.Contains(box.Body.String(), `"subject_type":"task"`) {
		t.Fatalf("follower inbox = %s", box.Body)
	}

	if w := do(h, req(http.MethodDelete, fp+"/"+e.staffC.String(), e.cCookie, "")); w.Code != http.StatusForbidden {
		t.Fatalf("non-manager remove = %d", w.Code)
	}
	if w := do(h, req(http.MethodDelete, fp+"/"+e.staffC.String(), f.cookie, "")); w.Code != http.StatusOK {
		t.Fatalf("admin remove = %d %s", w.Code, w.Body)
	}
	decodeTask(t, do(h, withIfMatch(http.MethodPatch, path, e.aCookie, `{"status":"todo"}`, strconv.Itoa(tk.Version))), http.StatusOK)
	if got := e.kinds(t, e.staffC); len(got) != 1 {
		t.Fatalf("removed follower got %v", got)
	}
	if got := e.kinds(t, sup); len(got) != 2 {
		t.Fatalf("remaining follower got %v", got)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'task.follower_remove' AND entity_id = $1`, e.task); n != 1 {
		t.Fatalf("follower_remove audits = %d", n)
	}
}

func TestTeamDigestPerScopeOncePerDay(t *testing.T) {
	t.Parallel()
	r := newRecurringFixture(t)
	f := r.fixture
	today := jakartaToday()
	divB := f.seedDivision(t, f.tenant, "Quiet")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	supB := f.addUser(t, f.tenant, "supb@example.test", "supervisor")
	mgr := f.addUser(t, f.tenant, "mgr@example.test", "manager")
	f.addMember(t, f.tenant, r.div, sup, "supervisor")
	f.addMember(t, f.tenant, divB, supB, "supervisor")
	for i, due := range []time.Time{today.AddDate(0, 0, -2), today.AddDate(0, 0, -1), today} {
		f.exec(t, f.tenant, `INSERT INTO tasks (tenant_id, division_id, title, assignee_id, created_by, due_date, number)
			VALUES ($1, $2, $3, $4, $5, $6, (('x' || substr(md5(random()::text), 1, 13))::bit(52)::bigint + 1))`, f.tenant, r.div, "Task "+strconv.Itoa(i), r.staff, f.admin, due)
	}

	date := today.Format(time.DateOnly)
	args := collab.TeamDigestArgs{TenantID: f.tenant, DivisionID: r.div, Date: date}
	mArgs := collab.ManagerDigestArgs{TenantID: f.tenant, Date: date}
	for i, want := range []int64{1, 0} {
		n, err := collab.NotifyTeamDigest(context.Background(), f.db.App, args)
		if err != nil || n != want {
			t.Fatalf("team run %d inserted %d (%v), want %d", i, n, err, want)
		}
		n, err = collab.NotifyManagerDigest(context.Background(), f.db.App, mArgs)
		if err != nil || n != want {
			t.Fatalf("manager run %d inserted %d (%v), want %d", i, n, err, want)
		}
	}
	if n, err := collab.NotifyTeamDigest(context.Background(), f.db.App, collab.TeamDigestArgs{TenantID: f.tenant, DivisionID: divB, Date: date}); err != nil || n != 0 {
		t.Fatalf("quiet division run = %d %v", n, err)
	}
	if n, err := collab.NotifyTeamDigest(context.Background(), f.db.App, collab.TeamDigestArgs{TenantID: f.tenant, Date: date}); err == nil || n != 0 {
		t.Fatalf("run without division = %d %v, want a cancelled job", n, err)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE recipient_id = $1 AND kind = 'team_digest'
		AND digest_scope = 'division' AND division_id = $2 AND overdue_count = 2 AND review_count = 0`, sup, r.div); n != 1 {
		t.Fatalf("supervisor digest rows = %d", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE recipient_id = $1 AND kind = 'team_digest'
		AND digest_scope = 'organization' AND division_id IS NULL AND overdue_count = 2`, mgr); n != 1 {
		t.Fatalf("manager digest rows = %d", n)
	}
	for _, u := range []uuid.UUID{supB, r.staff, f.admin} {
		if n := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE recipient_id = $1`, u); n != 0 {
			t.Fatalf("%s got %d digests", u, n)
		}
	}

	supCookie := f.login(t, sup)
	box := do(r.h, req(http.MethodGet, inboxPath("/api/v1/me/notifications", r.div, ""), supCookie, ""))
	body := box.Body.String()
	if box.Code != http.StatusOK || !strings.Contains(body, `"subject_type":"division"`) || !strings.Contains(body, `"overdue_tasks":2`) ||
		!strings.Contains(body, `"subject_id":"`+r.div.String()+`"`) {
		t.Fatalf("supervisor inbox = %d %s", box.Code, body)
	}
	if mb := do(r.h, req(http.MethodGet, inboxPath("/api/v1/me/notifications", r.div, ""), f.login(t, mgr), "")); !strings.Contains(mb.Body.String(), `"subject_type":"organization"`) {
		t.Fatalf("manager inbox = %s", mb.Body)
	}
	if w := do(r.h, req(http.MethodPost, "/api/v1/me/notifications/read", supCookie, `{"subject_ids":["`+r.div.String()+`"]}`)); w.Code != http.StatusNoContent {
		t.Fatalf("mark read = %d", w.Code)
	}
	if n, _ := unreadCount(t, r.h, supCookie, r.div); n != 0 {
		t.Fatalf("unread after mark read = %d", n)
	}

	f.exec(t, f.tenant, `UPDATE division_members SET role = 'staff' WHERE user_id = $1`, sup)
	if b := do(r.h, req(http.MethodGet, inboxPath("/api/v1/me/notifications", r.div, ""), supCookie, "")).Body.String(); strings.Contains(b, `"overdue_tasks":2`) {
		t.Fatalf("former supervisor still sees the digest: %s", b)
	}

	nextDate := today.AddDate(0, 0, 1).Format(time.DateOnly)
	if n, err := collab.NotifyTeamDigest(context.Background(), f.db.App, collab.TeamDigestArgs{TenantID: f.tenant, DivisionID: r.div, Date: nextDate}); err != nil || n != 0 {
		t.Fatalf("next day team = %d %v", n, err)
	}
	if n, err := collab.NotifyManagerDigest(context.Background(), f.db.App, collab.ManagerDigestArgs{TenantID: f.tenant, Date: nextDate}); err != nil || n != 1 {
		t.Fatalf("next day manager = %d %v", n, err)
	}
	other := f.db.SeedTenant(t, "Other")
	if n, err := collab.NotifyTeamDigest(context.Background(), f.db.App, collab.TeamDigestArgs{TenantID: other, DivisionID: r.div, Date: args.Date}); err != nil || n != 0 {
		t.Fatalf("other tenant run = %d %v", n, err)
	}
	if n, err := collab.NotifyManagerDigest(context.Background(), f.db.App, collab.ManagerDigestArgs{TenantID: other, Date: args.Date}); err != nil || n != 0 {
		t.Fatalf("other tenant manager run = %d %v", n, err)
	}
	f.exec(t, f.tenant, `UPDATE division_members SET role = 'supervisor' WHERE user_id = $1`, sup)

	digests := func(now time.Time) []river.JobArgs {
		var out []river.JobArgs
		for _, a := range r.tick(t, now) {
			switch a.(type) {
			case collab.TeamDigestArgs, collab.ManagerDigestArgs:
				out = append(out, a)
			}
		}
		return out
	}
	loc, _ := time.LoadLocation("Asia/Jakarta")
	if got := digests(time.Date(today.Year(), today.Month(), today.Day(), 6, 30, 0, 0, loc)); len(got) != 0 {
		t.Fatalf("digest before 07:00 = %+v", got)
	}
	wantJobs := []river.JobArgs{args, collab.TeamDigestArgs{TenantID: f.tenant, DivisionID: divB, Date: date}, mArgs}
	if r.div.String() > divB.String() {
		wantJobs[0], wantJobs[1] = wantJobs[1], wantJobs[0]
	}
	if got := digests(time.Date(today.Year(), today.Month(), today.Day(), 7, 5, 0, 0, loc)); !slices.Equal(got, wantJobs) {
		t.Fatalf("digest after 07:00 = %+v, want %+v", got, wantJobs)
	}
}
