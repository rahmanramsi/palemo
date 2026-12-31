package server_test

import (
	"context"
	"encoding/json/v2"
	"maps"
	"net/http"
	"net/url"
	"slices"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/api/handlers"
	"github.com/palemo/palemo/api/internal/platform/httpx"
	"github.com/palemo/palemo/api/internal/server"
)

type projListPage struct {
	Fields     string           `json:"fields"`
	Items      []map[string]any `json:"items"`
	NextCursor *string          `json:"next_cursor"`
	PrevCursor *string          `json:"prev_cursor"`
}

type projListSeed struct {
	div, otherDiv                                   uuid.UUID
	active, completed, cancelled, staffPIC, peerPIC uuid.UUID
	staff, peer                                     uuid.UUID
}

func (f *fixture) seedProjectListWork(t *testing.T) projListSeed {
	t.Helper()
	s := projListSeed{div: f.seedDivision(t, f.tenant, "Lists"), otherDiv: f.seedDivision(t, f.tenant, "Elsewhere")}
	s.staff = f.addUser(t, f.tenant, "staff@example.test", "staff")
	s.peer = f.addUser(t, f.tenant, "peer@example.test", "staff")
	f.seedTeam(t, f.tenant, s.div, "Lists Team", s.staff, s.peer)
	s.active, s.completed, s.cancelled, s.staffPIC, s.peerPIC = uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		ctx := context.Background()
		rows := []struct {
			id      uuid.UUID
			name    string
			status  string
			updated string
		}{
			{s.active, "Alpha", "active", "2026-03-05"},
			{s.completed, "Bravo", "completed", "2026-03-01"},
			{s.cancelled, "Charlie", "cancelled", "2026-03-04"},
			{s.staffPIC, "Delta", "active", "2026-03-02"},
			{s.peerPIC, "Echo", "active", "2026-03-03"},
		}
		for i, r := range rows {
			if _, err := tx.Exec(ctx, `INSERT INTO projects (id, tenant_id, division_id, name, status, completed_at, start_date, finish_date, created_by, updated_at)
				VALUES ($1, $2, $3, $4, $5::text, CASE WHEN $5::text = 'completed' THEN now() END, DATE '2026-01-01', DATE '2026-06-01' + $6::int, $7, $8::date)`,
				r.id, f.tenant, s.div, r.name, r.status, i, f.admin, r.updated); err != nil {
				return err
			}
		}
		if _, err := tx.Exec(ctx, `INSERT INTO projects (id, tenant_id, division_id, name, start_date, finish_date, created_by)
			VALUES ($1, $2, $3, 'Foxtrot', DATE '2026-01-01', DATE '2026-12-31', $4)`, uuid.NewV7(), f.tenant, s.otherDiv, f.admin); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO project_people (tenant_id, project_id, user_id, role, is_pic)
			VALUES ($1, $2, $3, 'member', true), ($1, $4, $5, 'member', true), ($1, $4, $3, 'member', false)`,
			f.tenant, s.staffPIC, s.staff, s.peerPIC, s.peer)
		return err
	})
	return s
}

func projListGet(t *testing.T, h http.Handler, cookie string, div uuid.UUID, query string) projListPage {
	t.Helper()
	w := do(h, req(http.MethodGet, "/api/v1/projects?division_id="+div.String()+query, cookie, ""))
	if w.Code != http.StatusOK {
		t.Fatalf("GET projects %s = %d %s", query, w.Code, w.Body)
	}
	var p projListPage
	if err := json.Unmarshal(w.Body.Bytes(), &p); err != nil {
		t.Fatalf("projects body: %v (%s)", err, w.Body)
	}
	return p
}

func (p projListPage) ids() []string {
	out := make([]string, 0, len(p.Items))
	for _, it := range p.Items {
		id, _ := it["id"].(string)
		out = append(out, id)
	}
	return out
}

func idStrings(ids ...uuid.UUID) []string {
	out := make([]string, 0, len(ids))
	for _, id := range ids {
		out = append(out, id.String())
	}
	return out
}

func TestProjectListFilters(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	s := f.seedProjectListWork(t)
	staffC, peerC := f.login(t, s.staff), f.login(t, s.peer)

	t.Run("status", func(t *testing.T) {
		for _, fields := range []string{"", "&fields=compact", "&fields=full"} {
			if got := projListGet(t, h, f.cookie, s.div, "&status=completed"+fields).ids(); !slices.Equal(got, idStrings(s.completed)) {
				t.Errorf("status=completed%s = %v", fields, got)
			}
			got := projListGet(t, h, f.cookie, s.div, "&status=cancelled&status=active&status=active"+fields).ids()
			if want := idStrings(s.active, s.cancelled, s.staffPIC, s.peerPIC); !slices.Equal(got, want) {
				t.Errorf("status=cancelled,active,active%s = %v, want %v", fields, got, want)
			}
			if got := projListGet(t, h, f.cookie, s.div, fields).ids(); len(got) != 5 {
				t.Errorf("no status%s = %v, want every status", fields, got)
			}
		}
		problemOf(t, do(h, req(http.MethodGet, "/api/v1/projects?division_id="+s.div.String()+"&status=archived", f.cookie, "")),
			http.StatusBadRequest, httpx.CodeInvalidParameter)
	})

	t.Run("mine is the session user only", func(t *testing.T) {
		for _, fields := range []string{"", "&fields=compact"} {
			if got := projListGet(t, h, staffC, s.div, "&mine=true"+fields).ids(); !slices.Equal(got, idStrings(s.staffPIC)) {
				t.Errorf("staff mine%s = %v, want only the project where staff is PIC", fields, got)
			}
			if got := projListGet(t, h, peerC, s.div, "&mine=true"+fields).ids(); !slices.Equal(got, idStrings(s.peerPIC)) {
				t.Errorf("peer mine%s = %v", fields, got)
			}
			if got := projListGet(t, h, f.cookie, s.div, "&mine=true"+fields).ids(); len(got) != 0 {
				t.Errorf("admin mine%s = %v, want none", fields, got)
			}
			if got := projListGet(t, h, staffC, s.div, "&mine=false"+fields).ids(); len(got) != 5 {
				t.Errorf("staff mine=false%s = %v, want all", fields, got)
			}
			got := projListGet(t, h, staffC, s.div, "&mine=true&user_id="+s.peer.String()+"&pic_id="+s.peer.String()+fields).ids()
			if !slices.Equal(got, idStrings(s.staffPIC)) {
				t.Errorf("staff mine with another user's id%s = %v, want the session user's projects", fields, got)
			}
		}
		if got := projListGet(t, h, staffC, s.div, "&mine=true&status=completed&fields=compact").ids(); len(got) != 0 {
			t.Errorf("mine + completed = %v, want none", got)
		}
	})

	t.Run("compact shape", func(t *testing.T) {
		p := projListGet(t, h, f.cookie, s.div, "&fields=compact&sort=name")
		if p.Fields != "compact" {
			t.Fatalf("fields = %q, want compact", p.Fields)
		}
		want := []string{"created_at", "division_id", "id", "name", "status", "tasks_done", "tasks_total", "updated_at"}
		for _, it := range p.Items {
			if got := slices.Sorted(maps.Keys(it)); !slices.Equal(got, want) {
				t.Fatalf("compact item keys = %v, want %v", got, want)
			}
		}
		if it := p.Items[0]; it["name"] != "Alpha" || it["status"] != "active" || it["division_id"] != s.div.String() ||
			it["updated_at"] != "2026-03-05T00:00:00Z" {
			t.Errorf("compact first item = %v", it)
		}
		full := projListGet(t, h, f.cookie, s.div, "&sort=name")
		if full.Fields != "full" || full.Items[0]["progress"] == nil || full.Items[0]["permissions"] == nil {
			t.Errorf("full list lost its shape: fields %q item %v", full.Fields, full.Items[0])
		}
		if empty := projListGet(t, h, f.cookie, s.div, "&fields=compact&q=zzz"); empty.Fields != "compact" || len(empty.Items) != 0 {
			t.Errorf("empty compact page = %+v", empty)
		}
		for _, q := range []string{"&fields=compact&risk=on_track", "&fields=compact&risk=late", "&fields=bogus"} {
			problemOf(t, do(h, req(http.MethodGet, "/api/v1/projects?division_id="+s.div.String()+q, f.cookie, "")),
				http.StatusBadRequest, httpx.CodeInvalidParameter)
		}
		problemOf(t, do(h, req(http.MethodGet, "/api/v1/projects?division_id="+s.div.String()+"&fields=compact&limit=101", f.cookie, "")),
			http.StatusBadRequest, httpx.CodeInvalidParameter)
	})

	t.Run("updated_at sort", func(t *testing.T) {
		asc := idStrings(s.completed, s.staffPIC, s.peerPIC, s.cancelled, s.active)
		desc := slices.Clone(asc)
		slices.Reverse(desc)
		for _, fields := range []string{"", "&fields=compact"} {
			if got := projListGet(t, h, f.cookie, s.div, "&sort=updated_at"+fields).ids(); !slices.Equal(got, asc) {
				t.Errorf("sort=updated_at%s = %v, want %v", fields, got, asc)
			}
			if got := projListGet(t, h, f.cookie, s.div, "&sort=-updated_at"+fields).ids(); !slices.Equal(got, desc) {
				t.Errorf("sort=-updated_at%s = %v, want %v", fields, got, desc)
			}
		}
	})

	t.Run("paging matches the full order for every sort", func(t *testing.T) {
		for _, sort := range []string{"finish_date", "-finish_date", "start_date", "-start_date", "name", "-name", "created_at", "-created_at", "updated_at", "-updated_at"} {
			for _, fields := range []string{"", "&fields=compact"} {
				base := "&sort=" + url.QueryEscape(sort) + fields
				want := projListGet(t, h, f.cookie, s.div, base).ids()
				var got []string
				var cursors []string
				query := base + "&limit=2"
				for range 5 {
					p := projListGet(t, h, f.cookie, s.div, query)
					got = append(got, p.ids()...)
					if p.NextCursor == nil {
						break
					}
					cursors = append(cursors, *p.NextCursor)
					query = base + "&limit=2&cursor=" + url.QueryEscape(*p.NextCursor)
				}
				if !slices.Equal(got, want) {
					t.Errorf("paged %s = %v, want %v", base, got, want)
				}
				back := projListGet(t, h, f.cookie, s.div, base+"&limit=2&cursor="+url.QueryEscape(cursors[1]))
				if back.PrevCursor == nil {
					t.Fatalf("%s third page has no prev_cursor", base)
				}
				prev := projListGet(t, h, f.cookie, s.div, base+"&limit=2&cursor="+url.QueryEscape(*back.PrevCursor))
				if !slices.Equal(prev.ids(), want[2:4]) {
					t.Errorf("prev page %s = %v, want %v", base, prev.ids(), want[2:4])
				}
			}
		}
	})

	t.Run("cursor is bound to filters", func(t *testing.T) {
		p := projListGet(t, h, staffC, s.div, "&fields=compact&status=active&status=cancelled&limit=1")
		if p.NextCursor == nil {
			t.Fatal("no next cursor")
		}
		c := "&cursor=" + url.QueryEscape(*p.NextCursor)
		same := projListGet(t, h, staffC, s.div, "&fields=compact&status=cancelled&status=active&status=active&limit=1"+c)
		if len(same.Items) != 1 {
			t.Errorf("same filters in another order = %v", same.ids())
		}
		for _, q := range []string{
			"&fields=compact&status=active&limit=1",
			"&fields=compact&limit=1",
			"&fields=compact&status=active&status=cancelled&mine=true&limit=1",
			"&status=active&status=cancelled&limit=1",
			"&fields=full&status=active&status=cancelled&limit=1",
			"&fields=compact&status=active&status=cancelled&sort=-updated_at&limit=1",
			"&fields=compact&status=active&status=cancelled&q=a&limit=1",
		} {
			problemOf(t, do(h, req(http.MethodGet, "/api/v1/projects?division_id="+s.div.String()+q+c, staffC, "")),
				http.StatusBadRequest, httpx.CodeInvalidCursor)
		}
		problemOf(t, do(h, req(http.MethodGet, "/api/v1/projects?division_id="+s.otherDiv.String()+"&fields=compact&status=active&status=cancelled&limit=1"+c, f.cookie, "")),
			http.StatusBadRequest, httpx.CodeInvalidCursor)
		m := projListGet(t, h, staffC, s.div, "&mine=true&limit=1&sort=name")
		if len(m.Items) != 1 || m.NextCursor != nil {
			t.Errorf("mine page = %+v, want one item and no next cursor", m)
		}
		all := projListGet(t, h, staffC, s.div, "&limit=1&sort=name")
		problemOf(t, do(h, req(http.MethodGet, "/api/v1/projects?division_id="+s.div.String()+"&mine=true&limit=1&sort=name&cursor="+url.QueryEscape(*all.NextCursor), staffC, "")),
			http.StatusBadRequest, httpx.CodeInvalidCursor)
	})

	t.Run("cross division and tenant are 404", func(t *testing.T) {
		other := f.db.SeedTenant(t, "Other")
		otherDiv := f.seedDivision(t, other, "Secret")
		for _, q := range []string{"", "&fields=compact", "&fields=compact&mine=true", "&status=active&status=completed"} {
			problemOf(t, do(h, req(http.MethodGet, "/api/v1/projects?division_id="+s.otherDiv.String()+q, staffC, "")),
				http.StatusNotFound, httpx.CodeNotFound)
			problemOf(t, do(h, req(http.MethodGet, "/api/v1/projects?division_id="+otherDiv.String()+q, f.cookie, "")),
				http.StatusNotFound, httpx.CodeNotFound)
		}
	})
}
