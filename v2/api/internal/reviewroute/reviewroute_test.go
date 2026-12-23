package reviewroute

import (
	"context"
	"slices"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/testdb"
)

func ids(in ...uuid.UUID) []uuid.UUID { return in }

func TestComputeByDivisionRole(t *testing.T) {
	a, sub := uuid.NewV7(), uuid.NewV7()
	s1, s2, m1, m2, ad1, d1, tr1 := uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	base := func(tenant authz.TenantRole, div authz.DivisionRole) Input {
		return Input{AssigneeID: a, SubmitterID: sub, AssigneeTenantRole: tenant, AssigneeDivisionRole: div,
			Supervisors: ids(s1, s2), Managers: ids(m1, m2), Admins: ids(ad1)}
	}
	cases := []struct {
		name string
		in   Input
		ok   bool
		pool Pool
		want []uuid.UUID
	}{
		{"staff → supervisors", base("", authz.DivisionRoleStaff), true, PoolSupervisors, ids(s1, s2)},
		{"non-member → supervisors", base("", ""), true, PoolSupervisors, ids(s1, s2)},
		{"division supervisor → managers", base("", authz.DivisionRoleSupervisor), true, PoolManagers, ids(m1, m2)},
		{"manager → admins", base(authz.TenantRoleManager, ""), true, PoolAdmins, ids(ad1)},
		{"admin → admins", base(authz.TenantRoleAdmin, authz.DivisionRoleStaff), true, PoolAdmins, ids(ad1)},
		{"manager who supervises → admins", base(authz.TenantRoleManager, authz.DivisionRoleSupervisor), true, PoolAdmins, ids(ad1)},
		{"designated wins", func() Input { in := base("", authz.DivisionRoleStaff); in.Designated = ids(d1); return in }(), true, PoolDesignated, ids(d1)},
		{"task reviewers win", func() Input {
			in := base("", authz.DivisionRoleStaff)
			in.Designated, in.TaskReviewers = ids(d1), ids(tr1)
			return in
		}(), true, PoolTask, ids(tr1)},
		{"assignee, submitter and PICs excluded from supervisors", func() Input {
			in := base("", authz.DivisionRoleStaff)
			in.PICs = ids(s2)
			in.Supervisors = ids(a, sub, s2, s1)
			return in
		}(), true, PoolSupervisors, ids(s1)},
		{"empty supervisors → managers", func() Input { in := base("", authz.DivisionRoleStaff); in.Supervisors = ids(a); return in }(), true, PoolManagers, ids(m1, m2)},
		{"supervisor with no managers → admins", func() Input { in := base("", authz.DivisionRoleSupervisor); in.Managers = nil; return in }(), true, PoolAdmins, ids(ad1)},
		{"nobody eligible", Input{AssigneeID: a, SubmitterID: sub, Supervisors: ids(a), Managers: ids(sub)}, false, "", nil},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, ok := Compute(tc.in)
			if ok != tc.ok || got.Pool != tc.pool || !slices.Equal(got.Reviewers, tc.want) {
				t.Fatalf("got %v %v %v, want %v %v %v", ok, got.Pool, got.Reviewers, tc.ok, tc.pool, tc.want)
			}
		})
	}
}

func TestSourceNames(t *testing.T) {
	kpi := uuid.NewV7()
	cases := map[string]string{
		Source(Route{Pool: PoolSupervisors}, Task{}):           SourceSupervisors,
		Source(Route{Pool: PoolManagers}, Task{}):              SourceManagers,
		Source(Route{Pool: PoolAdmins}, Task{}):                SourceAdmins,
		Source(Route{Pool: PoolTask}, Task{}):                  SourceTask,
		Source(Route{Pool: PoolDesignated}, Task{}):            SourceProject,
		Source(Route{Pool: PoolDesignated}, Task{KpiID: &kpi}): SourceObjective,
	}
	for got, want := range cases {
		if got != want {
			t.Errorf("source %q, want %q", got, want)
		}
	}
	if SourceSupervisors != "supervisors" || string(PoolSupervisors) != "supervisors" {
		t.Fatal("pool and source value must be supervisors")
	}
}

type routeSeed struct {
	tenant, divA, divB            uuid.UUID
	supA, supBStaffA, staffA, mgr uuid.UUID
	admin                         uuid.UUID
	taskStaff, taskSupA, taskSupB uuid.UUID
	taskInB, taskNoPIC            uuid.UUID
}

func seedRoutes(t *testing.T, db *testdb.DB) routeSeed {
	t.Helper()
	s := routeSeed{tenant: db.SeedTenant(t, "route"), divA: uuid.NewV7(), divB: uuid.NewV7(), supA: uuid.NewV7(),
		supBStaffA: uuid.NewV7(), staffA: uuid.NewV7(), mgr: uuid.NewV7(), admin: uuid.NewV7(), taskStaff: uuid.NewV7(),
		taskSupA: uuid.NewV7(), taskSupB: uuid.NewV7(), taskInB: uuid.NewV7(), taskNoPIC: uuid.NewV7()}
	db.Seed(t, s.tenant, func(tx pgx.Tx) error {
		ctx := context.Background()
		stmts := []struct {
			sql  string
			args []any
		}{
			{`INSERT INTO divisions (id, tenant_id, name, task_prefix) VALUES ($1, $3, 'A', 'A'), ($2, $3, 'B', 'B')`, []any{s.divA, s.divB, s.tenant}},
			{`INSERT INTO users (id, tenant_id, email, display_name, tenant_role) VALUES
				($1, $6, 'supa@x.test', 'SA', NULL), ($2, $6, 'supb@x.test', 'SB', NULL), ($3, $6, 'staff@x.test', 'ST', NULL),
				($4, $6, 'mgr@x.test', 'M', 'manager'), ($5, $6, 'adm@x.test', 'AD', 'admin')`,
				[]any{s.supA, s.supBStaffA, s.staffA, s.mgr, s.admin, s.tenant}},
			{`INSERT INTO division_members (tenant_id, division_id, user_id, role) VALUES
				($1, $2, $4, 'supervisor'), ($1, $2, $5, 'staff'), ($1, $3, $5, 'supervisor'), ($1, $2, $6, 'staff')`,
				[]any{s.tenant, s.divA, s.divB, s.supA, s.supBStaffA, s.staffA}},
			{`INSERT INTO tasks (id, tenant_id, division_id, title, status, assignee_id, created_by, number) VALUES
				($1, $6, $7, 'staff', 'in_progress', $9, $9, 1), ($2, $6, $7, 'supa', 'in_progress', $10, $10, 2),
				($3, $6, $7, 'supb', 'in_progress', $11, $11, 3), ($4, $6, $8, 'inb', 'in_progress', $11, $11, 1),
				($5, $6, $7, 'nopic', 'in_progress', NULL, $9, 4)`,
				[]any{s.taskStaff, s.taskSupA, s.taskSupB, s.taskInB, s.taskNoPIC, s.tenant, s.divA, s.divB, s.staffA, s.supA, s.supBStaffA}},
		}
		for _, st := range stmts {
			if _, err := tx.Exec(ctx, st.sql, st.args...); err != nil {
				return err
			}
		}
		return nil
	})
	return s
}

func TestLoadUsesRoleInTaskDivision(t *testing.T) {
	db := testdb.New(t)
	s := seedRoutes(t, db)
	cases := []struct {
		name    string
		task    uuid.UUID
		pool    Pool
		want    []uuid.UUID
		source  string
		divRole string
	}{
		{"staff subject → division supervisors", s.taskStaff, PoolSupervisors, ids(s.supA), SourceSupervisors, "staff"},
		{"division supervisor subject → managers", s.taskSupA, PoolManagers, ids(s.mgr), SourceManagers, "supervisor"},
		{"supervisor elsewhere, staff here → supervisors of the task division", s.taskSupB, PoolSupervisors, ids(s.supA), SourceSupervisors, "staff"},
		{"same person in the division they supervise → managers", s.taskInB, PoolManagers, ids(s.mgr), SourceManagers, "supervisor"},
		{"task without PIC → staff chain", s.taskNoPIC, PoolSupervisors, ids(s.supA), SourceSupervisors, ""},
	}
	ctx := context.Background()
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			err := pgx.BeginFunc(ctx, db.App, func(tx pgx.Tx) error {
				if _, err := tx.Exec(ctx, `SELECT set_config('app.tenant_id', $1, true)`, s.tenant.String()); err != nil {
					return err
				}
				qq := q.New(tx)
				row, err := qq.ReviewLockTask(ctx, q.ReviewLockTaskParams{TenantID: s.tenant, ID: tc.task})
				if err != nil {
					return err
				}
				if row.AssigneeDivisionRole.String != tc.divRole {
					t.Errorf("division role %q, want %q", row.AssigneeDivisionRole.String, tc.divRole)
				}
				task := Task{ID: row.ID, DivisionID: row.DivisionID, KpiID: row.KpiID, ProjectID: row.ProjectID,
					AssigneeID: row.AssigneeID, AssigneeTenantRole: row.AssigneeTenantRole.String,
					AssigneeDivisionRole: row.AssigneeDivisionRole.String}
				r, ok, err := Load(ctx, qq, s.tenant, task, uuid.Nil())
				if err != nil {
					return err
				}
				if !ok || r.Pool != tc.pool || !slices.Equal(r.Reviewers, tc.want) {
					t.Errorf("route %v %v %v, want %v %v", ok, r.Pool, r.Reviewers, tc.pool, tc.want)
				}
				if got := Source(r, task); got != tc.source {
					t.Errorf("source %q, want %q", got, tc.source)
				}
				return nil
			})
			if err != nil {
				t.Fatal(err)
			}
		})
	}
}

func TestRerouteMovesSupervisorsPoolWhenSubjectIsPromoted(t *testing.T) {
	db := testdb.New(t)
	s := seedRoutes(t, db)
	ctx := context.Background()
	db.Seed(t, s.tenant, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `UPDATE tasks SET status = 'review' WHERE tenant_id = $1 AND id = $2`, s.tenant, s.taskSupB); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO reviews (tenant_id, task_id, division_id, submission_no, assignee_id, submitted_by, reviewer_pool)
			VALUES ($1, $2, $3, 1, $4, $4, 'supervisors')`, s.tenant, s.taskSupB, s.divA, s.supBStaffA)
		if err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `UPDATE division_members SET role = 'supervisor' WHERE tenant_id = $1 AND division_id = $2 AND user_id = $3`,
			s.tenant, s.divA, s.supBStaffA)
		return err
	})
	err := pgx.BeginFunc(ctx, db.App, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT set_config('app.tenant_id', $1, true)`, s.tenant.String()); err != nil {
			return err
		}
		qq := q.New(tx)
		row, err := qq.ReviewLockTask(ctx, q.ReviewLockTaskParams{TenantID: s.tenant, ID: s.taskSupB})
		if err != nil {
			return err
		}
		changed, from, to, err := Reroute(ctx, qq, s.tenant, Task{ID: row.ID, DivisionID: row.DivisionID, AssigneeID: row.AssigneeID,
			AssigneeTenantRole: row.AssigneeTenantRole.String, AssigneeDivisionRole: row.AssigneeDivisionRole.String})
		if err != nil {
			return err
		}
		if !changed || from != PoolSupervisors || to != PoolManagers {
			t.Errorf("reroute %v %v → %v, want supervisors → managers", changed, from, to)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}
