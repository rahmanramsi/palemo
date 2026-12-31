package server_test

import (
	"encoding/json/v2"
	"net/http"
	"net/http/httptest"
	"testing"
	"uuid"

	"github.com/palemo/palemo/api/internal/api/gen"
)

func kpPin(t *testing.T, r *httptest.ResponseRecorder, status int) gen.Pin {
	t.Helper()
	wantStatus(t, r, status)
	var p gen.Pin
	if err := json.Unmarshal(r.Body.Bytes(), &p); err != nil {
		t.Fatal(err)
	}
	return p
}

func TestPinsHoldDocumentsTheCallerCanRead(t *testing.T) {
	t.Parallel()
	w := newPinWorld(t)
	f := w.f
	own := f.seedKnowledge(t, f.tenant, w.div, f.admin, "Own guide")
	shared := f.seedKnowledge(t, f.tenant, w.other, f.admin, "Shared guide")
	secret := f.seedKnowledge(t, f.tenant, w.other, f.admin, "Secret guide")
	draft := f.seedKnowledge(t, f.tenant, w.div, f.admin, "Draft guide")
	f.exec(t, f.tenant, `UPDATE knowledge_items SET status = 'published' WHERE id = ANY($1)`, []uuid.UUID{own, shared, secret})
	f.exec(t, f.tenant, `UPDATE knowledge_items SET status = 'draft' WHERE id = $1`, draft)
	f.shareKnowledge(t, f.tenant, shared, &w.div, nil)

	c := w.staffC
	first := kpPin(t, pinCreate(w.h, c, w.div, "knowledge", own), http.StatusCreated)
	k, err := first.Knowledge.Get()
	if err != nil || k.Id != own || k.Title != "Own guide" || k.Kind != "guide" || k.Status != "published" || k.DivisionId != w.div ||
		!first.Task.IsNull() || !first.Project.IsNull() {
		t.Fatalf("pin = %+v (%v)", first, err)
	}
	if again := kpPin(t, pinCreate(w.h, c, w.div, "knowledge", own), http.StatusOK); again.Id != first.Id {
		t.Fatalf("duplicate pin = %s, want %s", again.Id, first.Id)
	}
	task := pnDecode(t, pinCreate(w.h, c, w.div, "task", w.taskA.ID), http.StatusCreated)
	second := kpPin(t, pinCreate(w.h, c, w.div, "knowledge", shared), http.StatusCreated)
	if k, _ := second.Knowledge.Get(); k.DivisionId != w.other {
		t.Fatalf("shared document pin = %+v", second)
	}
	for _, id := range []uuid.UUID{secret, draft, w.taskA.ID, uuid.NewV7()} {
		wantStatus(t, pinCreate(w.h, c, w.div, "knowledge", id), http.StatusNotFound)
	}
	wantStatus(t, pinCreate(w.h, w.outsideC, w.div, "knowledge", own), http.StatusNotFound)
	tenant := f.db.SeedTenant(t, "Other")
	theirs := f.loginIn(t, tenant, f.addUser(t, tenant, "admin@other.test", "admin"))
	wantStatus(t, pinCreate(w.h, theirs, f.seedDivision(t, tenant, "Theirs"), "knowledge", own), http.StatusNotFound)

	wantOrder(t, pnList(t, w.h, c, w.div), own, w.taskA.ID, shared)
	wantStatus(t, pinMove(w.h, c, w.div, moveBody(second.Id, nil, &first.Id)), http.StatusOK)
	wantOrder(t, pnList(t, w.h, c, w.div), shared, own, w.taskA.ID)
	wantOrder(t, pnList(t, w.h, f.cookie, w.div))

	f.exec(t, f.tenant, `DELETE FROM knowledge_shares WHERE item_id = $1`, shared)
	wantOrder(t, pnList(t, w.h, c, w.div), own, w.taskA.ID)
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM work_pins WHERE user_id = $1`, w.staff); n != 2 {
		t.Fatalf("pins after losing access = %d, want 2", n)
	}
	f.exec(t, f.tenant, `UPDATE knowledge_items SET deleted_at = now() WHERE id = $1`, own)
	wantOrder(t, pnList(t, w.h, c, w.div), w.taskA.ID)
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM work_pins WHERE user_id = $1`, w.staff); n != 1 {
		t.Fatalf("pins after the document was deleted = %d, want 1", n)
	}
	wantStatus(t, do(w.h, req(http.MethodDelete, "/api/v1/me/pins/"+task.ID.String()+"?division_id="+w.div.String(), c, "")), http.StatusNoContent)
}
