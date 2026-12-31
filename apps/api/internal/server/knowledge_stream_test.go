package server_test

import (
	"context"
	"encoding/json/v2"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/realtime"
)

const quietTime = 250 * time.Millisecond

type knowledgeStream struct {
	*streamEnv
	clients map[string]*sseClient
	item    string
	id      uuid.UUID
}

func newKnowledgeStream(t *testing.T, status string) *knowledgeStream {
	t.Helper()
	e := newStreamEnv(t)
	other := e.f.db.SeedTenant(t, "Other")
	k := &knowledgeStream{streamEnv: e, clients: map[string]*sseClient{}}
	for name, cookie := range map[string]string{"author": e.aCookie, "colleague": e.cCookie, "other division": e.bCookie, "manager": e.mgrCookie,
		"admin": e.f.cookie, "other tenant": e.otherLogin(t, other, e.f.addUser(t, other, "admin@other.test", "admin"))} {
		k.clients[name], _ = e.open(t, cookie, "")
		k.clients[name].expect(t, "heartbeat")
	}
	rw := do(e.h, dsIdem(http.MethodPost, "/api/v1/knowledge", e.aCookie,
		`{"division_id":"`+e.divA.String()+`","kind":"sop","title":"Handbook","status":"`+status+`"}`))
	k.id = dsLocationID(t, rw, "create item")
	k.item = "/api/v1/knowledge/" + k.id.String()
	return k
}

func (k *knowledgeStream) reaches(t *testing.T, event, what string, readers ...string) {
	t.Helper()
	for _, name := range readers {
		k.clients[name].expect(t, event)
	}
	time.Sleep(quietTime)
	for name, c := range k.clients {
		extra := 0
		for len(c.events) > 0 {
			if ev := <-c.events; ev == event {
				extra++
			}
		}
		if extra > 0 && !slices.Contains(readers, name) {
			t.Errorf("%s: %s received %d %s", what, name, extra, event)
		}
	}
}

func (k *knowledgeStream) change(t *testing.T, cookie, body string) {
	t.Helper()
	version := decodeOK[contentDetail](t, do(k.h, req(http.MethodGet, k.item, cookie, ""))).Version
	mustStatus(t, do(k.h, ifMatchReq(http.MethodPatch, k.item, cookie, itoa(version), "", body)), http.StatusOK)
}

func TestKnowledgeSignalsReachOnlyReaders(t *testing.T) {
	t.Parallel()
	k := newKnowledgeStream(t, "draft")
	changed, comments := realtime.EventKnowledgeChanged, realtime.EventKnowledgeComments
	k.reaches(t, changed, "a new draft", "author")
	version := decodeOK[contentDetail](t, do(k.h, req(http.MethodGet, k.item, k.aCookie, ""))).Version
	mustStatus(t, do(k.h, autosaveContent(k.item, k.aCookie, itoa(version), markedText("private", "g1", "g2", "g3"))), http.StatusOK)
	k.reaches(t, changed, "a changed draft", "author")
	mustStatus(t, do(k.h, dsIdem(http.MethodPost, k.item+"/comments", k.aCookie, `{"group_id":"g1","anchor_text":"a","text":"b"}`)), http.StatusCreated)
	k.reaches(t, comments, "a comment on a draft", "author")

	division := []string{"author", "colleague", "manager", "admin"}
	everyone := append([]string{"other division"}, division...)
	k.change(t, k.aCookie, `{"status":"published"}`)
	k.reaches(t, changed, "publishing", division...)
	mustStatus(t, do(k.h, dsIdem(http.MethodPost, k.item+"/comments", k.aCookie, `{"group_id":"g2","anchor_text":"a","text":"b"}`)), http.StatusCreated)
	k.reaches(t, comments, "a comment", division...)

	k.change(t, k.aCookie, `{"shares":[{"type":"division","id":"`+k.divB.String()+`"}]}`)
	k.reaches(t, changed, "sharing with a division", everyone...)
	k.change(t, k.aCookie, `{"title":"Renamed"}`)
	k.reaches(t, changed, "a change of a shared item", everyone...)
	k.change(t, k.aCookie, `{"shares":[]}`)
	k.reaches(t, changed, "a removed share", everyone...)
	k.change(t, k.aCookie, `{"title":"Again"}`)
	k.reaches(t, changed, "a change after the share was removed", division...)

	divC := k.f.seedDivision(t, k.f.tenant, "C")
	team := k.f.seedTeam(t, k.f.tenant, divC, "Team C", k.staffB)
	k.change(t, k.aCookie, `{"shares":[{"type":"team","id":"`+team.String()+`"}]}`)
	k.reaches(t, changed, "sharing with a team", everyone...)
	mustStatus(t, do(k.h, dsIdem(http.MethodPost, k.item+"/comments", k.aCookie, `{"group_id":"g3","anchor_text":"a","text":"b"}`)), http.StatusCreated)
	k.reaches(t, comments, "a comment on an item of a team", everyone...)
	k.f.exec(t, k.f.tenant, `DELETE FROM team_members WHERE team_id = $1`, team)
	k.clients["other division"].expect(t, realtime.EventResync)
	k.change(t, k.aCookie, `{"title":"Without the team"}`)
	k.reaches(t, changed, "a change after leaving the team", division...)

	version = decodeOK[contentDetail](t, do(k.h, req(http.MethodGet, k.item, k.aCookie, ""))).Version
	mustStatus(t, do(k.h, ifMatchReq(http.MethodDelete, k.item, k.aCookie, itoa(version), "", "")), http.StatusNoContent)
	k.reaches(t, changed, "deleting", division...)
}

func TestKnowledgeSignalsFollowTheTransaction(t *testing.T) {
	t.Parallel()
	k := newKnowledgeStream(t, "published")
	k.reaches(t, realtime.EventKnowledgeChanged, "a new item", "author", "colleague", "manager", "admin")
	tx, err := k.f.db.Owner.Begin(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	for _, sql := range []string{`SELECT set_config('app.tenant_id', '` + k.f.tenant.String() + `', true)`,
		`UPDATE knowledge_items SET title = 'x', version = version + 1`,
		`INSERT INTO knowledge_document_comments (tenant_id, item_id, group_id, author_id, body) SELECT tenant_id, id, 'g', author_id, 'x' FROM knowledge_items`,
		`SET CONSTRAINTS ALL IMMEDIATE`} {
		if _, err := tx.Exec(t.Context(), sql); err != nil {
			t.Fatal(err)
		}
	}
	if err := tx.Rollback(t.Context()); err != nil {
		t.Fatal(err)
	}
	k.reaches(t, realtime.EventKnowledgeChanged, "a rolled back change")
	k.reaches(t, realtime.EventKnowledgeComments, "a rolled back comment")

	version := decodeOK[contentDetail](t, do(k.h, req(http.MethodGet, k.item, k.aCookie, ""))).Version
	mustStatus(t, do(k.h, autosaveContent(k.item, k.aCookie, itoa(version), richText("same"))), http.StatusOK)
	k.reaches(t, realtime.EventKnowledgeChanged, "an autosave", "author", "colleague", "manager", "admin")
	mustStatus(t, do(k.h, autosaveContent(k.item, k.aCookie, itoa(version+1), richText("same"))), http.StatusOK)
	k.reaches(t, realtime.EventKnowledgeChanged, "an unchanged autosave")
	stale := do(k.h, autosaveContent(k.item, k.aCookie, itoa(version), richText("late")))
	mustStatus(t, stale, http.StatusPreconditionFailed)
	k.reaches(t, realtime.EventKnowledgeChanged, "a refused autosave")
}

func TestKnowledgeSignalsStaySmallForALargeTeam(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f, id := e.f, uuid.NewV7()
	const people = 1000
	team := f.seedTeam(t, f.tenant, e.divB, "Large")
	f.exec(t, f.tenant, `WITH u AS (INSERT INTO users (id, tenant_id, email, display_name)
		SELECT uuidv7(), $1, 'p' || n || '@example.test', 'P' FROM generate_series(1, $3::int) n RETURNING id)
		INSERT INTO division_members (tenant_id, division_id, user_id, role) SELECT $1, $2, id, 'staff' FROM u`, f.tenant, e.divB, people)
	f.exec(t, f.tenant, `INSERT INTO team_members (tenant_id, team_id, division_id, user_id)
		SELECT m.tenant_id, $1, m.division_id, m.user_id FROM division_members m JOIN users u ON u.id = m.user_id WHERE u.display_name = 'P'`, team)
	f.exec(t, f.tenant, `INSERT INTO knowledge_items (id, tenant_id, division_id, author_id, kind, title, status, published_at) VALUES ($1, $2, $3, $4, 'note', 'T', 'published', now())`,
		id, f.tenant, e.divA, e.staffA)
	f.shareKnowledge(t, f.tenant, id, nil, &team)

	conn, err := pgx.ConnectConfig(t.Context(), f.db.Owner.Config().ConnConfig.Copy())
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close(context.Background())
	if _, err := conn.Exec(t.Context(), `LISTEN palemo_events`); err != nil {
		t.Fatal(err)
	}
	f.exec(t, f.tenant, `UPDATE knowledge_items SET version = version + 1 WHERE id = $1`, id)
	users, signals := map[uuid.UUID]bool{}, 0
	for {
		ctx, cancel := context.WithTimeout(t.Context(), time.Second)
		n, err := conn.WaitForNotification(ctx)
		cancel()
		if err != nil {
			break
		}
		var p struct {
			Kind  string      `json:"k"`
			Users []uuid.UUID `json:"u"`
		}
		if err := json.Unmarshal([]byte(n.Payload), &p); err != nil {
			t.Fatal(err)
		}
		if p.Kind != "knowledge" {
			continue
		}
		if signals++; len(n.Payload) >= 8000 || strings.Contains(n.Payload, "Large") {
			t.Errorf("payload of %d bytes", len(n.Payload))
		}
		if _, err := realtime.ParseSignal(n.Payload); err != nil {
			t.Errorf("payload is not a signal: %.200s", n.Payload)
		}
		for _, u := range p.Users {
			users[u] = true
		}
	}
	if len(users) != people+1 || signals > 20 {
		t.Fatalf("%d of %d people in %d signals", len(users), people+1, signals)
	}
}
