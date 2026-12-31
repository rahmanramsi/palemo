package server_test

import (
	"bytes"
	"cmp"
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/json/v2"
	"fmt"
	"io"
	"log/slog"
	"maps"
	"net/http"
	"net/http/httptest"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/api/handlers"
	"github.com/palemo/palemo/api/internal/authz"
	dt "github.com/palemo/palemo/api/internal/docx/docxtest"
	ecopaconfig "github.com/palemo/palemo/api/internal/ecopa/config"
	"github.com/palemo/palemo/api/internal/ecopa/ecopatest"
	"github.com/palemo/palemo/api/internal/ecopa/oidcrp"
	"github.com/palemo/palemo/api/internal/ecopa/reconcile"
	"github.com/palemo/palemo/api/internal/platform/config"
	"github.com/palemo/palemo/api/internal/platform/httpx"
	"github.com/palemo/palemo/api/internal/platform/jobs"
	"github.com/palemo/palemo/api/internal/platform/secretbox"
	"github.com/palemo/palemo/api/internal/realtime"
	"github.com/palemo/palemo/api/internal/server"
)

const mxXLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

const mxOrigin = "http://palemo.example.test"

var mxZone = time.FixedZone("WIB", 7*3600)

var mxActorNames = []string{"staff", "supervisor", "manager", "admin", "staff of B", "supervisor of B", "platform admin",
	"foreign staff", "foreign manager", "foreign admin"}

const mxInDivision = 4

type mxActor struct {
	name         string
	cookie       string
	tenant, user uuid.UUID
}

type mxSet struct {
	dsSet
	team, thread, writtenVersion uuid.UUID
	picture                      string
}

type mxWorld struct {
	dsWorld
	tt                                       *testing.T
	actors                                   map[string]mxActor
	deactivated                              string
	foreign, foreignDiv, foreignTask         uuid.UUID
	taskOfB, mission                         uuid.UUID
	other, scored, shared, draft, auditEvent uuid.UUID
	sets                                     map[string]mxSet
	secretsOfA, secretsOfTenant              []string
}

func (m *mxWorld) test() *testing.T { return m.tt }

func jsonField(w *httptest.ResponseRecorder, name string) string {
	var b map[string]any
	if json.Unmarshal(w.Body.Bytes(), &b) != nil {
		return ""
	}
	s, _ := b[name].(string)
	return s
}

func newMatrixWorld(t *testing.T) *mxWorld {
	t.Helper()
	ctx := t.Context()
	base := dsNewWorld(t)
	f := base.f
	m := &mxWorld{dsWorld: *base, tt: t, sets: map[string]mxSet{}, actors: map[string]mxActor{}}

	key := make([]byte, 32)
	_, _ = rand.Read(key)
	keyring, err := secretbox.ParseKeyring("k1:" + base64.StdEncoding.EncodeToString(key))
	if err != nil {
		t.Fatal(err)
	}
	store := ecopaconfig.NewStore(f.db.App, keyring)
	for k, v := range map[string]string{ecopaconfig.KeyIntegrationStatus: "on", ecopaconfig.KeyRegistrationStatus: "active",
		ecopaconfig.KeyEcopaURL: ecopatest.New(t, ecopatest.Options{AppSlug: "palemo"}).URL, ecopaconfig.KeyAppSlug: "palemo",
		ecopaconfig.KeyRedirectURI: mxOrigin + oidcrp.CallbackPath} {
		if err := store.Set(ctx, nil, k, v); err != nil {
			t.Fatal(err)
		}
	}
	for _, k := range []string{ecopaconfig.KeyClientID, ecopaconfig.KeyClientSecret} {
		if err := store.SetSecret(ctx, nil, k, []byte(dsKey())); err != nil {
			t.Fatal(err)
		}
	}
	registry := jobs.NewRegistry()
	reconcile.Register(registry, reconcile.Deps{})
	client, err := jobs.Start(ctx, f.db.App, registry, jobs.Options{Run: false})
	if err != nil {
		t.Fatal(err)
	}
	d := f.deps()
	d.Logger = slog.New(slog.DiscardHandler)
	d.Config.PublicOrigin = mxOrigin
	d.Ecopa = &handlers.EcopaDeps{Config: store, Jobs: client, RP: oidcrp.New(oidcrp.Options{Config: store,
		PublicOrigin: mxOrigin, AllowInsecureHTTP: true, PKCE: config.PKCEAuto, Logger: d.Logger})}
	m.h = f.handler(t, handlers.New(d), server.Options{EcopaRoot: handlers.NewEcopaRoot(d),
		Stream: realtime.NewStream(realtime.NewHub(), f.sess, slog.New(slog.DiscardHandler))})

	platform := f.addUser(t, f.tenant, "mx-platform@example.test", "")
	f.exec(t, f.tenant, `UPDATE users SET platform_admin = true WHERE id = $1`, platform)
	m.foreign = f.db.SeedTenant(t, "Other")
	m.foreignDiv = f.dsDivision(t, m.foreign, "Alpha")
	foreignStaff := f.addUser(t, m.foreign, "mx-fstaff@example.test", "")
	f.addMember(t, m.foreign, m.foreignDiv, foreignStaff, "staff")
	foreignManager := f.addUser(t, m.foreign, "mx-fmanager@example.test", "manager")
	foreignAdmin := f.addUser(t, m.foreign, "mx-fadmin@example.test", "admin")
	m.foreignTask = uuid.NewV7()
	f.exec(t, m.foreign, `INSERT INTO tasks (id, tenant_id, division_id, title, created_by, number) VALUES ($1, $2, $3, 'F', $4, 1)`,
		m.foreignTask, m.foreign, m.foreignDiv, foreignStaff)
	m.taskOfB = uuid.NewV7()
	f.exec(t, f.tenant, `INSERT INTO tasks (id, tenant_id, division_id, title, created_by, number) VALUES ($1, $2, $3, 'B', $4, 1000001)`,
		m.taskOfB, f.tenant, m.divB, m.supB)
	users := []uuid.UUID{m.staffA, m.supA, m.mgr, f.admin, m.staffB, m.supB, platform, foreignStaff, foreignManager, foreignAdmin}
	for i, name := range mxActorNames {
		a := mxActor{name: name, tenant: f.tenant, user: users[i]}
		if strings.HasPrefix(name, "foreign") {
			a.tenant = m.foreign
		}
		a.cookie = f.loginIn(t, a.tenant, a.user)
		m.actors[name] = a
	}
	leaver := f.addUser(t, f.tenant, "mx-leaver@example.test", "admin")
	m.deactivated = f.login(t, leaver)
	if rw := do(m.h, req(http.MethodGet, "/api/v1/me", m.deactivated, "")); rw.Code != http.StatusOK {
		t.Fatalf("session before deactivation = %d %s", rw.Code, rw.Body)
	}
	f.exec(t, f.tenant, `UPDATE users SET deactivated_at = now() WHERE id = $1`, leaver)

	for _, name := range append([]string{"denied"}, mxActorNames...) {
		m.sets[name] = m.seedMatrixSet()
	}
	m.other = f.addUser(t, f.tenant, "mx-other@example.test", "")
	m.scored = m.newScoredPerson()
	m.shared = f.seedKnowledge(t, f.tenant, m.divA, f.admin, "Shared")
	f.exec(t, f.tenant, `UPDATE knowledge_items SET status = 'published', published_at = now() WHERE id = $1`, m.shared)
	f.shareKnowledge(t, f.tenant, m.shared, &m.divB, nil)
	m.draft = dsLocationID(t, do(m.h, dsIdem(http.MethodPost, "/api/v1/knowledge", m.adminC,
		`{"division_id":"`+m.divA.String()+`","kind":"note","title":"Draft","status":"draft"}`)), "create draft")
	f.exec(t, f.tenant, `UPDATE tasks SET title = 'mxsecret ' || number WHERE division_id = $1`, m.divA)
	f.exec(t, f.tenant, `UPDATE projects SET name = 'mxsecret ' || id WHERE division_id = $1`, m.divA)
	f.exec(t, f.tenant, `UPDATE objectives SET name = 'mxsecret ' || id WHERE division_id = $1`, m.divA)
	f.exec(t, f.tenant, `UPDATE kpis SET name = 'mxsecret ' || id WHERE division_id = $1`, m.divA)
	f.exec(t, f.tenant, `UPDATE knowledge_items SET title = 'mxsecret ' || id WHERE division_id = $1 AND id <> $2`, m.divA, m.shared)
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT (SELECT id FROM audit_events ORDER BY created_at, id LIMIT 1),
			(SELECT id FROM division_missions WHERE division_id = $1 ORDER BY position LIMIT 1)`, m.divA).Scan(&m.auditEvent, &m.mission)
	})
	m.collectSecrets()
	m.recordEveryChange()
	return m
}

func (m *mxWorld) seedMatrixSet() mxSet {
	t := m.tt
	t.Helper()
	s := mxSet{dsSet: m.seedSet(t), team: m.f.seedTeam(t, m.f.tenant, m.divA, "Team "+dsKey(), m.staffA)}
	item := "/api/v1/knowledge/" + s.written.String()
	added := do(m.h, addPicture(item, m.adminC, dsKey(), dt.PNG))
	mustStatus(t, added, http.StatusCreated)
	s.picture = jsonField(added, "name")
	save := func(body string) {
		mustStatus(t, do(m.h, putContent(item, m.adminC, m.ver("knowledge_items", s.written), body)), http.StatusOK)
	}
	save(pictureDoc(s.picture))
	mustStatus(t, do(m.h, m.idemMatch(http.MethodPost, item+"/document/versions", m.adminC, `{"name":"v1"}`, m.ver("knowledge_items", s.written))), http.StatusOK)
	versions := decodeOK[struct {
		Items []struct {
			ID uuid.UUID `json:"id"`
		} `json:"items"`
	}](t, do(m.h, req(http.MethodGet, item+"/document/versions", m.adminC, "")))
	s.writtenVersion = versions.Items[0].ID
	s.thread = dsID(t, do(m.h, passageComment(item, m.adminC, "see")), http.StatusCreated, "create thread")
	return s
}

func (m *mxWorld) newTask(assigned bool, status string) uuid.UUID {
	id := uuid.NewV7()
	var assignee *uuid.UUID
	if assigned {
		assignee = &m.staffA
	}
	m.f.exec(m.tt, m.f.tenant, `INSERT INTO tasks (id, tenant_id, division_id, title, assignee_id, status, completed_at, created_by, number)
		VALUES ($1, $2, $3, 'Fresh', $4, $5::text, CASE WHEN $5::text = 'done' THEN now() END, $6, (('x' || substr(md5(random()::text), 1, 13))::bit(52)::bigint + 1))`,
		id, m.f.tenant, m.divA, assignee, status, m.supA)
	return id
}

func (m *mxWorld) newPerson(role string) uuid.UUID {
	id := m.f.addUser(m.tt, m.f.tenant, dsKey()+"@example.test", "")
	if role != "" {
		m.f.addMember(m.tt, m.f.tenant, m.divA, id, role)
	}
	return id
}

func (m *mxWorld) newObjective(withKPI bool) (objective, kpi uuid.UUID) {
	objective = m.f.seedObjective(m.tt, m.f.tenant, m.divA, m.supA, m.year, "Fresh "+dsKey())
	if withKPI {
		kpi = m.f.seedKPI(m.tt, m.f.tenant, m.divA, objective, m.supA, nil)
	}
	return objective, kpi
}

func (m *mxWorld) newReview(state string) uuid.UUID {
	t := m.tt
	t.Helper()
	submitted := do(m.h, dsIdem(http.MethodPost, "/api/v1/tasks/"+m.newTask(true, "todo").String()+"/submit", m.staffAC, `{}`))
	detail := decodeOK[struct {
		Reviews []struct {
			ID uuid.UUID `json:"id"`
		} `json:"reviews"`
	}](t, submitted)
	id := detail.Reviews[0].ID
	if state == "approved" {
		mustStatus(t, do(m.h, dsIdem(http.MethodPost, "/api/v1/reviews/"+id.String()+"/decision", m.supAC, `{"decision":"approve"}`)), http.StatusOK)
	}
	return id
}

func (m *mxWorld) newScoredPerson() uuid.UUID {
	t, tenant := m.tt, m.f.tenant
	person, kpi := m.newPerson("staff"), uuid.NewV7()
	objective := m.f.seedObjective(t, tenant, m.divA, m.supA, m.year-1, "Last year "+dsKey())
	m.f.exec(t, tenant, `INSERT INTO kpis (id, tenant_id, division_id, objective_id, name, baseline, target, actual_source, frequency, aggregation, weight, created_by, created_at)
		VALUES ($1, $2, $3, $4, 'Yearly', 0, 100, 'checkins', 'yearly', 'latest', 100, $5, make_date($6, 1, 1))`, kpi, tenant, m.divA, objective, m.supA, m.year-1)
	m.f.exec(t, tenant, `INSERT INTO kpi_pics (tenant_id, kpi_id, user_id, position) VALUES ($1, $2, $3, 0)`, tenant, kpi, person)
	m.f.exec(t, tenant, `INSERT INTO kpi_checkins (tenant_id, kpi_id, period_start, value, created_by, updated_by) VALUES ($1, $2, make_date($3, 1, 1), 80, $4, $4)`,
		tenant, kpi, m.year-1, m.supA)
	return person
}

func (m *mxWorld) scoreBody(person uuid.UUID) string {
	year := strconv.Itoa(m.year - 1)
	score := decodeOK[struct {
		IfSet *struct {
			Calculation string `json:"calculation"`
		} `json:"if_set"`
	}](m.tt, do(m.h, req(http.MethodGet, "/api/v1/people/"+person.String()+"/score?year="+year, m.adminC, "")))
	if score.IfSet == nil {
		m.tt.Fatal("score of last year cannot be set")
	}
	return `{"year":` + year + `,"calculation":"` + score.IfSet.Calculation + `"}`
}

func (m *mxWorld) setScore(person uuid.UUID) {
	mustStatus(m.tt, do(m.h, dsIdem(http.MethodPost, "/api/v1/people/"+person.String()+"/score/set", m.adminC, m.scoreBody(person))), http.StatusOK)
}

func (m *mxWorld) runTimer(a mxActor) {
	task := m.sets["denied"].task
	switch a.name {
	case "platform admin":
		return
	case "staff of B", "supervisor of B":
		task = m.taskOfB
	}
	if a.tenant == m.foreign {
		task = m.foreignTask
	}
	m.f.exec(m.tt, a.tenant, `INSERT INTO time_entries (tenant_id, user_id, task_id, started_at) SELECT $1, $2, $3, now() - interval '1 minute'
		WHERE NOT EXISTS (SELECT 1 FROM time_entries WHERE user_id = $2 AND ended_at IS NULL)`, a.tenant, a.user, task)
}

func (m *mxWorld) workbook() []byte {
	rw := do(m.h, req(http.MethodGet, "/api/v1/divisions/"+m.divA.String()+"/exports/objectives?year="+strconv.Itoa(m.year), m.adminC, ""))
	mustStatus(m.tt, rw, http.StatusOK)
	return rw.Body.Bytes()
}

func (m *mxWorld) collectSecrets() {
	m.f.db.Seed(m.tt, m.f.tenant, func(tx pgx.Tx) error {
		ctx := context.Background()
		contents, err := tx.Query(ctx, `SELECT id::text FROM tasks WHERE division_id = $1
			UNION ALL SELECT id::text FROM projects WHERE division_id = $1
			UNION ALL SELECT id::text FROM objectives WHERE division_id = $1
			UNION ALL SELECT id::text FROM kpis WHERE division_id = $1
			UNION ALL SELECT id::text FROM knowledge_items WHERE division_id = $1 AND id <> $2
			UNION ALL SELECT id::text FROM reviews
			UNION ALL SELECT id::text FROM task_comments
			UNION ALL SELECT id::text FROM knowledge_document_comments
			UNION ALL SELECT id::text FROM kpi_checkins`, m.divA, m.shared)
		if err != nil {
			return err
		}
		if m.secretsOfA, err = pgx.CollectRows(contents, pgx.RowTo[string]); err != nil {
			return err
		}
		tenant, err := tx.Query(ctx, `SELECT id::text FROM users WHERE tenant_id = $1 UNION ALL SELECT id::text FROM divisions WHERE tenant_id = $1
			UNION ALL SELECT id::text FROM teams WHERE tenant_id = $1 UNION ALL SELECT id::text FROM tenants WHERE id = $1`, m.f.tenant)
		if err != nil {
			return err
		}
		m.secretsOfTenant, err = pgx.CollectRows(tenant, pgx.RowTo[string])
		return err
	})
	m.secretsOfA = append(m.secretsOfA, "mxsecret")
	m.secretsOfTenant = append(append(m.secretsOfTenant, "Acme", "@acme.test", m.shared.String()), m.secretsOfA...)
}

func (m *mxWorld) hiddenFrom(actor string) []string {
	switch actor {
	case "staff of B", "supervisor of B", "platform admin":
		return m.secretsOfA
	case "foreign staff", "foreign manager", "foreign admin":
		return m.secretsOfTenant
	}
	return nil
}

var mxChangesOnEveryRequest = []string{"sessions", "schema_migrations", "river_leader", "river_queue"}

func (m *mxWorld) recordEveryChange() {
	ctx := m.tt.Context()
	rows, err := m.f.db.Owner.Query(ctx, `SELECT tablename::text FROM pg_catalog.pg_tables WHERE schemaname = 'public' AND tablename <> ALL ($1) ORDER BY 1`, mxChangesOnEveryRequest)
	if err != nil {
		m.tt.Fatal(err)
	}
	tables, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil || len(tables) < 50 {
		m.tt.Fatalf("watched tables = %d (%v)", len(tables), err)
	}
	sql := []string{`CREATE SCHEMA mx`, `CREATE TABLE mx.changes (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, changed text NOT NULL)`,
		`CREATE FUNCTION mx.record_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
		BEGIN
			IF TG_OP <> 'UPDATE' OR OLD IS DISTINCT FROM NEW THEN
				INSERT INTO mx.changes (changed) VALUES (TG_TABLE_NAME);
			END IF;
			RETURN NULL;
		END $$`}
	for _, table := range tables {
		sql = append(sql, `CREATE TRIGGER zz_mx_record_change AFTER INSERT OR UPDATE OR DELETE ON public.`+table+` FOR EACH ROW EXECUTE FUNCTION mx.record_change()`)
	}
	if _, err := m.f.db.Owner.Exec(ctx, strings.Join(sql, ";")); err != nil {
		m.tt.Fatal(err)
	}
}

func (m *mxWorld) mark() int64 {
	var id int64
	if err := m.f.db.Owner.QueryRow(m.tt.Context(), `SELECT coalesce(max(id), 0) FROM mx.changes`).Scan(&id); err != nil {
		m.tt.Fatal(err)
	}
	return id
}

func (m *mxWorld) changedSince(mark int64) []string {
	rows, err := m.f.db.Owner.Query(m.tt.Context(), `SELECT DISTINCT changed FROM mx.changes WHERE id > $1 ORDER BY 1`, mark)
	if err != nil {
		m.tt.Fatal(err)
	}
	changed, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		m.tt.Fatal(err)
	}
	return changed
}

type mxRequest struct {
	*http.Request
	body []byte
}

func capture(t *testing.T, r *http.Request) mxRequest {
	t.Helper()
	if r.Body == nil {
		return mxRequest{Request: r}
	}
	b, err := io.ReadAll(r.Body)
	if err != nil {
		t.Fatal(err)
	}
	return mxRequest{Request: r, body: b}
}

func (r mxRequest) fresh(change func(h http.Header)) *http.Request {
	c := r.Clone(context.Background())
	if r.body != nil {
		c.Body, c.ContentLength = io.NopCloser(bytes.NewReader(r.body)), int64(len(r.body))
	}
	if change != nil {
		change(c.Header)
	}
	return c
}

func (m *mxWorld) send(r *http.Request) *httptest.ResponseRecorder {
	if r.URL.Path != server.APIBasePath+"/stream" {
		return do(m.h, r)
	}
	ctx, cancel := context.WithTimeout(r.Context(), 100*time.Millisecond)
	defer cancel()
	return do(m.h, r.WithContext(ctx))
}

func opOf(row string) string {
	op, _, _ := strings.Cut(row, "#")
	return op
}

func mxOutcomes(t *testing.T, name, expect string) []string {
	t.Helper()
	cells := strings.Fields(expect)
	if len(cells) == mxInDivision {
		for len(cells) < len(mxActorNames) {
			cells = append(cells, "404")
		}
	}
	if len(cells) != len(mxActorNames) {
		t.Fatalf("row %s has %d outcomes, want %d or %d", name, len(cells), mxInDivision, len(mxActorNames))
	}
	return cells
}

func mxBuilder(name string, row mxRow, cases map[string]dsCase) (mxBuild, int) {
	c, scoped := cases[name]
	if row.build != nil {
		return row.build, max(row.phase, c.phase)
	}
	if !scoped {
		return nil, 0
	}
	return func(m *mxWorld, s mxSet, a mxActor) *http.Request { return c.build(&m.dsWorld, s.dsSet, a.cookie) }, max(row.phase, c.phase)
}

func TestStaticPermissionMatrixCatalog(t *testing.T) {
	t.Parallel()
	rows, cases := mxRows(), dsCases()
	covered := map[string]bool{}
	for name, row := range rows {
		op := opOf(name)
		if name == op {
			covered[op] = true
		}
		mxOutcomes(t, name, row.expect)
		if build, _ := mxBuilder(name, row, cases); build == nil {
			t.Errorf("row %s has no request builder", name)
		}
		if pol, ok := authz.Policies[op]; (!ok || pol.Auth != authz.AuthRequired) != (row.public != "") {
			t.Errorf("row %s: outcome without a session is %q, but the policy says sign-in required = %v", name, row.public, ok && pol.Auth == authz.AuthRequired)
		}
	}
	known := map[string]bool{}
	for _, op := range server.SpecOperations(t) {
		known[op.ID] = true
		if !covered[op.ID] {
			t.Errorf("operation %s (%s) has no row in mxRows: write the expected outcome for every actor", op.ID, op.Pattern)
		}
	}
	for name := range rows {
		if !known[opOf(name)] {
			t.Errorf("mxRows has %s, which is not in openapi.yaml", name)
		}
	}
}

var mxInternals = regexp.MustCompile(`SQLSTATE|pgx|pgconn|goroutine |\.go:\d|(?i)\b(select|insert into|update|delete from) [a-z_]+ (from|set|where|values)|relation "|violates |_(fkey|pkey|check|key)\b|palemo_(app|owner)|/Users/|/home/`)

func mxCheckHeaders(t *testing.T, label string, rw *httptest.ResponseRecorder) {
	t.Helper()
	h := rw.Header()
	if h.Get("X-Content-Type-Options") != "nosniff" || h.Get("Referrer-Policy") == "" || h.Get("Content-Security-Policy") == "" ||
		h.Get("Cross-Origin-Resource-Policy") != "same-origin" || h.Get("X-Request-Id") == "" {
		t.Errorf("%s: security headers missing: %v", label, h)
	}
	cache := h.Get("Cache-Control")
	contentAddressedPicture := rw.Code == http.StatusOK && strings.HasPrefix(cache, "private,") && strings.HasPrefix(h.Get("Content-Type"), "image/")
	if cache != "no-store" && !contentAddressedPicture {
		t.Errorf("%s: Cache-Control = %q, want no-store", label, cache)
	}
}

func (m *mxWorld) checkResponse(label string, rw *httptest.ResponseRecorder) {
	m.tt.Helper()
	mxCheckHeaders(m.tt, label, rw)
	if rw.Code < http.StatusBadRequest {
		return
	}
	if found := mxInternals.FindString(rw.Body.String()); found != "" {
		m.tt.Errorf("%s: the error shows internals (%q): %s", label, found, rw.Body)
	}
}

func (m *mxWorld) checkRefusal(label, want string, rw *httptest.ResponseRecorder) {
	m.tt.Helper()
	if strconv.Itoa(rw.Code) != want {
		m.tt.Errorf("%s = %d, want %s; body %s", label, rw.Code, want, clip(rw.Body.String()))
		return
	}
	m.checkResponse(label, rw)
	var p httpx.Problem
	if want == "404" && (json.Unmarshal(rw.Body.Bytes(), &p) != nil || p.Code != httpx.CodeNotFound) {
		m.tt.Errorf("%s: code %q, want %q", label, p.Code, httpx.CodeNotFound)
	}
}

func clip(s string) string {
	if len(s) > 400 {
		return s[:400] + "…"
	}
	return s
}

type mxCell struct {
	actor mxActor
	want  string
	r     mxRequest
}

type mxExemptions struct {
	mu                      sync.Mutex
	unaudited, writingReads map[string]string
}

func (e *mxExemptions) used(list map[string]string, op string) {
	e.mu.Lock()
	defer e.mu.Unlock()
	delete(list, op)
}

const mxShards = 4

func TestPermissionMatrix(t *testing.T) {
	t.Parallel()
	rows, cases := mxRows(), dsCases()
	ops := map[string]server.SpecOperation{}
	for _, op := range server.SpecOperations(t) {
		ops[op.ID] = op
	}
	names := slices.Collect(maps.Keys(rows))
	phase := func(name string) int { _, p := mxBuilder(name, rows[name], cases); return p }
	slices.SortFunc(names, func(a, b string) int { return cmp.Or(cmp.Compare(phase(a), phase(b)), strings.Compare(a, b)) })
	unused := &mxExemptions{unaudited: maps.Clone(mxUnaudited), writingReads: maps.Clone(mxReadsThatWrite)}

	t.Run("rows", func(t *testing.T) {
		for shard := range mxShards {
			t.Run(strconv.Itoa(shard), func(t *testing.T) {
				t.Parallel()
				m := newMatrixWorld(t)
				for i, name := range names {
					if i%mxShards != shard {
						continue
					}
					build, _ := mxBuilder(name, rows[name], cases)
					m.checkRow(name, rows[name], ops[opOf(name)], build, unused)
				}
			})
		}
	})
	for name := range unused.unaudited {
		t.Errorf("mxUnaudited lists %s, which writes an audit event or is no mutation: remove it", name)
	}
	for name := range unused.writingReads {
		t.Errorf("mxReadsThatWrite lists %s, which changed nothing: remove it", name)
	}
}

func (m *mxWorld) checkRow(name string, row mxRow, op server.SpecOperation, build mxBuild, unused *mxExemptions) {
	t := m.tt
	t.Helper()
	var refused, allowed []mxCell
	for i, want := range mxOutcomes(t, name, row.expect) {
		cell := mxCell{actor: m.actors[mxActorNames[i]], want: want}
		if want == "ok" {
			allowed = append(allowed, cell)
			continue
		}
		cell.r = capture(t, build(m, m.sets["denied"], cell.actor))
		refused = append(refused, cell)
	}
	withoutSession := cmp.Or(row.public, "401")
	for who, cookie := range map[string]string{"anonymous": "", "deactivated": m.deactivated} {
		r := capture(t, build(m, m.sets["denied"], m.actors["staff"]))
		r.Request = r.fresh(func(h http.Header) {
			h.Del("Cookie")
			if cookie != "" {
				h.Set("Cookie", cookie)
			}
		})
		refused = append(refused, mxCell{actor: mxActor{name: who}, want: withoutSession, r: r})
	}
	before := m.mark()
	for _, c := range refused {
		rw := m.send(c.r.fresh(nil))
		label := name + " by " + c.actor.name
		if c.want == "ok" {
			m.checkSuccess(label, op, rw)
			continue
		}
		m.checkRefusal(label, c.want, rw)
	}
	_, signInStartsHere := mxReadsThatWrite[op.ID]
	if changed := m.changedSince(before); len(changed) > 0 && !signInStartsHere {
		t.Errorf("%s: refused requests changed %v", name, changed)
	}
	for _, c := range allowed {
		m.runAllowed(name, op, build, c.actor, unused)
	}
}

func (m *mxWorld) checkSuccess(label string, op server.SpecOperation, rw *httptest.ResponseRecorder) bool {
	m.tt.Helper()
	if !slices.Contains(op.Success, rw.Code) {
		m.tt.Errorf("%s = %d, want one of %v; body %s", label, rw.Code, op.Success, clip(rw.Body.String()))
		return false
	}
	m.checkResponse(label, rw)
	return true
}

func (m *mxWorld) runAllowed(name string, op server.SpecOperation, build mxBuild, a mxActor, unused *mxExemptions) {
	t := m.tt
	t.Helper()
	label := name + " by " + a.name
	r := capture(t, build(m, m.sets[a.name], a))
	before := m.mark()
	m.checkPreconditions(label, op, r)
	if changed := m.changedSince(before); len(changed) > 0 {
		t.Errorf("%s: requests without valid headers changed %v", label, changed)
	}
	rw := m.send(r.fresh(nil))
	if !m.checkSuccess(label, op, rw) {
		return
	}
	for _, secret := range m.hiddenFrom(a.name) {
		if strings.Contains(rw.Body.String(), secret) {
			t.Errorf("%s: the answer shows %s, which this actor may not read", label, secret)
		}
	}
	after := m.mark()
	if r.Method == http.MethodGet {
		if changed := m.changedSince(before); len(changed) > 0 {
			if _, known := mxReadsThatWrite[op.ID]; !known {
				t.Errorf("%s: a read changed %v", label, changed)
			}
			unused.used(unused.writingReads, op.ID)
		}
		return
	}
	switch audited, reason := m.auditedBy(a, rw.Header().Get("X-Request-Id")), mxUnaudited[op.ID]; {
	case !audited && reason == "":
		t.Errorf("%s: no audit event with this actor and request id", label)
	case !audited:
		unused.used(unused.unaudited, op.ID)
	}
	if !op.IdempotencyKey {
		return
	}
	again := m.send(r.fresh(nil))
	if again.Code != rw.Code || !bytes.Equal(again.Body.Bytes(), rw.Body.Bytes()) {
		t.Errorf("%s: repeating the request = %d %s, want the first answer %d %s", label, again.Code, clip(again.Body.String()), rw.Code, clip(rw.Body.String()))
	}
	if changed := m.changedSince(after); len(changed) > 0 {
		t.Errorf("%s: repeating the request changed %v", label, changed)
	}
}

func (m *mxWorld) checkPreconditions(label string, op server.SpecOperation, r mxRequest) {
	m.tt.Helper()
	expect := func(what string, status int, change func(h http.Header)) {
		if rw := m.send(r.fresh(change)); rw.Code != status {
			m.tt.Errorf("%s %s = %d, want %d; body %s", label, what, rw.Code, status, clip(rw.Body.String()))
		}
	}
	if op.IdempotencyKey {
		expect("without Idempotency-Key", http.StatusBadRequest, func(h http.Header) { h.Del("Idempotency-Key") })
	}
	stale := func(h http.Header) {
		h.Set("If-Match", `"2000000"`)
		if op.IdempotencyKey {
			h.Set("Idempotency-Key", dsKey())
		}
	}
	if op.IfMatch {
		expect("without If-Match", http.StatusPreconditionRequired, func(h http.Header) { h.Del("If-Match") })
		expect("with a stale If-Match", http.StatusPreconditionFailed, stale)
	}
	if op.IfMatchOptional {
		expect("with a stale If-Match", http.StatusPreconditionFailed, stale)
	}
}

func (m *mxWorld) auditedBy(a mxActor, requestID string) bool {
	var n int
	m.f.db.Seed(m.tt, a.tenant, func(tx pgx.Tx) error {
		return tx.QueryRow(context.Background(), `SELECT (SELECT count(*) FROM audit_events WHERE tenant_id = $1 AND actor_id = $2 AND request_id = $3)
			+ (SELECT count(*) FROM platform_audit_events WHERE actor_id = $2 AND request_id = $3)`, a.tenant, a.user, requestID).Scan(&n)
	})
	return n > 0
}

func (r mxRequest) String() string { return fmt.Sprintf("%s %s", r.Method, r.URL) }
