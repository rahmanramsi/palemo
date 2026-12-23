package server_test

import (
	"context"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/authz"
)

func (e *memberEdit) moveOK(t *testing.T, id uuid.UUID, who, status string) {
	t.Helper()
	wantStatus(t, e.post(id, who, "move", `{"status":"`+status+`"}`), http.StatusOK)
}

func (e *memberEdit) latestReview(t *testing.T, id uuid.UUID) (string, string) {
	t.Helper()
	var rid, status string
	e.db.Seed(t, e.tenant, func(tx pgx.Tx) error {
		return tx.QueryRow(context.Background(), `SELECT id::text, status FROM reviews WHERE task_id = $1 ORDER BY submission_no DESC LIMIT 1`, id).Scan(&rid, &status)
	})
	return rid, status
}

func (e *memberEdit) counts(t *testing.T, id uuid.UUID) bool {
	t.Helper()
	return e.countRows(t, e.tenant, `SELECT count(*) FROM tasks WHERE id = $1 AND task_counts_done(status, review_required, tenant_id, id)`, id) == 1
}

func (e *memberEdit) approved(t *testing.T) uuid.UUID {
	t.Helper()
	id := e.task(t, "review_required = true, description = 'Old'")
	rv, _ := submitOK(t, e.h, id, e.cookies["pic"])
	wantStatus(t, e.decide(rv, "sup"), http.StatusOK)
	if !e.counts(t, id) {
		t.Fatal("approved work does not count")
	}
	e.moveOK(t, id, "pic", "in_progress")
	return id
}

func TestApprovalCoversOnlyTheApprovedWork(t *testing.T) {
	t.Parallel()
	e := newMemberEdit(t)
	for name, body := range map[string]string{
		"title": `{"title":"Other"}`, "description": `{"description":"Other"}`, "no description": `{"description":null}`,
		"PIC": `{"assignee_id":"` + e.support.String() + `"}`, "project": toProject(e.project3), "KPI": toKpi(e.kpi),
	} {
		id := e.approved(t)
		e.patchOK(t, id, "pic", body)
		e.moveOK(t, id, "pic", "done")
		rv, status := e.latestReview(t, id)
		if status != "pending" || e.counts(t, id) {
			t.Errorf("%s: latest review = %s, counts = %v", name, status, e.counts(t, id))
			continue
		}
		wantStatus(t, e.decide(rv, "sup"), http.StatusOK)
		if !e.counts(t, id) {
			t.Errorf("%s: the new approval does not count", name)
		}
	}

	for name, bodies := range map[string][]string{
		"untouched": nil, "priority": {`{"priority":"high"}`}, "changed back": {`{"title":"Other"}`, `{"title":"Work"}`},
	} {
		id := e.approved(t)
		for _, body := range bodies {
			e.patchOK(t, id, "pic", body)
		}
		e.moveOK(t, id, "pic", "done")
		if _, status := e.latestReview(t, id); status != "approved" || !e.counts(t, id) {
			t.Errorf("%s: latest review = %s", name, status)
		}
	}
}

func TestChangedWorkWithoutReviewerDoesNotCount(t *testing.T) {
	t.Parallel()
	e := newMemberEdit(t)
	id := e.approved(t)
	e.patchOK(t, id, "admin", `{"title":"Other","assignee_ids":[]}`)
	e.exec(t, e.tenant, `UPDATE users SET deactivated_at = now() WHERE id = ANY($1)`, []uuid.UUID{e.sup, e.mgr})
	e.moveOK(t, id, "admin", "done")
	if _, status := e.latestReview(t, id); status != "withdrawn" || e.counts(t, id) {
		t.Fatalf("latest review = %s, counts = %v", status, e.counts(t, id))
	}
}

func TestCreatorCannotLeavePICToDropReview(t *testing.T) {
	t.Parallel()
	e := newMemberEdit(t)
	off := `{"review_required":false}`
	own := func() uuid.UUID { return e.task(t, "created_by = $2", e.pic) }
	refused := func(id uuid.UUID) {
		t.Helper()
		e.patchOK(t, id, "pic", `{"assignee_ids":[]}`)
		if e.flags(t, id, "pic")["can_change_review_required"] != false {
			t.Error("the flag offers switching off")
		}
		problemOf(t, e.patch(t, id, "pic", off), http.StatusForbidden, authz.CodeForbidden)
	}
	required := own()
	e.patchOK(t, required, "sup", `{"review_required":true}`)
	refused(required)
	e.patchOK(t, required, "sup", off)

	before := own()
	e.patchOK(t, before, "pic", `{"assignee_ids":[]}`)
	e.patchOK(t, before, "sup", `{"review_required":true}`)
	if e.flags(t, before, "pic")["can_change_review_required"] != true {
		t.Error("a creator who was PIC only earlier lost the right")
	}
	e.patchOK(t, before, "pic", off)
}

func TestMovingParentKeepsClosedAndSubmittedSubtasksConsistent(t *testing.T) {
	t.Parallel()
	e := newMemberEdit(t)
	reviewer := e.support
	e.exec(t, e.tenant, `INSERT INTO project_people (tenant_id, project_id, user_id, role) VALUES ($1, $2, $3, 'reviewer')`,
		e.tenant, e.project3, reviewer)
	parent := e.task(t, "")
	child := func(set string) uuid.UUID { return e.task(t, "parent_task_id = $2"+set, parent) }
	done, rejected := child(", status = 'done', completed_at = now()"), child(", status = 'rejected'")
	inReview := child("")
	rv, _ := submitOK(t, e.h, inReview, e.cookies["pic"])
	problemOf(t, e.decide(rv, "support"), http.StatusForbidden, authz.CodeNotAReviewer)

	e.patchOK(t, parent, "member", toProject(e.project3))
	for _, id := range []uuid.UUID{done, rejected, inReview} {
		e.inProject(t, id, e.project3)
	}
	e.reviewIs(t, done, false, nil)
	if !e.counts(t, done) {
		t.Error("finished work stopped counting without a review")
	}
	e.reviewIs(t, rejected, false, nil)
	e.reviewIs(t, inReview, false, nil)
	wantStatus(t, e.decide(rv, "support"), http.StatusOK)
	if n := e.countRows(t, e.tenant, `SELECT count(*) FROM audit_events WHERE entity_id = $1 AND action = 'review.reroute' AND actor_id = $2`,
		uuid.MustParse(rv), e.member); n != 1 {
		t.Errorf("reroute audited %d times", n)
	}
}

func TestUndoOfContextChangeRestoresBoardColumn(t *testing.T) {
	t.Parallel()
	e := newMemberEdit(t)
	column := func(project uuid.UUID, position int) uuid.UUID {
		id := uuid.NewV7()
		e.exec(t, e.tenant, `INSERT INTO project_board_columns (id, tenant_id, project_id, name, category, position, created_by)
			VALUES ($1, $2, $3, 'Waiting', 'todo', $4, $5)`, id, e.tenant, project, position, e.creator)
		return id
	}
	in := func(id uuid.UUID, column *uuid.UUID) bool {
		t.Helper()
		return e.countRows(t, e.tenant, `SELECT count(*) FROM tasks WHERE id = $1 AND board_column_id IS NOT DISTINCT FROM $2::uuid`, id, column) == 1
	}
	waiting := column(e.project, 18)
	parent := e.task(t, "board_column_id = $2", waiting)
	child := e.task(t, "parent_task_id = $2, board_column_id = $3", parent, waiting)
	e.patchOK(t, parent, "member", toProject(e.project2))
	if !in(parent, nil) || !in(child, nil) {
		t.Fatal("the column of another project was kept")
	}
	e.patchOK(t, parent, "member", undoing(toProject(e.project)))
	if !in(parent, &waiting) || !in(child, &waiting) {
		t.Error("undo lost the board column")
	}

	gone := column(e.project, 19)
	id := e.task(t, "board_column_id = $2", gone)
	e.patchOK(t, id, "member", toProject(e.project2))
	e.exec(t, e.tenant, `DELETE FROM project_board_columns WHERE id = $1`, gone)
	e.patchOK(t, id, "member", undoing(toProject(e.project)))
	e.inProject(t, id, e.project)
	if !in(id, nil) {
		t.Error("undo used a column that no longer exists")
	}
}

func TestKpiListSearch(t *testing.T) {
	t.Parallel()
	e := newMemberEdit(t)
	e.exec(t, e.tenant, `UPDATE kpis SET name = 'Response Time 100%' WHERE id = $1`, e.kpi)
	e.exec(t, e.tenant, `UPDATE objectives SET name = 'Happy Clients' WHERE id = $1`, e.objective)
	path := "/api/v1/kpis?division_id=" + e.div.String()
	find := func(who, text, extra string) []string {
		t.Helper()
		return kpiListIDs(t, do(e.h, req(http.MethodGet, path+"&q="+url.QueryEscape(text)+extra, e.cookies[who], "")))
	}
	for _, text := range []string{"response", "TIME 100%", " happy "} {
		if got := find("member", text, ""); !slices.Equal(got, []string{e.kpi.String()}) {
			t.Errorf("%q = %v", text, got)
		}
	}
	if got := find("member", "response", "&risk=not_measured"); len(got) != 1 {
		t.Errorf("with risk = %v", got)
	}
	for _, text := range []string{"%", "_", "nothing"} {
		want := 0
		if text == "%" {
			want = 1
		}
		if got := find("member", text, ""); len(got) != want {
			t.Errorf("%q = %v", text, got)
		}
	}
	wantStatus(t, do(e.h, req(http.MethodGet, path+"&q=%20", e.cookies["member"], "")), http.StatusBadRequest)
	wantStatus(t, do(e.h, req(http.MethodGet, path+"&q=response", e.cookies["outsider"], "")), http.StatusNotFound)
	first := e.countRows(t, e.tenant, `SELECT count(*) FROM kpis WHERE division_id = $1`, e.div)
	if all := kpiListIDs(t, do(e.h, req(http.MethodGet, path, e.cookies["member"], ""))); len(all) != first {
		t.Errorf("without q = %s of %d", strconv.Itoa(len(all)), first)
	}
}
