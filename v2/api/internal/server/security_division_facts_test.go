package server_test

import (
	"context"
	"encoding/json/v2"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
)

// Division.member_count / Division.objective_count (package 5): values on
// detail, list and mutation responses, computed per page; read rule of the
// division (other-division staff and other tenants: 404).

type divisionFacts struct {
	ID             uuid.UUID `json:"id"`
	MemberCount    *int      `json:"member_count"`
	ObjectiveCount *int      `json:"objective_count"`
}

func decodeFacts(t *testing.T, w *httptest.ResponseRecorder) divisionFacts {
	t.Helper()
	var d divisionFacts
	if err := json.Unmarshal(w.Body.Bytes(), &d, json.RejectUnknownMembers(false)); err != nil {
		t.Fatalf("decode %s: %v", w.Body, err)
	}
	if d.MemberCount == nil || d.ObjectiveCount == nil {
		t.Fatalf("division without member_count/objective_count: %s", w.Body)
	}
	return d
}

func TestDivisionFacts(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	deps := f.deps()
	// 2026-01-01 03:00 Asia/Jakarta (the default organization time zone) is still 2025 in UTC:
	// the current year must follow the organization time zone.
	deps.Now = func() time.Time { return time.Date(2025, 12, 31, 20, 0, 0, 0, time.UTC) }
	h := f.handler(t, handlers.New(deps), server.Options{})

	divA := f.seedDivision(t, f.tenant, "A")
	divB := f.seedDivision(t, f.tenant, "B")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	staff2 := f.addUser(t, f.tenant, "staff2@example.test", "staff")
	gone := f.addUser(t, f.tenant, "gone@example.test", "staff")
	otherStaff := f.addUser(t, f.tenant, "other@example.test", "staff")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	mgr := f.addUser(t, f.tenant, "mgr@example.test", "manager")

	// divA members: staff (in two teams, counted once), staff2, sup (supervisor and team member,
	// counted once). Not counted: a deactivated user, a member of a deleted team only.
	f.seedTeam(t, f.tenant, divA, "Team A1", staff, sup, gone)
	f.seedTeam(t, f.tenant, divA, "Team A2", staff, staff2)
	deleted := f.seedTeam(t, f.tenant, divA, "Deleted", otherStaff)
	f.seedTeam(t, f.tenant, divB, "Team B", otherStaff)
	f.seedSupervisor(t, f.tenant, divA, sup, f.admin)
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		ctx := context.Background()
		if _, err := tx.Exec(ctx, `UPDATE users SET deactivated_at = now() WHERE id = $1`, gone); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `UPDATE teams SET deleted_at = now() WHERE id = $1`, deleted)
		return err
	})

	// divA objectives: two of 2026 (current year in Jakarta), one of 2025, one deleted 2026.
	f.seedObjective(t, f.tenant, divA, f.admin, 2026, "O1")
	f.seedObjective(t, f.tenant, divA, f.admin, 2026, "O2")
	f.seedObjective(t, f.tenant, divA, f.admin, 2025, "Last year")
	del := f.seedObjective(t, f.tenant, divA, f.admin, 2026, "Deleted")
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `UPDATE objectives SET deleted_at = now() WHERE id = $1`, del)
		return err
	})

	// Another tenant's division with members and objectives never leaks into the counts.
	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	otherDiv := f.seedDivision(t, other, "A")
	f.seedTeam(t, other, otherDiv, "T", otherAdmin)
	f.seedObjective(t, other, otherDiv, otherAdmin, 2026, "Theirs")

	check := func(t *testing.T, d divisionFacts) {
		t.Helper()
		switch d.ID {
		case divA:
			if *d.MemberCount != 3 || *d.ObjectiveCount != 2 {
				t.Errorf("division A facts = members %d objectives %d; want 3, 2", *d.MemberCount, *d.ObjectiveCount)
			}
		case divB:
			if *d.MemberCount != 1 || *d.ObjectiveCount != 0 {
				t.Errorf("division B facts = members %d objectives %d; want 1, 0", *d.MemberCount, *d.ObjectiveCount)
			}
		default:
			t.Errorf("unexpected division %s", d.ID)
		}
	}
	list := func(t *testing.T, cookie string) []divisionFacts {
		t.Helper()
		w := do(h, req(http.MethodGet, "/api/v1/divisions?limit=1", cookie, ""))
		if w.Code != http.StatusOK {
			t.Fatalf("list = %d %s", w.Code, w.Body)
		}
		var page struct {
			Items      []divisionFacts `json:"items"`
			NextCursor *string         `json:"next_cursor"`
		}
		if err := json.Unmarshal(w.Body.Bytes(), &page, json.RejectUnknownMembers(false)); err != nil {
			t.Fatal(err)
		}
		items := page.Items
		if page.NextCursor != nil { // second page: the per-page aggregate must cover it too
			w = do(h, req(http.MethodGet, "/api/v1/divisions?limit=1&cursor="+*page.NextCursor, cookie, ""))
			page.Items, page.NextCursor = nil, nil
			if err := json.Unmarshal(w.Body.Bytes(), &page, json.RejectUnknownMembers(false)); err != nil {
				t.Fatal(err)
			}
			items = append(items, page.Items...)
		}
		for _, d := range items {
			if d.MemberCount == nil || d.ObjectiveCount == nil {
				t.Fatalf("list item without facts: %+v", d)
			}
		}
		return items
	}

	for _, who := range []struct {
		name    string
		cookie  string
		readsB  bool
		listLen int
	}{
		{"admin", f.cookie, true, 2},
		{"manager", f.login(t, mgr), true, 2},
		{"supervisor", f.login(t, sup), false, 1},
		{"staff", f.login(t, staff), false, 1},
	} {
		t.Run(who.name, func(t *testing.T) {
			w := do(h, req(http.MethodGet, "/api/v1/divisions/"+divA.String(), who.cookie, ""))
			if w.Code != http.StatusOK {
				t.Fatalf("detail = %d %s", w.Code, w.Body)
			}
			check(t, decodeFacts(t, w))
			items := list(t, who.cookie)
			if len(items) != who.listLen {
				t.Fatalf("list = %d items; want %d", len(items), who.listLen)
			}
			for _, d := range items {
				check(t, d)
			}
			wb := do(h, req(http.MethodGet, "/api/v1/divisions/"+divB.String(), who.cookie, ""))
			if who.readsB {
				if wb.Code != http.StatusOK {
					t.Fatalf("detail B = %d %s", wb.Code, wb.Body)
				}
				check(t, decodeFacts(t, wb))
			} else {
				problemOf(t, wb, http.StatusNotFound, httpx.CodeNotFound)
			}
			// Another tenant's division: 404 for every role.
			problemOf(t, do(h, req(http.MethodGet, "/api/v1/divisions/"+otherDiv.String(), who.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
		})
	}

	// Staff of another division only: division A is 404.
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/divisions/"+divA.String(), f.login(t, otherStaff), "")), http.StatusNotFound, httpx.CodeNotFound)

	// Mutation responses carry the facts too.
	w := do(h, withIfMatch(http.MethodPatch, "/api/v1/divisions/"+divA.String(), f.cookie, `{"vision":"Grow"}`, "1"))
	if w.Code != http.StatusOK {
		t.Fatalf("patch = %d %s", w.Code, w.Body)
	}
	check(t, decodeFacts(t, w))
}
