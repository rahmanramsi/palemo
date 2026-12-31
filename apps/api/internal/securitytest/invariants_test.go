package securitytest

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/platform/testdb"
)

const updateSnapshotEnv = "UPDATE_PRIVILEGE_SNAPSHOT"

func catalog(t *testing.T, sql string, args ...any) []string {
	t.Helper()
	rows, err := testdb.New(t).Owner.Query(t.Context(), sql, args...)
	if err != nil {
		t.Fatal(err)
	}
	out, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		t.Fatal(err)
	}
	return out
}

func wantExactly(t *testing.T, what string, got []string, reviewed map[string]string) {
	t.Helper()
	for _, name := range got {
		if reviewed[name] == "" {
			t.Errorf("%s %s has no reviewed reason: fix it, or add the reason here", what, name)
		}
	}
	for name := range reviewed {
		if !slices.Contains(got, name) {
			t.Errorf("%s %s is reviewed here but no longer exists: remove it", what, name)
		}
	}
}

const (
	beforeTenantIsKnown = "read before the tenant is known"
	acrossTenants       = "integration state of the whole installation, no tenant rows"
	riverOwned          = "job queue of River; arguments hold ids, the worker sets the tenant"
)

var tablesWithoutRLS = map[string]string{
	"sessions":                 beforeTenantIsKnown,
	"oidc_login_states":        beforeTenantIsKnown,
	"oidc_logout_tokens":       beforeTenantIsKnown,
	"oidc_pending_onboardings": beforeTenantIsKnown,
	"ecopa_config_integration": acrossTenants,
	"ecopa_integration_state":  acrossTenants,
	"ecopa_webhook_receipts":   acrossTenants,
	"platform_audit_events":    acrossTenants,
	"river_job":                riverOwned,
	"river_leader":             riverOwned,
	"river_notification":       riverOwned,
	"river_queue":              riverOwned,
}

func TestOnlyReviewedTablesHaveNoForcedRLS(t *testing.T) {
	t.Parallel()
	wantExactly(t, "table without forced RLS", catalog(t, `
		SELECT c.relname::text FROM pg_catalog.pg_class c
		WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p', 'f', 'm') AND c.relname <> 'schema_migrations'
		  AND NOT (c.relrowsecurity AND c.relforcerowsecurity AND EXISTS (SELECT 1 FROM pg_catalog.pg_policy p WHERE p.polrelid = c.oid))
		ORDER BY 1`), tablesWithoutRLS)
}

func TestApplicationRoleHoldsNoOtherRoleAndOwnsNothing(t *testing.T) {
	t.Parallel()
	if got := catalog(t, `
		SELECT 'member of ' || pg_catalog.pg_get_userbyid(roleid) FROM pg_catalog.pg_auth_members WHERE member = 'palemo_app'::regrole
		UNION ALL SELECT 'owns ' || oid::regclass FROM pg_catalog.pg_class WHERE relowner = 'palemo_app'::regrole
		UNION ALL SELECT 'owns ' || oid::regprocedure FROM pg_catalog.pg_proc WHERE proowner = 'palemo_app'::regrole
		UNION ALL SELECT 'may create in ' || nspname FROM pg_catalog.pg_namespace WHERE nspname !~ '^pg_' AND pg_catalog.has_schema_privilege('palemo_app', oid, 'CREATE')
		UNION ALL SELECT 'attribute ' || rolname FROM pg_catalog.pg_roles WHERE rolname = 'palemo_app' AND (rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolreplication)`); len(got) > 0 {
		t.Errorf("palemo_app: %v", got)
	}
}

const ecopaSignIn = "Ecopa sign-in and webhooks find the tenant or user before app.tenant_id can be set"

var reviewedDefinerFunctions = map[string]string{
	"auth_ecopa_user_refs_by_sub":          ecopaSignIn,
	"auth_provision_tenant_for_ecopa_org":  ecopaSignIn,
	"auth_tenant_id_by_ecopa_org":          ecopaSignIn,
	"audit_purge_expired":                  "deletes audit events past the retention of their tenant; the application role has no DELETE",
	"maint_list_tenants":                   "ids of tenants for periodic jobs",
	"maint_purge_expired_idempotency_keys": "deletes expired keys across tenants",
	"knowledge_search_ids":                 "GIN search under RLS; filters by the current tenant, returns ids",
	"task_search_ids":                      "GIN search under RLS; filters by the current tenant, returns ids",
}

func TestOnlyReviewedFunctionsRunWithOwnerRights(t *testing.T) {
	t.Parallel()
	wantExactly(t, "SECURITY DEFINER function", catalog(t, `
		SELECT proname::text FROM pg_catalog.pg_proc WHERE pronamespace = 'public'::regnamespace AND prosecdef ORDER BY 1`), reviewedDefinerFunctions)
	if unsafe := catalog(t, `
		SELECT p.oid::regprocedure::text FROM pg_catalog.pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.prosecdef
		  AND (p.proowner <> 'palemo_owner'::regrole OR NOT coalesce(p.proconfig::text, '') ~ 'search_path=[^}]*pg_temp"?')`); len(unsafe) > 0 {
		t.Errorf("SECURITY DEFINER without a fixed search_path that ends in pg_temp, or with another owner: %v", unsafe)
	}
}

func TestNothingIsGrantedToEveryone(t *testing.T) {
	t.Parallel()
	if got := catalog(t, `
		SELECT 'function ' || p.oid::regprocedure FROM pg_catalog.pg_proc p, LATERAL pg_catalog.aclexplode(coalesce(p.proacl, pg_catalog.acldefault('f', p.proowner))) a
		WHERE p.pronamespace = 'public'::regnamespace AND a.grantee = 0
		UNION ALL SELECT 'relation ' || c.oid::regclass FROM pg_catalog.pg_class c, LATERAL pg_catalog.aclexplode(c.relacl) a
		WHERE c.relnamespace = 'public'::regnamespace AND a.grantee = 0`); len(got) > 0 {
		t.Errorf("granted to PUBLIC: %v", got)
	}
	tx, err := testdb.New(t).Owner.Begin(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(t.Context()) }()
	var everyone, app bool
	if _, err := tx.Exec(t.Context(), `CREATE FUNCTION public.zz_new() RETURNS int LANGUAGE sql AS 'SELECT 1'`); err != nil {
		t.Fatal(err)
	}
	if err := tx.QueryRow(t.Context(), `SELECT EXISTS (SELECT 1 FROM pg_catalog.pg_proc p, LATERAL pg_catalog.aclexplode(coalesce(p.proacl, pg_catalog.acldefault('f', p.proowner))) a
		WHERE p.proname = 'zz_new' AND a.grantee = 0), pg_catalog.has_function_privilege('palemo_app', 'public.zz_new()', 'EXECUTE')`).Scan(&everyone, &app); err != nil {
		t.Fatal(err)
	}
	if everyone {
		t.Error("a new function is executable by PUBLIC: default privileges are gone")
	}
}

func TestPrivilegesMatchTheReviewedSnapshot(t *testing.T) {
	t.Parallel()
	got := catalog(t, `
		SELECT line FROM (
			SELECT 1 AS part, 'table ' || c.relname || ': ' || pg_catalog.pg_get_userbyid(a.grantee) || ' ' || string_agg(a.privilege_type, ' ' ORDER BY a.privilege_type) AS line
			FROM pg_catalog.pg_class c, LATERAL pg_catalog.aclexplode(c.relacl) a
			WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p', 'v', 'm', 'f') AND a.grantee NOT IN (0, c.relowner)
			GROUP BY c.relname, a.grantee
			UNION ALL
			SELECT 2, 'columns ' || c.relname || ': ' || pg_catalog.pg_get_userbyid(a.grantee) || ' ' || a.privilege_type || ' ' || string_agg(att.attname::text, ' ' ORDER BY att.attname)
			FROM pg_catalog.pg_class c JOIN pg_catalog.pg_attribute att ON att.attrelid = c.oid, LATERAL pg_catalog.aclexplode(att.attacl) a
			WHERE c.relnamespace = 'public'::regnamespace AND a.grantee NOT IN (0, c.relowner)
			GROUP BY c.relname, a.grantee, a.privilege_type
			UNION ALL
			SELECT 3, 'sequence ' || c.relname || ': ' || pg_catalog.pg_get_userbyid(a.grantee) || ' ' || string_agg(a.privilege_type, ' ' ORDER BY a.privilege_type)
			FROM pg_catalog.pg_class c, LATERAL pg_catalog.aclexplode(c.relacl) a
			WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'S' AND a.grantee NOT IN (0, c.relowner)
			GROUP BY c.relname, a.grantee
			UNION ALL
			SELECT 4, 'function ' || p.oid::regprocedure || ': ' || pg_catalog.pg_get_userbyid(a.grantee) || ' ' || a.privilege_type
			FROM pg_catalog.pg_proc p, LATERAL pg_catalog.aclexplode(p.proacl) a
			WHERE p.pronamespace = 'public'::regnamespace AND a.grantee NOT IN (0, p.proowner)
		) lines ORDER BY part, line COLLATE "C"`)
	path := filepath.Join("testdata", "privileges.txt")
	if os.Getenv(updateSnapshotEnv) != "" {
		if err := os.WriteFile(path, []byte(strings.Join(got, "\n")+"\n"), 0o600); err != nil {
			t.Fatal(err)
		}
		return
	}
	stored, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	want := strings.Split(strings.TrimSpace(string(stored)), "\n")
	for _, line := range got {
		if !slices.Contains(want, line) {
			t.Errorf("not reviewed: %s", line)
		}
	}
	for _, line := range want {
		if !slices.Contains(got, line) {
			t.Errorf("reviewed but gone: %s", line)
		}
	}
	for _, line := range got {
		for _, never := range []string{"TRUNCATE", "REFERENCES", "TRIGGER", "MAINTAIN"} {
			if strings.HasPrefix(line, "table ") && strings.Contains(line, " "+never) {
				t.Errorf("the application role never needs %s: %s", never, line)
			}
		}
	}
}

func TestEveryReferenceBetweenTenantTablesCarriesTheTenant(t *testing.T) {
	t.Parallel()
	if got := catalog(t, `
		WITH tenant_column AS (SELECT attrelid, attnum FROM pg_catalog.pg_attribute WHERE attname = 'tenant_id' AND NOT attisdropped)
		SELECT c.conrelid::regclass || '.' || c.conname FROM pg_catalog.pg_constraint c
		JOIN tenant_column child ON child.attrelid = c.conrelid JOIN tenant_column parent ON parent.attrelid = c.confrelid
		WHERE c.contype = 'f' AND NOT EXISTS (
			SELECT 1 FROM unnest(c.conkey, c.confkey) AS pair(child_column, parent_column)
			WHERE pair.child_column = child.attnum AND pair.parent_column = parent.attnum)
		ORDER BY 1`); len(got) > 0 {
		t.Errorf("foreign keys that let a row point into another tenant: %v", got)
	}
}

const anyKindOfRecord = "id of one of several tables; the row beside it names the kind"

var uuidColumnsWithoutForeignKey = map[string]string{
	"audit_events.entity_id":              anyKindOfRecord,
	"audit_events.member_user_id":         "history outlives the person",
	"notification_undo_tokens.subject_id": anyKindOfRecord,
	"notifications.source_id":             anyKindOfRecord,
	"notifications.subject_id":            anyKindOfRecord,
	"work_pins.item_id":                   anyKindOfRecord,
}

func TestIdColumnsInTenantTablesHaveAForeignKey(t *testing.T) {
	t.Parallel()
	wantExactly(t, "id column without a foreign key", catalog(t, `
		SELECT c.relname || '.' || a.attname FROM pg_catalog.pg_class c JOIN pg_catalog.pg_attribute a ON a.attrelid = c.oid
		WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p') AND c.relrowsecurity
		  AND a.atttypid = 'uuid'::regtype AND a.attname LIKE '%\_id' AND NOT a.attisdropped
		  AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint f WHERE f.contype = 'f' AND f.conrelid = c.oid AND a.attnum = ANY (f.conkey))
		ORDER BY 1`), uuidColumnsWithoutForeignKey)
}

const historyIsNeverRewritten = "history is never rewritten"

var historyGuards = map[string]string{
	"audit_events audit_events_append_only":                   historyIsNeverRewritten,
	"audit_events audit_events_no_truncate":                   historyIsNeverRewritten,
	"platform_audit_events platform_audit_events_append_only": historyIsNeverRewritten,
	"platform_audit_events platform_audit_events_no_truncate": historyIsNeverRewritten,
	"review_reviewers review_reviewers_append_only":           historyIsNeverRewritten,
	"review_reviewers review_reviewers_no_truncate":           historyIsNeverRewritten,
	"reviews reviews_no_delete":                               historyIsNeverRewritten,
	"reviews reviews_no_truncate":                             historyIsNeverRewritten,
	"reviews reviews_guard_update":                            "a decided review only changes through its undo",
}

func TestHistoryTablesRefuseChanges(t *testing.T) {
	t.Parallel()
	wantExactly(t, "history guard", catalog(t, `
		SELECT t.tgrelid::regclass || ' ' || t.tgname FROM pg_catalog.pg_trigger t JOIN pg_catalog.pg_proc p ON p.oid = t.tgfoid
		WHERE NOT t.tgisinternal AND t.tgenabled IN ('O', 'A') AND p.proname IN ('forbid_mutation', 'reviews_guard_update')
		ORDER BY 1`), historyGuards)
}

func TestViewsRunWithTheRightsOfTheCaller(t *testing.T) {
	t.Parallel()
	if got := catalog(t, `SELECT oid::regclass::text FROM pg_catalog.pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'v'
		AND NOT coalesce(reloptions, '{}') && ARRAY['security_invoker=true', 'security_invoker=on']`); len(got) > 0 {
		t.Errorf("views that bypass the RLS of the caller: %v", got)
	}
}

const triggerWithCallerRights = "trigger that runs with the rights of the caller"

var functionsWithoutFixedSearchPath = map[string]string{
	"tasks_board_placement_follow_status": triggerWithCallerRights,
	"tasks_parent_one_level":              triggerWithCallerRights,
}

func TestProceduresFixTheirSearchPath(t *testing.T) {
	t.Parallel()
	wantExactly(t, "plpgsql function without a fixed search_path", catalog(t, `
		SELECT p.proname::text FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_language l ON l.oid = p.prolang
		WHERE p.pronamespace = 'public'::regnamespace AND l.lanname = 'plpgsql' AND NOT coalesce(p.proconfig::text, '') LIKE '%search_path=%'
		ORDER BY 1`), functionsWithoutFixedSearchPath)
}
