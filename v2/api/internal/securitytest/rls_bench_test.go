package securitytest

import (
	"context"
	"fmt"
	"os"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/palemo/palemo/v2/api/internal/platform/db"
	"github.com/palemo/palemo/v2/api/internal/platform/testdb"
)

// TestRLSOverhead measures what Row-Level Security costs on a representative
// table (PLAN §6 row 1 "ukur overhead RLS"). It is not a pass/fail test: it
// runs only with RLS_BENCH=1 (`make rls-bench`) and writes a Markdown report
// to RLS_BENCH_OUT.
//
// Method. FORCE RLS applies to the table owner too and palemo_app cannot
// use SET row_security = off (that only errors when a policy would apply),
// so the baseline is built in the throwaway clone: the owner runs
// ALTER TABLE tasks NO FORCE ROW LEVEL SECURITY, after which the owner (and
// only the owner) bypasses RLS on tasks. The variants run the same SQL text in
// the same transaction shape as production (BEGIN; set_config('app.tenant_id');
// query; COMMIT):
//
//	app+RLS        palemo_app, RLS on, explicit tenant_id filter (what sqlc queries do)
//	app+RLS only   palemo_app, RLS on, no tenant_id filter (RLS is the only filter)
//	owner, no RLS  owner, RLS bypassed (NO FORCE), explicit tenant_id filter (baseline)
func TestRLSOverhead(t *testing.T) {
	if os.Getenv("RLS_BENCH") != "1" {
		t.Skip("set RLS_BENCH=1 (make rls-bench)")
	}
	rowsPerTenant := 50_000
	iters := 2_000
	d := testdb.New(t)
	ctx := t.Context()

	tenants := []uuid.UUID{d.SeedTenant(t, "Bench A"), d.SeedTenant(t, "Bench B")}
	type tenantData struct {
		divisions, users []uuid.UUID
		tasks            []uuid.UUID // sample for point lookups
	}
	data := map[uuid.UUID]*tenantData{}
	seedStart := time.Now()
	for ti, tenant := range tenants {
		td := &tenantData{}
		data[tenant] = td
		d.Seed(t, tenant, func(tx pgx.Tx) error {
			for i := range 50 {
				id := uuid.NewV7()
				td.users = append(td.users, id)
				if _, err := tx.Exec(ctx, `INSERT INTO users (id, tenant_id, email, display_name, role) VALUES ($1, $2, $3, $4, 'staff')`,
					id, tenant, fmt.Sprintf("u%d-%d@bench.test", ti, i), fmt.Sprintf("User %d", i)); err != nil {
					return err
				}
			}
			for i := range 10 {
				id := uuid.NewV7()
				td.divisions = append(td.divisions, id)
				if _, err := tx.Exec(ctx, `INSERT INTO divisions (id, tenant_id, name) VALUES ($1, $2, $3)`, id, tenant, fmt.Sprintf("Division %d", i)); err != nil {
					return err
				}
			}
			// 50k tasks: spread over 10 divisions and 50 assignees, mixed statuses.
			_, err := tx.Exec(ctx, `
				INSERT INTO tasks (tenant_id, division_id, title, assignee_id, status, due_date, completed_at, created_by)
				SELECT $1, ($2::uuid[])[1 + g % 10], 'Task ' || g, ($3::uuid[])[1 + g % 50],
				       s.status, date '2026-01-01' + (g % 365),
				       CASE WHEN s.status = 'done' THEN now() END, ($3::uuid[])[1]
				FROM generate_series(1, $4::int) g
				CROSS JOIN LATERAL (SELECT (ARRAY['todo','in_progress','review','done','done','done'])[1 + g % 6] AS status) s`,
				tenant, td.divisions, td.users, rowsPerTenant)
			if err != nil {
				return err
			}
			rows, err := tx.Query(ctx, `SELECT id FROM tasks WHERE tenant_id = $1 ORDER BY random() LIMIT 500`, tenant)
			if err != nil {
				return err
			}
			td.tasks, err = pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
			return err
		})
	}
	if _, err := d.Owner.Exec(ctx, `ANALYZE tasks; ANALYZE users; ANALYZE divisions`); err != nil {
		t.Fatal(err)
	}
	seedDur := time.Since(seedStart)
	// Baseline only: the owner bypasses RLS on tasks from here on. palemo_app is unaffected.
	if _, err := d.Owner.Exec(ctx, `ALTER TABLE tasks NO FORCE ROW LEVEL SECURITY`); err != nil {
		t.Fatal(err)
	}

	appPool, ownerPool := benchPool(t, d.AppURL()), d.Owner

	const (
		listSQL = `SELECT id, title, status, due_date FROM tasks
			WHERE tenant_id = $1 AND assignee_id = $2 AND deleted_at IS NULL
			  AND status IN ('todo', 'in_progress', 'review', 'revision')
			ORDER BY due_date, id LIMIT 50`
		listNoTenantSQL = `SELECT id, title, status, due_date FROM tasks
			WHERE assignee_id = $2 AND deleted_at IS NULL
			  AND status IN ('todo', 'in_progress', 'review', 'revision')
			  AND $1::uuid IS NOT NULL
			ORDER BY due_date, id LIMIT 50`
		divListSQL = `SELECT id, title, status, due_date FROM tasks
			WHERE tenant_id = $1 AND division_id = $2 AND deleted_at IS NULL
			ORDER BY status, due_date LIMIT 50`
		pointSQL = `SELECT id, title, status, version FROM tasks
			WHERE tenant_id = $1 AND id = $2 AND deleted_at IS NULL`
		pointNoTenantSQL = `SELECT id, title, status, version FROM tasks
			WHERE id = $2 AND deleted_at IS NULL AND $1::uuid IS NOT NULL`
	)
	type variant struct {
		name string
		pool *pgxpool.Pool
		sql  string
	}
	type query struct {
		name     string
		arg      func(td *tenantData, i int) uuid.UUID
		variants []variant
	}
	queries := []query{
		{"assignee open-task list (LIMIT 50, tasks_assignee_open_idx)", func(td *tenantData, i int) uuid.UUID { return td.users[i%len(td.users)] }, []variant{
			{"app+RLS", appPool, listSQL}, {"app+RLS only", appPool, listNoTenantSQL}, {"owner, no RLS", ownerPool, listSQL},
		}},
		{"division task list (LIMIT 50, tasks_division_status_idx)", func(td *tenantData, i int) uuid.UUID { return td.divisions[i%len(td.divisions)] }, []variant{
			{"app+RLS", appPool, divListSQL}, {"owner, no RLS", ownerPool, divListSQL},
		}},
		{"point lookup by id (PK)", func(td *tenantData, i int) uuid.UUID { return td.tasks[i%len(td.tasks)] }, []variant{
			{"app+RLS", appPool, pointSQL}, {"app+RLS only", appPool, pointNoTenantSQL}, {"owner, no RLS", ownerPool, pointSQL},
		}},
	}

	var report strings.Builder
	fmt.Fprintf(&report, "# RLS overhead — Palemo v2 API\n\n")
	fmt.Fprintf(&report, "Generated by `make rls-bench` (internal/securitytest/rls_bench_test.go) on %s.\n\n", time.Now().UTC().Format(time.RFC3339))
	var pgVersion string
	_ = d.Owner.QueryRow(ctx, `SHOW server_version`).Scan(&pgVersion)
	fmt.Fprintf(&report, "- Postgres %s (compose project palemo_v2, 127.0.0.1:55432, local Docker), throwaway clone `%s`.\n", pgVersion, d.Name)
	fmt.Fprintf(&report, "- Data: 2 tenants × %d tasks (10 divisions, 50 assignees, 4/6 open statuses) = %d rows; seeded + ANALYZE in %s.\n",
		rowsPerTenant, rowsPerTenant*len(tenants), seedDur.Round(time.Millisecond))
	fmt.Fprintf(&report, "- %d timed iterations per variant after 200 warm-up; variants interleaved per iteration; both tenants alternate; arguments vary per iteration.\n", iters)
	fmt.Fprintf(&report, "- Each iteration = production transaction shape: BEGIN; set_config('app.tenant_id'); query; COMMIT. `query` = the SELECT round trip only; `tx` = the whole transaction.\n")
	fmt.Fprintf(&report, "- Baseline method: FORCE RLS also binds the owner and `SET row_security = off` cannot be used by palemo_app, so in the throwaway clone the owner ran `ALTER TABLE tasks NO FORCE ROW LEVEL SECURITY`; the owner then bypasses RLS on tasks (palemo_app is unaffected). Same SQL text, same pool settings (pgx default statement cache).\n\n")

	for _, qy := range queries {
		run := func(v variant, i int) (time.Duration, time.Duration) {
			tenant := tenants[i%len(tenants)]
			arg := qy.arg(data[tenant], i/len(tenants))
			var qd time.Duration
			start := time.Now()
			err := db.InTenantTx(ctx, v.pool, tenant, func(tx pgx.Tx) error {
				qs := time.Now()
				rows, err := tx.Query(ctx, v.sql, tenant, arg)
				if err != nil {
					return err
				}
				n := 0
				for rows.Next() {
					n++
				}
				rows.Close()
				qd = time.Since(qs)
				if n == 0 {
					return fmt.Errorf("%s/%s returned no rows", qy.name, v.name)
				}
				return rows.Err()
			})
			if err != nil {
				t.Fatal(err)
			}
			return qd, time.Since(start)
		}
		for i := range 200 {
			for _, v := range qy.variants {
				run(v, i)
			}
		}
		qt := make([][]time.Duration, len(qy.variants))
		tt := make([][]time.Duration, len(qy.variants))
		for i := range iters {
			for j := range qy.variants {
				k := (j + i) % len(qy.variants) // rotate order
				a, b := run(qy.variants[k], i)
				qt[k] = append(qt[k], a)
				tt[k] = append(tt[k], b)
			}
		}
		fmt.Fprintf(&report, "## %s\n\n", qy.name)
		fmt.Fprintf(&report, "| variant | query p50 | query p95 | query p99 | tx p50 | tx p95 |\n|---|---:|---:|---:|---:|---:|\n")
		for k, v := range qy.variants {
			fmt.Fprintf(&report, "| %s | %s | %s | %s | %s | %s |\n", v.name,
				pct(qt[k], 50), pct(qt[k], 95), pct(qt[k], 99), pct(tt[k], 50), pct(tt[k], 95))
		}
		base := len(qy.variants) - 1
		fmt.Fprintf(&report, "\nRLS overhead (app+RLS vs owner, no RLS): query p50 %+.1f%% (%s), p95 %+.1f%% (%s).\n\n",
			delta(qt[0], qt[base], 50), diff(qt[0], qt[base], 50), delta(qt[0], qt[base], 95), diff(qt[0], qt[base], 95))

		arg := qy.arg(data[tenants[0]], 0)
		for _, v := range qy.variants {
			var plan []string
			err := db.InTenantTx(ctx, v.pool, tenants[0], func(tx pgx.Tx) error {
				rows, err := tx.Query(ctx, "EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, SUMMARY ON) "+v.sql, tenants[0], arg)
				if err != nil {
					return err
				}
				plan, err = pgx.CollectRows(rows, pgx.RowTo[string])
				return err
			})
			if err != nil {
				t.Fatal(err)
			}
			fmt.Fprintf(&report, "<details><summary>EXPLAIN ANALYZE — %s</summary>\n\n```\n%s\n```\n</details>\n\n", v.name, strings.Join(plan, "\n"))
		}
	}

	out := os.Getenv("RLS_BENCH_OUT")
	if out == "" {
		t.Log(report.String())
		return
	}
	if err := os.WriteFile(out, []byte(report.String()), 0o600); err != nil {
		t.Fatal(err)
	}
	t.Logf("wrote %s", out)
}

func benchPool(t *testing.T, url string) *pgxpool.Pool {
	t.Helper()
	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		t.Fatal(err)
	}
	cfg.MaxConns = 2
	p, err := pgxpool.NewWithConfig(context.Background(), cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(p.Close)
	return p
}

func pctDur(ds []time.Duration, p int) time.Duration {
	s := slices.Clone(ds)
	slices.Sort(s)
	i := (len(s)*p + 99) / 100
	if i > 0 {
		i--
	}
	return s[i]
}

func pct(ds []time.Duration, p int) string {
	return fmt.Sprintf("%.0f µs", float64(pctDur(ds, p).Nanoseconds())/1e3)
}

func delta(a, b []time.Duration, p int) float64 {
	x, y := pctDur(a, p), pctDur(b, p)
	return (float64(x) - float64(y)) / float64(y) * 100
}

func diff(a, b []time.Duration, p int) string {
	return fmt.Sprintf("%+.0f µs", float64((pctDur(a, p)-pctDur(b, p)).Nanoseconds())/1e3)
}
