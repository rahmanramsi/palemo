package server_test

import (
	"context"
	"encoding/json/v2"
	"net/http"
	"net/url"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
)

type decidedSeed struct {
	id        uuid.UUID
	decidedAt time.Time
}

func (f *fixture) seedDecidedReviews(t *testing.T, tenant, division, task, staff, decider uuid.UUID, from int, at ...time.Time) []decidedSeed {
	t.Helper()
	out := make([]decidedSeed, 0, len(at))
	f.db.Seed(t, tenant, func(tx pgx.Tx) error {
		for i, ts := range at {
			id := uuid.NewV7()
			if _, err := tx.Exec(context.Background(), `INSERT INTO reviews (id, tenant_id, task_id, division_id, submission_no, assignee_id, submitted_by,
				submitted_at, reviewer_pool, status, decided_by, decided_at)
				VALUES ($1, $2, $3, $4, $5, $6, $6, $7::timestamptz - interval '1 hour', 'managers', 'approved', $8, $7)`,
				id, tenant, task, division, from+i, staff, ts, decider); err != nil {
				return err
			}
			out = append(out, decidedSeed{id: id, decidedAt: ts})
		}
		return nil
	})
	return out
}

type decidedPage struct {
	Items []struct {
		ID string `json:"id"`
	} `json:"items"`
	NextCursor *string `json:"next_cursor"`
	PrevCursor *string `json:"prev_cursor"`
}

func getDecidedPage(t *testing.T, h http.Handler, cookie string, division uuid.UUID, cursor string) decidedPage {
	t.Helper()
	q := url.Values{"status": {"decided"}, "division_id": {division.String()}, "limit": {"2"}}
	if cursor != "" {
		q.Set("cursor", cursor)
	}
	w := do(h, req(http.MethodGet, "/api/v1/me/reviews?"+q.Encode(), cookie, ""))
	if w.Code != http.StatusOK {
		t.Fatalf("decided page = %d %s", w.Code, w.Body)
	}
	var p decidedPage
	if err := json.Unmarshal(w.Body.Bytes(), &p); err != nil {
		t.Fatalf("decided page body: %v %s", err, w.Body)
	}
	return p
}

func pageIDs(p decidedPage) []string {
	out := make([]string, 0, len(p.Items))
	for _, it := range p.Items {
		out = append(out, it.ID)
	}
	return out
}

func TestDecidedReviewsKeysetOrderPagingAndIsolation(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	divA := f.seedDivision(t, f.tenant, "A")
	divB := f.seedDivision(t, f.tenant, "B")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	mgr := f.addUser(t, f.tenant, "mgr@example.test", "manager")
	f.addMember(t, f.tenant, divA, staff, "staff")
	f.addMember(t, f.tenant, divB, staff, "staff")
	taskA := f.seedTaskWork(t, f.tenant, divA, f.admin, &staff).task
	taskB := f.seedTaskWork(t, f.tenant, divB, f.admin, &staff).task
	gone := f.seedTaskWork(t, f.tenant, divA, f.admin, &staff).task

	base := time.Date(2026, 3, 1, 10, 0, 0, 0, time.UTC)
	mine := f.seedDecidedReviews(t, f.tenant, divA, taskA, staff, mgr, 1,
		base, base.Add(2*time.Hour), base.Add(2*time.Hour), base.Add(5*time.Hour), base.Add(-time.Hour))
	f.seedDecidedReviews(t, f.tenant, divB, taskB, staff, mgr, 1, base.Add(10*time.Hour), base.Add(11*time.Hour))
	f.seedDecidedReviews(t, f.tenant, divA, taskA, staff, f.admin, 10, base.Add(12*time.Hour))
	f.seedDecidedReviews(t, f.tenant, divA, gone, staff, mgr, 1, base.Add(13*time.Hour))
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `UPDATE tasks SET deleted_at = now() WHERE id = $1`, gone)
		return err
	})

	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	otherStaff := f.addUser(t, other, "staff@other.test", "staff")
	otherDiv := f.seedDivision(t, other, "Secret")
	otherTask := f.seedTaskWork(t, other, otherDiv, otherAdmin, &otherStaff).task
	f.seedDecidedReviews(t, other, otherDiv, otherTask, otherStaff, otherAdmin, 1, base.Add(20*time.Hour))

	slices.SortFunc(mine, func(a, b decidedSeed) int {
		if c := b.decidedAt.Compare(a.decidedAt); c != 0 {
			return c
		}
		return -a.id.Compare(b.id)
	})
	want := make([]string, 0, len(mine))
	for _, s := range mine {
		want = append(want, s.id.String())
	}

	mgrC := f.login(t, mgr)
	var got []string
	var pages []decidedPage
	cursor := ""
	for range 5 {
		p := getDecidedPage(t, h, mgrC, divA, cursor)
		if len(p.Items) > 2 {
			t.Fatalf("page size %d exceeds limit", len(p.Items))
		}
		pages = append(pages, p)
		got = append(got, pageIDs(p)...)
		if p.NextCursor == nil {
			break
		}
		cursor = *p.NextCursor
	}
	if !slices.Equal(got, want) {
		t.Fatalf("decided order = %v, want %v", got, want)
	}
	if len(pages) != 3 || pages[1].PrevCursor == nil {
		t.Fatalf("pages = %d, second prev cursor = %v", len(pages), pages[1].PrevCursor)
	}
	if back := pageIDs(getDecidedPage(t, h, mgrC, divA, *pages[1].PrevCursor)); !slices.Equal(back, want[:2]) {
		t.Fatalf("prev page = %v, want %v", back, want[:2])
	}

	problemOf(t, do(h, req(http.MethodGet, "/api/v1/me/reviews?status=decided&division_id="+otherDiv.String(), mgrC, "")), http.StatusNotFound, httpx.CodeNotFound)
	if ids := pageIDs(getDecidedPage(t, h, f.loginIn(t, other, otherAdmin), otherDiv, "")); len(ids) != 1 {
		t.Fatalf("other tenant decided = %v", ids)
	}
}

func TestDecidedReviewsCarryTaskContextAndReviewers(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "Ops")
	staff := f.addUser(t, f.tenant, "ctx-staff@example.test", "staff")
	mgr := f.addUser(t, f.tenant, "ctx-mgr@example.test", "manager")
	f.addMember(t, f.tenant, div, staff, "staff")
	linked := f.seedTaskWork(t, f.tenant, div, f.admin, &staff)
	bare := f.seedTaskWork(t, f.tenant, div, f.admin, &staff).task
	base := time.Date(2026, 4, 1, 9, 0, 0, 0, time.UTC)
	withKpi := uuid.NewV7()
	f.seedDecidedReviews(t, f.tenant, div, bare, staff, mgr, 1, base)
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		ctx := context.Background()
		if _, err := tx.Exec(ctx, `UPDATE tasks SET kpi_id = $1, project_id = NULL WHERE id = $2`, linked.kpi, linked.task); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO reviews (id, tenant_id, task_id, division_id, submission_no, assignee_id, submitted_by, submitted_at, reviewer_pool, status)
			VALUES ($1, $2, $3, $4, 1, $5, $5, $6, 'assigned_reviewers', 'pending')`, withKpi, f.tenant, linked.task, div, staff, base); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO review_reviewers (tenant_id, review_id, user_id) VALUES ($1, $2, $3)`, f.tenant, withKpi, mgr); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `UPDATE reviews SET status = 'approved', decided_by = $2, decided_at = $3 WHERE id = $1`, withKpi, mgr, base.Add(time.Hour))
		return err
	})

	q := url.Values{"status": {"decided"}, "division_id": {div.String()}}
	w := do(h, req(http.MethodGet, "/api/v1/me/reviews?"+q.Encode(), f.login(t, mgr), ""))
	if w.Code != http.StatusOK {
		t.Fatalf("decided = %d %s", w.Code, w.Body)
	}
	var pg struct {
		Items []struct {
			ID        string `json:"id"`
			Reviewers []struct {
				ID string `json:"id"`
			} `json:"reviewers"`
			Task struct {
				Title   string `json:"title"`
				Context struct {
					DivisionName  string  `json:"division_name"`
					KpiName       *string `json:"kpi_name"`
					ObjectiveName *string `json:"objective_name"`
					ProjectName   *string `json:"project_name"`
				} `json:"context"`
			} `json:"task"`
		} `json:"items"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &pg); err != nil {
		t.Fatal(err)
	}
	if len(pg.Items) != 2 || pg.Items[0].ID != withKpi.String() {
		t.Fatalf("decided items = %s", w.Body)
	}
	got, plain := pg.Items[0], pg.Items[1].Task.Context
	c := got.Task.Context
	if c.DivisionName != "Ops" || c.KpiName == nil || *c.KpiName != "K" || c.ObjectiveName == nil || *c.ObjectiveName != "O" || c.ProjectName != nil {
		t.Fatalf("kpi task context = %+v", c)
	}
	if len(got.Reviewers) != 1 || got.Reviewers[0].ID != mgr.String() || got.Task.Title != "Secret task" {
		t.Fatalf("kpi task reviewers/title = %+v", got)
	}
	if plain.KpiName != nil || plain.ObjectiveName != nil || plain.ProjectName == nil || *plain.ProjectName != "P" {
		t.Fatalf("project task context = %+v", plain)
	}
}
