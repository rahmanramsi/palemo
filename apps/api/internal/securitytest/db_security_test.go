package securitytest

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/palemo/palemo/api/internal/platform/db"
	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/platform/testdb"
)

var rlsExemptTablesRequiringSecurityReview = map[string]string{
	"sessions":          "looked up by token hash before the tenant is known",
	"schema_migrations": "golang-migrate bookkeeping, no tenant data",
}

const (
	sqlStateInsufficientPrivilege = "42501"
	sqlStateForeignKeyViolation   = "23503"
	sqlStateCheckViolation        = "23514"
	sqlStateUndefinedFunction     = "42883"
)

const crossTenantEmailOracleInstalledOnlyByDevSeed = `SELECT * FROM auth_dev_login_lookup('admin@example.test')`

func TestRuntimeRoleIsUnprivilegedAndMigrationsHaveNoDevLogin(t *testing.T) {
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

	_, err = d.App.Exec(ctx, `CREATE TABLE public.should_not_exist (id int)`)
	wantSQLState(t, err, sqlStateInsufficientPrivilege)

	_, err = d.App.Exec(ctx, crossTenantEmailOracleInstalledOnlyByDevSeed)
	wantSQLState(t, err, sqlStateUndefinedFunction)
	var devLoginFunctions int
	if err := d.App.QueryRow(ctx, `SELECT count(*) FROM pg_catalog.pg_proc WHERE proname LIKE '%dev_login%'`).Scan(&devLoginFunctions); err != nil {
		t.Fatal(err)
	}
	if devLoginFunctions != 0 {
		t.Fatalf("migrations create %d dev login function(s), want 0", devLoginFunctions)
	}
}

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
	if !slices.ContainsFunc(rels, func(r rel) bool { return r.name == "division_members" }) {
		t.Errorf("division_members not found among tenant tables")
	}
	for _, r := range rels {
		if _, ok := rlsExemptTablesRequiringSecurityReview[r.name]; ok {
			continue
		}
		if !r.enabled || !r.forced || !r.polic {
			t.Errorf("table %s: rls enabled=%v forced=%v has_policy=%v; want all true", r.name, r.enabled, r.forced, r.polic)
		}
	}
}

var ownerOnlyPolicies = map[string]string{
	"tenants.owner_definer_lookup":                "SECURITY DEFINER tenant lookup before the tenant is known (Ecopa org id)",
	"users.owner_definer_lookup":                  "SECURITY DEFINER user lookup before the tenant is known (Ecopa sub; dev login where internal/auth/devlogindb is installed)",
	"idempotency_keys.owner_purge_expired_select": "cleanup job deletes expired keys across tenants",
	"idempotency_keys.owner_purge_expired_delete": "cleanup job deletes expired keys across tenants",
	"knowledge_items.owner_definer_search":        "SECURITY DEFINER knowledge_search_ids: GIN search under RLS; filters tenant_id = app_current_tenant_id() explicitly, returns ids only",
	"tasks.owner_definer_search":                  "SECURITY DEFINER task_search_ids: title GIN search under RLS; filters tenant_id = app_current_tenant_id() explicitly, returns ids only (capped)",
}

func TestEveryPermissiveAppPolicyFiltersByTenantBecausePermissivePoliciesAreORed(t *testing.T) {
	t.Parallel()
	for _, problem := range policyProblems(t, testdb.New(t)) {
		t.Error(problem)
	}
}

func TestPolicyCheckCatchesOpenedPolicies(t *testing.T) {
	t.Parallel()
	d := testdb.New(t)
	for _, c := range []struct{ change, says string }{
		{`ALTER POLICY tenant_isolation ON reviews USING (tenant_id = app_current_tenant_id() OR tenant_id IS NOT NULL)`, "reviews.tenant_isolation"},
		{`ALTER POLICY tenant_isolation ON personal_scores WITH CHECK (tenant_id = app_current_tenant_id() OR true)`, "personal_scores.tenant_isolation"},
		{`ALTER POLICY tenant_isolation ON tenants USING (id = app_current_tenant_id() OR id IS NOT NULL)`, "tenants.tenant_isolation"},
		{`CREATE POLICY second ON work_pins USING (tenant_id <> app_current_tenant_id())`, "work_pins.second"},
	} {
		if _, err := d.Owner.Exec(t.Context(), c.change); err != nil {
			t.Fatal(err)
		}
		if got := policyProblems(t, d); !slices.ContainsFunc(got, func(p string) bool { return strings.Contains(p, "policy "+c.says+" ") }) {
			t.Errorf("%s is not reported; got %v", c.change, got)
		}
	}
}

func policyProblems(t *testing.T, d *testdb.DB) []string {
	t.Helper()
	var problems []string
	report := func(format string, args ...any) { problems = append(problems, fmt.Sprintf(format, args...)) }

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
	tenantFilter := func(table string) string {
		if table == "tenants" {
			return "(id = app_current_tenant_id())"
		}
		return "(tenant_id = app_current_tenant_id())"
	}
	appliesToApp := func(roles []string) bool {
		return slices.Contains(roles, "public") || slices.Contains(roles, "palemo_app")
	}
	covered := map[string]bool{}
	for _, p := range pols {
		key := p.table + "." + p.name
		if !appliesToApp(p.roles) {
			if _, ok := ownerOnlyPolicies[key]; !ok {
				report("policy %s (roles %v, %s USING %q) does not filter by tenant and is not in ownerOnlyPolicies", key, p.roles, p.cmd, p.qual)
			}
			if p.cmd != "SELECT" && p.cmd != "DELETE" {
				report("owner-only policy %s is %s; only SELECT/DELETE are reviewed", key, p.cmd)
			}
			continue
		}
		restrictivePolicyCanOnlyNarrowAccess := p.permissive != "PERMISSIVE"
		if restrictivePolicyCanOnlyNarrowAccess {
			continue
		}
		want := tenantFilter(p.table)
		usingOK := p.cmd == "INSERT" || p.qual == want
		checkOK := p.cmd == "SELECT" || p.cmd == "DELETE" || p.check == want || (p.check == "" && p.qual == want)
		if !usingOK || !checkOK {
			report("policy %s (%s, roles %v) USING %q WITH CHECK %q: both must be exactly %q", key, p.cmd, p.roles, p.qual, p.check, want)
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
			report("ownerOnlyPolicies lists %s, which no longer exists: remove it", key)
		}
	}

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
		if _, ok := rlsExemptTablesRequiringSecurityReview[tbl]; ok {
			continue
		}
		if !covered[tbl] {
			report("table %s has no permissive FOR ALL policy for palemo_app filtering by app_current_tenant_id()", tbl)
		}
	}
	return problems
}

func mustAppQuery(t *testing.T, d *testdb.DB, sql string) pgx.Rows {
	t.Helper()
	rows, err := d.App.Query(t.Context(), sql)
	if err != nil {
		t.Fatalf("query: %v", err)
	}
	return rows
}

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
			if _, err := tx.Exec(ctx, `INSERT INTO users (id, tenant_id, email, display_name, tenant_role) VALUES ($1, $2, $3, 'User', 'admin')`, user, tenant, email); err != nil {
				return err
			}
			_, err := tx.Exec(ctx, `INSERT INTO divisions (id, tenant_id, name, task_prefix) VALUES ($1, $2, 'Operations', 'OPE')`, division, tenant)
			return err
		})
		return user, division
	}
	f.userA, f.divisionA = seed(f.tenantA, "a@example.test")
	f.userB, f.divisionB = seed(f.tenantB, "b@example.test")
	return f
}

func TestRLSIsolatesTenantsEvenWhenQueryOmitsOrMisstatesTenantFilter(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	ctx := t.Context()

	var n int
	if err := f.d.App.QueryRow(ctx, `SELECT count(*) FROM divisions`).Scan(&n); err != nil {
		t.Fatal(err)
	}
	if n != 0 {
		t.Fatalf("without app.tenant_id: %d divisions visible, want 0", n)
	}

	err := db.InTenantTx(ctx, f.d.App, f.tenantA, func(tx pgx.Tx) error {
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

		qs := q.New(tx)
		if _, err := qs.GetDivision(ctx, q.GetDivisionParams{TenantID: f.tenantB, ID: f.divisionB}); !errors.Is(err, pgx.ErrNoRows) {
			t.Errorf("GetDivision(tenant B) under tenant A: err = %v, want ErrNoRows", err)
		}
		if _, err := qs.GetDivision(ctx, q.GetDivisionParams{TenantID: f.tenantA, ID: f.divisionA}); err != nil {
			t.Errorf("GetDivision(own) err = %v", err)
		}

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

	f.d.Seed(t, f.tenantB, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `INSERT INTO division_members (tenant_id, division_id, user_id, role, created_by) VALUES ($1, $2, $3, 'supervisor', $3)`,
			f.tenantB, f.divisionB, f.userB)
		return err
	})
	err = db.InTenantTx(ctx, f.d.App, f.tenantA, func(tx pgx.Tx) error {
		if tag := mustExec(ctx, t, tx, `DELETE FROM division_members`); tag.RowsAffected() != 0 {
			t.Errorf("unfiltered DELETE under tenant A removed %d of tenant B's rows", tag.RowsAffected())
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}

	err = db.InTenantTx(ctx, f.d.App, f.tenantA, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `INSERT INTO divisions (tenant_id, name, task_prefix) VALUES ($1, 'Smuggled', 'SMU')`, f.tenantB)
		return err
	})
	wantSQLState(t, err, sqlStateInsufficientPrivilege)

	err = db.InTenantTx(ctx, f.d.App, f.tenantB, func(tx pgx.Tx) error {
		var name string
		var sup int
		if err := tx.QueryRow(ctx, `SELECT name, (SELECT count(*) FROM division_members) FROM divisions WHERE id = $1`, f.divisionB).Scan(&name, &sup); err != nil {
			return err
		}
		if name != "Operations" || sup != 1 {
			t.Errorf("tenant B data changed: division name %q, members %d", name, sup)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}

func TestCompositeFKRejectsCrossTenantParentBecauseFKChecksBypassRLS(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	ctx := t.Context()

	cases := []struct {
		name, sql string
		args      []any
	}{
		{"task in A -> division of B", `INSERT INTO tasks (tenant_id, division_id, title, created_by, number) VALUES ($1, $2, 'T', $3, 1)`,
			[]any{f.tenantA, f.divisionB, f.userA}},
		{"task in A -> assignee of B", `INSERT INTO tasks (tenant_id, division_id, title, created_by, assignee_id, number) VALUES ($1, $2, 'T', $3, $4, 1)`,
			[]any{f.tenantA, f.divisionA, f.userA, f.userB}},
		{"member in A -> user of B", `INSERT INTO division_members (tenant_id, division_id, user_id, role, created_by) VALUES ($1, $2, $3, 'staff', $4)`,
			[]any{f.tenantA, f.divisionA, f.userB, f.userA}},
	}
	for _, tc := range cases {
		err := db.InTenantTx(ctx, f.d.App, f.tenantA, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, tc.sql, tc.args...)
			return err
		})
		if pe := pgErr(err); pe == nil || pe.Code != sqlStateForeignKeyViolation {
			t.Errorf("%s: err = %v, want foreign_key_violation (23503)", tc.name, err)
		}
	}
}

func TestTaskSingleParentCheck(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	ctx := t.Context()

	insert := func(kpi, project *uuid.UUID) error {
		return db.InTenantTx(ctx, f.d.App, f.tenantA, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, `INSERT INTO tasks (tenant_id, division_id, title, created_by, kpi_id, project_id, number) VALUES ($1, $2, 'T', $3, $4, $5, (('x' || substr(md5(random()::text), 1, 13))::bit(52)::bigint + 1))`,
				f.tenantA, f.divisionA, f.userA, kpi, project)
			return err
		})
	}
	k, p := uuid.NewV7(), uuid.NewV7()
	if pe := pgErr(insert(&k, &p)); pe == nil || pe.Code != sqlStateCheckViolation {
		t.Fatalf("kpi_id and project_id both set: err = %v, want check_violation (23514)", pe)
	}
	if pe := pgErr(insert(&k, nil)); pe == nil || pe.Code != sqlStateForeignKeyViolation {
		t.Fatalf("only kpi_id set (unknown): err = %v, want foreign_key_violation (23503), not the CHECK", pe)
	}
	if err := insert(nil, nil); err != nil {
		t.Fatalf("standalone task: %v", err)
	}
}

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
		wantSQLState(t, err, sqlStateInsufficientPrivilege)
	}
}

const onePhysicalConnectionForcesReuse = 1

func TestTenantSettingDoesNotLeakAcrossPooledConnection(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	ctx := t.Context()

	cfg, err := pgxpool.ParseConfig(f.d.AppURL())
	if err != nil {
		t.Fatal(err)
	}
	cfg.MaxConns = onePhysicalConnectionForcesReuse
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
