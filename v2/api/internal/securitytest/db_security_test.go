package securitytest

import (
	"context"
	"errors"
	"slices"
	"strings"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/palemo/palemo/v2/api/internal/platform/db"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/testdb"
)

// rlsExempt lists tables that deliberately have no RLS (PLAN K2′, §2c).
// Adding to this list needs a security review.
var rlsExempt = map[string]string{
	"sessions":          "looked up by token hash before the tenant is known",
	"schema_migrations": "golang-migrate bookkeeping, no tenant data",
}

// (a) The runtime role cannot bypass RLS and owns nothing.
func TestRuntimeRoleIsUnprivileged(t *testing.T) {
	t.Parallel()
	d := testdb.New(t)
	ctx := t.Context()

	var user string
	var super, bypass, createRole, createDB bool
	err := d.App.QueryRow(ctx, `
		SELECT current_user, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb
		FROM pg_catalog.pg_roles WHERE rolname = current_user`).Scan(&user, &super, &bypass, &createRole, &createDB)
	if err != nil {
		t.Fatal(err)
	}
	if super || bypass || createRole || createDB {
		t.Fatalf("runtime role %s: super=%v bypassrls=%v createrole=%v createdb=%v; want all false", user, super, bypass, createRole, createDB)
	}

	var ownedRels, ownedSchemas int
	var ownsDB bool
	err = d.App.QueryRow(ctx, `
		SELECT
		  (SELECT count(*) FROM pg_catalog.pg_class c
		     JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
		    WHERE n.nspname = 'public' AND c.relowner = r.oid),
		  (SELECT count(*) FROM pg_catalog.pg_namespace n WHERE n.nspname = 'public' AND n.nspowner = r.oid),
		  (SELECT datdba = r.oid FROM pg_catalog.pg_database WHERE datname = current_database())
		FROM pg_catalog.pg_roles r WHERE r.rolname = current_user`).Scan(&ownedRels, &ownedSchemas, &ownsDB)
	if err != nil {
		t.Fatal(err)
	}
	if ownedRels != 0 || ownedSchemas != 0 || ownsDB {
		t.Fatalf("runtime role owns objects: relations=%d schemas=%d database=%v (owners bypass non-forced RLS)", ownedRels, ownedSchemas, ownsDB)
	}

	// No DDL in public.
	_, err = d.App.Exec(ctx, `CREATE TABLE public.should_not_exist (id int)`)
	wantSQLState(t, err, "42501")

	// The SECURITY DEFINER dev login lookup (cross-tenant email oracle) is
	// not executable after migrations; only the dev seed grants it.
	_, err = d.App.Exec(ctx, `SELECT * FROM auth_dev_login_lookup('admin@example.test')`)
	wantSQLState(t, err, "42501")
}

// (b) RLS catalog rule (PLAN §2c): every table in schema public with a
// tenant_id column has relrowsecurity AND relforcerowsecurity AND at least one
// policy; the only exemptions are rlsExempt. The tenants table (no tenant_id;
// its policy is on id) is held to the same rule.
func TestEveryTenantTableHasForcedRLS(t *testing.T) {
	t.Parallel()
	d := testdb.New(t)

	rows, err := d.App.Query(t.Context(), `
		SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity,
		       EXISTS (SELECT 1 FROM pg_catalog.pg_policy p WHERE p.polrelid = c.oid)
		FROM pg_catalog.pg_class c
		JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
		WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
		  AND (c.relname = 'tenants' OR EXISTS (
		        SELECT 1 FROM pg_catalog.pg_attribute a
		        WHERE a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped))
		ORDER BY c.relname`)
	if err != nil {
		t.Fatal(err)
	}
	type rel struct {
		name                   string
		enabled, forced, polic bool
	}
	rels, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (rel, error) {
		var x rel
		return x, r.Scan(&x.name, &x.enabled, &x.forced, &x.polic)
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(rels) < 10 {
		t.Fatalf("found only %d tenant tables; catalog query is wrong or migrations missing", len(rels))
	}
	for _, r := range rels {
		if _, ok := rlsExempt[r.name]; ok {
			continue
		}
		if !r.enabled || !r.forced || !r.polic {
			t.Errorf("table %s: rls enabled=%v forced=%v has_policy=%v; want all true", r.name, r.enabled, r.forced, r.polic)
		}
	}
}

// ownerOnlyPolicies are reviewed policies that do not filter by tenant. They
// apply only to the owner role (never palemo_app) and are read/purge only.
// Adding to this list needs a security review.
var ownerOnlyPolicies = map[string]string{
	"tenants.owner_definer_lookup":                "SECURITY DEFINER tenant lookup before the tenant is known (Ecopa org id)",
	"users.owner_definer_lookup":                  "SECURITY DEFINER user lookup before the tenant is known (dev login, Ecopa sub)",
	"idempotency_keys.owner_purge_expired_select": "cleanup job deletes expired keys across tenants",
	"idempotency_keys.owner_purge_expired_delete": "cleanup job deletes expired keys across tenants",
	"knowledge_items.owner_definer_search":        "SECURITY DEFINER knowledge_search_ids (000012): GIN search under RLS; filters tenant_id = app_current_tenant_id() explicitly, returns ids only",
	"tasks.owner_definer_search":                  "SECURITY DEFINER task_search_ids (000014): title GIN search under RLS; filters tenant_id = app_current_tenant_id() explicitly, returns ids only (capped)",
}

// (b2) The policies themselves filter by tenant: every tenant table has a
// permissive policy for palemo_app whose USING and WITH CHECK reference
// app_current_tenant_id() (app.tenant_id), and every permissive policy that
// applies to palemo_app/PUBLIC does so too (permissive policies are OR-ed,
// so a single USING (true) would open the table). Owner-only exceptions are
// listed in ownerOnlyPolicies.
func TestRLSPoliciesFilterByTenant(t *testing.T) {
	t.Parallel()
	d := testdb.New(t)

	rows, err := d.App.Query(t.Context(), `
		SELECT p.tablename, p.policyname, p.permissive, p.roles::text[], p.cmd,
		       coalesce(p.qual, ''), coalesce(p.with_check, '')
		FROM pg_catalog.pg_policies p
		WHERE p.schemaname = 'public'
		ORDER BY 1, 2`)
	if err != nil {
		t.Fatal(err)
	}
	type pol struct {
		table, name, permissive, cmd, qual, check string
		roles                                     []string
	}
	pols, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (pol, error) {
		var x pol
		return x, r.Scan(&x.table, &x.name, &x.permissive, &x.roles, &x.cmd, &x.qual, &x.check)
	})
	if err != nil {
		t.Fatal(err)
	}
	refsTenant := func(expr string) bool {
		return strings.Contains(expr, "app_current_tenant_id()") || strings.Contains(expr, "'app.tenant_id'")
	}
	appliesToApp := func(roles []string) bool {
		return slices.Contains(roles, "public") || slices.Contains(roles, "palemo_app")
	}
	covered := map[string]bool{}
	for _, p := range pols {
		key := p.table + "." + p.name
		if !appliesToApp(p.roles) {
			if _, ok := ownerOnlyPolicies[key]; !ok {
				t.Errorf("policy %s (roles %v, %s USING %q) does not filter by tenant and is not in ownerOnlyPolicies", key, p.roles, p.cmd, p.qual)
			}
			if p.cmd != "SELECT" && p.cmd != "DELETE" {
				t.Errorf("owner-only policy %s is %s; only SELECT/DELETE are reviewed", key, p.cmd)
			}
			continue
		}
		if p.permissive != "PERMISSIVE" {
			continue // restrictive policies can only narrow access
		}
		usingOK := p.cmd == "INSERT" || refsTenant(p.qual)
		checkOK := p.cmd == "SELECT" || p.cmd == "DELETE" || refsTenant(p.check) || (p.check == "" && refsTenant(p.qual))
		if !usingOK || !checkOK {
			t.Errorf("policy %s (%s, roles %v) USING %q WITH CHECK %q: both must reference app_current_tenant_id()", key, p.cmd, p.roles, p.qual, p.check)
			continue
		}
		if p.cmd == "ALL" {
			covered[p.table] = true
		}
	}
	for key := range ownerOnlyPolicies {
		found := false
		for _, p := range pols {
			found = found || p.table+"."+p.name == key
		}
		if !found {
			t.Errorf("ownerOnlyPolicies lists %s, which no longer exists: remove it", key)
		}
	}

	// Every RLS-checked table (see TestEveryTenantTableHasForcedRLS) has a
	// tenant-filtering ALL policy for the runtime role.
	tables, err := pgx.CollectRows(mustAppQuery(t, d, `
		SELECT c.relname FROM pg_catalog.pg_class c
		JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
		WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
		  AND (c.relname = 'tenants' OR EXISTS (
		        SELECT 1 FROM pg_catalog.pg_attribute a
		        WHERE a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped))`), pgx.RowTo[string])
	if err != nil {
		t.Fatal(err)
	}
	for _, tbl := range tables {
		if _, ok := rlsExempt[tbl]; ok {
			continue
		}
		if !covered[tbl] {
			t.Errorf("table %s has no permissive FOR ALL policy for palemo_app filtering by app_current_tenant_id()", tbl)
		}
	}
}

func mustAppQuery(t *testing.T, d *testdb.DB, sql string) pgx.Rows {
	t.Helper()
	rows, err := d.App.Query(t.Context(), sql)
	if err != nil {
		t.Fatalf("query: %v", err)
	}
	return rows
}

// fixture is two tenants, each with one user and one division.
type fixture struct {
	d                    *testdb.DB
	tenantA, tenantB     uuid.UUID
	userA, userB         uuid.UUID
	divisionA, divisionB uuid.UUID
}

func newFixture(t *testing.T) fixture {
	t.Helper()
	d := testdb.New(t)
	f := fixture{d: d}
	f.tenantA = d.SeedTenant(t, "Tenant A")
	f.tenantB = d.SeedTenant(t, "Tenant B")
	seed := func(tenant uuid.UUID, email string) (user, division uuid.UUID) {
		user, division = uuid.NewV7(), uuid.NewV7()
		d.Seed(t, tenant, func(tx pgx.Tx) error {
			ctx := context.Background()
			if _, err := tx.Exec(ctx, `INSERT INTO users (id, tenant_id, email, display_name, role) VALUES ($1, $2, $3, 'User', 'admin')`, user, tenant, email); err != nil {
				return err
			}
			_, err := tx.Exec(ctx, `INSERT INTO divisions (id, tenant_id, name) VALUES ($1, $2, 'Operations')`, division, tenant)
			return err
		})
		return user, division
	}
	f.userA, f.divisionA = seed(f.tenantA, "a@example.test")
	f.userB, f.divisionB = seed(f.tenantB, "b@example.test")
	return f
}

// (c) Cross-tenant isolation enforced by RLS even when a query forgets the
// tenant filter or passes the wrong tenant.
func TestCrossTenantIsolation(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	ctx := t.Context()

	// No tenant context at all: default deny.
	var n int
	if err := f.d.App.QueryRow(ctx, `SELECT count(*) FROM divisions`).Scan(&n); err != nil {
		t.Fatal(err)
	}
	if n != 0 {
		t.Fatalf("without app.tenant_id: %d divisions visible, want 0", n)
	}

	err := db.InTenantTx(ctx, f.d.App, f.tenantA, func(tx pgx.Tx) error {
		// Unfiltered read sees only tenant A.
		ids, err := pgx.CollectRows(mustQuery(ctx, t, tx, `SELECT tenant_id FROM divisions`), pgx.RowTo[uuid.UUID])
		if err != nil {
			return err
		}
		if len(ids) != 1 || ids[0] != f.tenantA {
			t.Errorf("unfiltered SELECT under tenant A returned tenants %v, want only [%s]", ids, f.tenantA)
		}
		for _, tbl := range []string{"tenants", "users"} {
			var c int
			if err := tx.QueryRow(ctx, `SELECT count(*) FROM `+tbl).Scan(&c); err != nil {
				return err
			}
			if c != 1 {
				t.Errorf("%s visible under tenant A: %d rows, want 1", tbl, c)
			}
		}

		// Generated sqlc query asked for B's row with B's tenant id: RLS still hides it.
		qs := q.New(tx)
		if _, err := qs.GetDivision(ctx, q.GetDivisionParams{TenantID: f.tenantB, ID: f.divisionB}); !errors.Is(err, pgx.ErrNoRows) {
			t.Errorf("GetDivision(tenant B) under tenant A: err = %v, want ErrNoRows", err)
		}
		if _, err := qs.GetDivision(ctx, q.GetDivisionParams{TenantID: f.tenantA, ID: f.divisionA}); err != nil {
			t.Errorf("GetDivision(own) err = %v", err)
		}

		// Update and delete of B's rows affect nothing.
		if tag := mustExec(ctx, t, tx, `UPDATE divisions SET name = 'pwned' WHERE id = $1`, f.divisionB); tag.RowsAffected() != 0 {
			t.Errorf("UPDATE of tenant B division affected %d rows", tag.RowsAffected())
		}
		if tag := mustExec(ctx, t, tx, `UPDATE tenants SET name = 'pwned' WHERE id = $1`, f.tenantB); tag.RowsAffected() != 0 {
			t.Errorf("UPDATE of tenant B affected %d rows", tag.RowsAffected())
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}

	// DELETE (on a table where the runtime role has DELETE): seed one
	// supervisor row in B, then try to delete it from A.
	f.d.Seed(t, f.tenantB, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `INSERT INTO division_supervisors (tenant_id, division_id, user_id, created_by) VALUES ($1, $2, $3, $3)`,
			f.tenantB, f.divisionB, f.userB)
		return err
	})
	err = db.InTenantTx(ctx, f.d.App, f.tenantA, func(tx pgx.Tx) error {
		if tag := mustExec(ctx, t, tx, `DELETE FROM division_supervisors`); tag.RowsAffected() != 0 {
			t.Errorf("unfiltered DELETE under tenant A removed %d of tenant B's rows", tag.RowsAffected())
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}

	// Insert with tenant_id = B under tenant A: rejected by WITH CHECK.
	err = db.InTenantTx(ctx, f.d.App, f.tenantA, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `INSERT INTO divisions (tenant_id, name) VALUES ($1, 'Smuggled')`, f.tenantB)
		return err
	})
	wantSQLState(t, err, "42501") // new row violates row-level security policy

	// B's data is unchanged (checked as B).
	err = db.InTenantTx(ctx, f.d.App, f.tenantB, func(tx pgx.Tx) error {
		var name string
		var sup int
		if err := tx.QueryRow(ctx, `SELECT name, (SELECT count(*) FROM division_supervisors) FROM divisions WHERE id = $1`, f.divisionB).Scan(&name, &sup); err != nil {
			return err
		}
		if name != "Operations" || sup != 1 {
			t.Errorf("tenant B data changed: division name %q, supervisors %d", name, sup)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}

// (d) Composite foreign keys reject references to another tenant's rows
// (FK checks bypass RLS, so this layer is required, PLAN K2′).
func TestCompositeFKRejectsCrossTenantParent(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	ctx := t.Context()

	cases := []struct {
		name, sql string
		args      []any
	}{
		{"task in A -> division of B", `INSERT INTO tasks (tenant_id, division_id, title, created_by) VALUES ($1, $2, 'T', $3)`,
			[]any{f.tenantA, f.divisionB, f.userA}},
		{"task in A -> assignee of B", `INSERT INTO tasks (tenant_id, division_id, title, created_by, assignee_id) VALUES ($1, $2, 'T', $3, $4)`,
			[]any{f.tenantA, f.divisionA, f.userA, f.userB}},
		{"supervisor in A -> user of B", `INSERT INTO division_supervisors (tenant_id, division_id, user_id, created_by) VALUES ($1, $2, $3, $4)`,
			[]any{f.tenantA, f.divisionA, f.userB, f.userA}},
	}
	for _, tc := range cases {
		err := db.InTenantTx(ctx, f.d.App, f.tenantA, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, tc.sql, tc.args...)
			return err
		})
		if pe := pgErr(err); pe == nil || pe.Code != "23503" {
			t.Errorf("%s: err = %v, want foreign_key_violation (23503)", tc.name, err)
		}
	}
}

// (e) A task belongs to at most one parent: CHECK num_nonnulls(kpi_id, project_id) <= 1.
func TestTaskSingleParentCheck(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	ctx := t.Context()

	insert := func(kpi, project *uuid.UUID) error {
		return db.InTenantTx(ctx, f.d.App, f.tenantA, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, `INSERT INTO tasks (tenant_id, division_id, title, created_by, kpi_id, project_id) VALUES ($1, $2, 'T', $3, $4, $5)`,
				f.tenantA, f.divisionA, f.userA, kpi, project)
			return err
		})
	}
	k, p := uuid.NewV7(), uuid.NewV7()
	// Both set: the CHECK fires (CHECKs run before the deferred FK triggers).
	if pe := pgErr(insert(&k, &p)); pe == nil || pe.Code != "23514" {
		t.Fatalf("kpi_id and project_id both set: err = %v, want check_violation (23514)", pe)
	}
	// Control: one parent passes the CHECK and only fails the FK (unknown id).
	if pe := pgErr(insert(&k, nil)); pe == nil || pe.Code != "23503" {
		t.Fatalf("only kpi_id set (unknown): err = %v, want foreign_key_violation (23503), not the CHECK", pe)
	}
	// Standalone task (no parent) is allowed.
	if err := insert(nil, nil); err != nil {
		t.Fatalf("standalone task: %v", err)
	}
}

// (f) audit_events is append-only for the runtime role.
func TestAuditEventsAppendOnly(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	ctx := t.Context()

	err := db.InTenantTx(ctx, f.d.App, f.tenantA, func(tx pgx.Tx) error {
		return q.New(tx).InsertAuditEvent(ctx, q.InsertAuditEventParams{
			TenantID: f.tenantA, ActorType: "user", ActorID: &f.userA,
			Action: "division.update", EntityType: "division", EntityID: &f.divisionA,
			After: []byte(`{"name":"Operations"}`),
		})
	})
	if err != nil {
		t.Fatalf("insert audit event: %v", err)
	}
	for _, stmt := range []string{
		`UPDATE audit_events SET action = 'tampered'`,
		`DELETE FROM audit_events`,
		`TRUNCATE audit_events`,
	} {
		err := db.InTenantTx(ctx, f.d.App, f.tenantA, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, stmt)
			return err
		})
		wantSQLState(t, err, "42501")
	}
}

// (g) InTenantTx sets app.tenant_id transaction-locally: after the tx the
// same pooled connection sees no tenant and RLS denies everything.
func TestTenantSettingDoesNotLeakAcrossPooledConnection(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	ctx := t.Context()

	cfg, err := pgxpool.ParseConfig(f.d.AppURL())
	if err != nil {
		t.Fatal(err)
	}
	cfg.MaxConns = 1 // force reuse of the same physical connection
	single, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(single.Close)

	err = db.InTenantTx(ctx, single, f.tenantA, func(tx pgx.Tx) error {
		var c int
		if err := tx.QueryRow(ctx, `SELECT count(*) FROM divisions`).Scan(&c); err != nil {
			return err
		}
		if c != 1 {
			t.Errorf("inside tenant tx: %d divisions, want 1", c)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	var setting *string
	var c int
	if err := single.QueryRow(ctx, `SELECT current_setting('app.tenant_id', true), (SELECT count(*) FROM divisions)`).Scan(&setting, &c); err != nil {
		t.Fatal(err)
	}
	if (setting != nil && *setting != "") || c != 0 {
		t.Fatalf("after tenant tx on the same connection: app.tenant_id=%v divisions visible=%d; want unset and 0", deref(setting), c)
	}
}

// ---- helpers ---------------------------------------------------------------

func mustQuery(ctx context.Context, t *testing.T, tx pgx.Tx, sql string, args ...any) pgx.Rows {
	t.Helper()
	rows, err := tx.Query(ctx, sql, args...)
	if err != nil {
		t.Fatalf("query %q: %v", sql, err)
	}
	return rows
}

func mustExec(ctx context.Context, t *testing.T, tx pgx.Tx, sql string, args ...any) pgconn.CommandTag {
	t.Helper()
	tag, err := tx.Exec(ctx, sql, args...)
	if err != nil {
		t.Fatalf("exec %q: %v", sql, err)
	}
	return tag
}

func pgErr(err error) *pgconn.PgError {
	if pe, ok := errors.AsType[*pgconn.PgError](err); ok {
		return pe
	}
	return nil
}

func wantSQLState(t *testing.T, err error, code string) {
	t.Helper()
	if pe := pgErr(err); pe == nil || pe.Code != code {
		t.Errorf("err = %v, want SQLSTATE %s", err, code)
	}
}

func deref(s *string) string {
	if s == nil {
		return "<null>"
	}
	return *s
}
