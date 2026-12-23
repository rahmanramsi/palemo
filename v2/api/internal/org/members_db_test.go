package org_test

import (
	"context"
	"errors"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/org"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
	"github.com/palemo/palemo/v2/api/internal/platform/testdb"
)

type releaseSeed struct {
	tenant, divA, divB, teamA, teamB uuid.UUID
	admin, target, other             uuid.UUID
}

func seedInvolvements(t *testing.T, d *testdb.DB) releaseSeed {
	t.Helper()
	s := releaseSeed{tenant: d.SeedTenant(t, "Release"), divA: uuid.NewV7(), divB: uuid.NewV7(), teamA: uuid.NewV7(), teamB: uuid.NewV7(),
		admin: uuid.NewV7(), target: uuid.NewV7(), other: uuid.NewV7()}
	d.Seed(t, s.tenant, func(tx pgx.Tx) error {
		ctx := context.Background()
		stmts := []struct {
			sql  string
			args []any
		}{
			{`INSERT INTO divisions (id, tenant_id, name, task_prefix) VALUES ($1, $3, 'A', 'A'), ($2, $3, 'B', 'B')`, []any{s.divA, s.divB, s.tenant}},
			{`INSERT INTO users (id, tenant_id, email, display_name, tenant_role) VALUES
				($1, $4, 'admin@x.test', 'Admin', 'admin'), ($2, $4, 'target@x.test', 'Target', NULL), ($3, $4, 'other@x.test', 'Other', NULL)`,
				[]any{s.admin, s.target, s.other, s.tenant}},
			{`INSERT INTO division_members (tenant_id, division_id, user_id, role) VALUES
				($1, $2, $4, 'supervisor'), ($1, $2, $5, 'staff'), ($1, $3, $4, 'staff'), ($1, $3, $5, 'staff')`,
				[]any{s.tenant, s.divA, s.divB, s.target, s.other}},
			{`INSERT INTO teams (id, tenant_id, division_id, name) VALUES ($1, $3, $4, 'TA'), ($2, $3, $5, 'TB')`,
				[]any{s.teamA, s.teamB, s.tenant, s.divA, s.divB}},
			{`INSERT INTO team_members (tenant_id, team_id, user_id, division_id) VALUES ($1, $2, $4, $5), ($1, $3, $4, $6)`,
				[]any{s.tenant, s.teamA, s.teamB, s.target, s.divA, s.divB}},
		}
		for _, div := range []struct {
			id     uuid.UUID
			prefix string
			n      int
		}{{s.divA, "a", 1}, {s.divB, "b", 0}} {
			scale := func(full, small int) int {
				if div.n == 1 {
					return full
				}
				return small
			}
			stmts = append(stmts, []struct {
				sql  string
				args []any
			}{
				{`INSERT INTO tasks (tenant_id, division_id, title, status, assignee_id, created_by, number)
					SELECT $1, $2, $3 || '-primary-' || i, 'in_progress', $4, $4, i FROM generate_series(1, $5) i`,
					[]any{s.tenant, div.id, div.prefix, s.target, scale(350, 10)}},
				{`INSERT INTO task_assignees (tenant_id, task_id, user_id, position)
					SELECT tenant_id, id, $3, 1 FROM tasks
					WHERE tenant_id = $1 AND division_id = $2 AND assignee_id = $4
					ORDER BY id LIMIT $5`,
					[]any{s.tenant, div.id, s.other, s.target, scale(100, 5)}},
				{`INSERT INTO tasks (tenant_id, division_id, title, status, assignee_id, created_by, number)
					SELECT $1, $2, $3 || '-secondary-' || i, 'in_progress', $4, $4, 100000 + i FROM generate_series(1, $5) i`,
					[]any{s.tenant, div.id, div.prefix, s.other, scale(200, 10)}},
				{`INSERT INTO task_assignees (tenant_id, task_id, user_id, position)
					SELECT tenant_id, id, $3, 1 FROM tasks WHERE tenant_id = $1 AND division_id = $2 AND assignee_id = $4`,
					[]any{s.tenant, div.id, s.target, s.other}},
				{`INSERT INTO task_reviewers (tenant_id, task_id, user_id)
					SELECT tenant_id, id, $3 FROM tasks WHERE tenant_id = $1 AND division_id = $2 AND assignee_id = $4 ORDER BY id LIMIT $5`,
					[]any{s.tenant, div.id, s.target, s.other, scale(100, 5)}},
				{`INSERT INTO division_missions (tenant_id, division_id, position, text) VALUES ($1, $2, 1, 'Mission')`,
					[]any{s.tenant, div.id}},
				{`INSERT INTO objectives (tenant_id, division_id, year, name, created_by, mission_id)
					SELECT $1, $2, 2026, $3 || '-objective-' || i, $4,
					       (SELECT id FROM division_missions WHERE tenant_id = $1 AND division_id = $2)
					FROM generate_series(1, $5) i`,
					[]any{s.tenant, div.id, div.prefix, s.target, scale(100, 5)}},
				{`INSERT INTO objective_people (tenant_id, objective_id, user_id, role)
					SELECT tenant_id, id, $3, 'member' FROM objectives WHERE tenant_id = $1 AND division_id = $2`,
					[]any{s.tenant, div.id, s.target}},
				{`INSERT INTO kpis (tenant_id, division_id, objective_id, name, target, weight, pic_id, created_by)
					SELECT tenant_id, division_id, id, name, 10, 10, $3, $3 FROM objectives WHERE tenant_id = $1 AND division_id = $2`,
					[]any{s.tenant, div.id, s.target}},
				{`INSERT INTO kpis (tenant_id, division_id, objective_id, name, target, weight, pic_id, created_by)
					SELECT tenant_id, division_id, id, name || '-shared', 10, 10, $3, $3 FROM objectives
					WHERE tenant_id = $1 AND division_id = $2 ORDER BY id LIMIT $4`,
					[]any{s.tenant, div.id, s.other, scale(20, 2)}},
				{`INSERT INTO kpi_pics (tenant_id, kpi_id, user_id, position)
					SELECT tenant_id, id, $3, 1 FROM kpis WHERE tenant_id = $1 AND division_id = $2 AND pic_id = $4`,
					[]any{s.tenant, div.id, s.target, s.other}},
				{`INSERT INTO projects (tenant_id, division_id, name, start_date, finish_date, created_by)
					SELECT $1, $2, $3 || '-project-' || i, DATE '2026-01-01', DATE '2026-12-31', $4 FROM generate_series(1, $5) i`,
					[]any{s.tenant, div.id, div.prefix, s.target, scale(100, 5)}},
				{`INSERT INTO project_people (tenant_id, project_id, user_id, role)
					SELECT tenant_id, id, $3, 'member' FROM projects WHERE tenant_id = $1 AND division_id = $2`,
					[]any{s.tenant, div.id, s.target}},
			}...)
		}
		stmts = append(stmts, []struct {
			sql  string
			args []any
		}{
			{`UPDATE tasks SET status = 'review' WHERE tenant_id = $1 AND division_id = $2 AND id IN (
					SELECT id FROM tasks WHERE tenant_id = $1 AND division_id = $2 AND assignee_id = $3
					  AND NOT EXISTS (SELECT 1 FROM task_reviewers tr WHERE tr.tenant_id = tasks.tenant_id AND tr.task_id = tasks.id)
					ORDER BY id LIMIT 50)`, []any{s.tenant, s.divA, s.other}},
			{`INSERT INTO tasks (tenant_id, division_id, title, status, assignee_id, created_by, number)
					SELECT $1, $2, 'a-review-' || i, 'review', $3, $3, 200000 + i FROM generate_series(1, 1100) i`, []any{s.tenant, s.divA, s.other}},
			{`INSERT INTO reviews (tenant_id, task_id, division_id, submission_no, assignee_id, submitted_by, reviewer_pool)
					SELECT tenant_id, id, division_id, 1, assignee_id, assignee_id, 'supervisors' FROM tasks
					WHERE tenant_id = $1 AND division_id = $2 AND status = 'review'`, []any{s.tenant, s.divA}},
		}...)
		for _, st := range stmts {
			if _, err := tx.Exec(ctx, st.sql, st.args...); err != nil {
				return err
			}
		}
		return nil
	})
	return s
}

func adminCtx(s releaseSeed) context.Context {
	ctx := authz.WithPrincipal(context.Background(), authz.Principal{TenantID: s.tenant, UserID: s.admin, TenantRole: authz.TenantRoleAdmin})
	return reqctx.WithActorID(reqctx.WithTenantID(ctx, s.tenant), s.admin)
}

type involvement struct {
	primary, secondary, reviewers, kpiPrimary, kpiSecondary, teams, objectives, projects, members int
}

func involvementsOf(t *testing.T, d *testdb.DB, tenant, division, user uuid.UUID) involvement {
	t.Helper()
	var n involvement
	err := db.InTenantTx(t.Context(), d.App, tenant, func(tx pgx.Tx) error {
		return tx.QueryRow(t.Context(), `SELECT
			(SELECT count(*) FROM tasks WHERE tenant_id = $1 AND division_id = $2 AND assignee_id = $3),
			(SELECT count(*) FROM task_assignees ta JOIN tasks t ON t.tenant_id = ta.tenant_id AND t.id = ta.task_id
			 WHERE ta.tenant_id = $1 AND t.division_id = $2 AND ta.user_id = $3),
			(SELECT count(*) FROM task_reviewers tr JOIN tasks t ON t.tenant_id = tr.tenant_id AND t.id = tr.task_id
			 WHERE tr.tenant_id = $1 AND t.division_id = $2 AND tr.user_id = $3),
			(SELECT count(*) FROM kpis WHERE tenant_id = $1 AND division_id = $2 AND pic_id = $3),
			(SELECT count(*) FROM kpi_pics kp JOIN kpis k ON k.tenant_id = kp.tenant_id AND k.id = kp.kpi_id
			 WHERE kp.tenant_id = $1 AND k.division_id = $2 AND kp.user_id = $3),
			(SELECT count(*) FROM team_members WHERE tenant_id = $1 AND division_id = $2 AND user_id = $3),
			(SELECT count(*) FROM objective_people op JOIN objectives o ON o.tenant_id = op.tenant_id AND o.id = op.objective_id
			 WHERE op.tenant_id = $1 AND o.division_id = $2 AND op.user_id = $3),
			(SELECT count(*) FROM project_people pp JOIN projects p ON p.tenant_id = pp.tenant_id AND p.id = pp.project_id
			 WHERE pp.tenant_id = $1 AND p.division_id = $2 AND pp.user_id = $3),
			(SELECT count(*) FROM division_members WHERE tenant_id = $1 AND division_id = $2 AND user_id = $3)`,
			tenant, division, user).Scan(&n.primary, &n.secondary, &n.reviewers, &n.kpiPrimary, &n.kpiSecondary, &n.teams,
			&n.objectives, &n.projects, &n.members)
	})
	if err != nil {
		t.Fatal(err)
	}
	return n
}

func TestDeleteDivisionMemberReleasesThousandInvolvementsInOneDivision(t *testing.T) {
	if testing.Short() {
		t.Skip("seeds over 1,000 involvements")
	}
	t.Parallel()
	d := testdb.New(t)
	s := seedInvolvements(t, d)
	before := involvementsOf(t, d, s.tenant, s.divA, s.target)
	total := before.primary + before.secondary + before.reviewers + before.kpiPrimary + before.kpiSecondary + before.teams + before.objectives + before.projects
	if total < 1000 {
		t.Fatalf("seeded %d involvements (%+v), want at least 1000", total, before)
	}
	beforeB := involvementsOf(t, d, s.tenant, s.divB, s.target)
	const transactionTimeout = 15 * time.Second
	svc := &org.Service{InTx: func(ctx context.Context, fn func(pgx.Tx) error) error {
		return db.InTenantTx(ctx, d.App, s.tenant, func(tx pgx.Tx) error {
			if _, err := tx.Exec(ctx, `SELECT set_config('transaction_timeout', $1, true)`, transactionTimeout.String()); err != nil {
				return err
			}
			return fn(tx)
		})
	}}
	start := time.Now()
	if err := svc.DeleteDivisionMember(adminCtx(s), s.divA, s.target); err != nil {
		t.Fatal(err)
	}
	elapsed := time.Since(start)
	t.Logf("released %d involvements in %s", total, elapsed)
	if elapsed >= transactionTimeout {
		t.Fatalf("release took %s, want under %s", elapsed, transactionTimeout)
	}
	if after := involvementsOf(t, d, s.tenant, s.divA, s.target); after != (involvement{}) {
		t.Fatalf("division A still has involvements %+v", after)
	}
	if afterB := involvementsOf(t, d, s.tenant, s.divB, s.target); afterB != beforeB {
		t.Fatalf("division B changed: %+v, want %+v", afterB, beforeB)
	}
	var promoted, unassigned, pools, removeEvents, releaseEvents int
	err := db.InTenantTx(t.Context(), d.App, s.tenant, func(tx pgx.Tx) error {
		return tx.QueryRow(t.Context(), `SELECT
			(SELECT count(*) FROM tasks WHERE tenant_id = $1 AND division_id = $2 AND title LIKE 'a-primary-%' AND assignee_id = $3),
			(SELECT count(*) FROM tasks WHERE tenant_id = $1 AND division_id = $2 AND title LIKE 'a-primary-%' AND assignee_id IS NULL),
			(SELECT count(*) FROM reviews WHERE tenant_id = $1 AND division_id = $2 AND status = 'pending' AND reviewer_pool = 'admins'),
			(SELECT count(*) FROM audit_events WHERE tenant_id = $1 AND entity_id = $2 AND action = 'division.member_remove'),
			(SELECT count(*) FROM audit_events WHERE tenant_id = $1 AND entity_id = $2 AND action = 'division.member_release')`,
			s.tenant, s.divA, s.other).Scan(&promoted, &unassigned, &pools, &removeEvents, &releaseEvents)
	})
	if err != nil {
		t.Fatal(err)
	}
	if promoted != 100 || unassigned != 250 {
		t.Errorf("primary PIC release: %d promoted, %d unassigned; want 100 and 250", promoted, unassigned)
	}
	if pools != 1150 {
		t.Errorf("rerouted pending reviews = %d, want 1150", pools)
	}
	if removeEvents != 1 || releaseEvents != 9 {
		t.Errorf("audit: %d member_remove, %d member_release; want 1 and 9", removeEvents, releaseEvents)
	}
	if err := svc.DeleteDivisionMember(adminCtx(s), s.divA, s.target); err != nil {
		t.Fatalf("second delete: %v", err)
	}
}

func supervisorCtx(s releaseSeed) context.Context {
	ctx := authz.WithPrincipal(context.Background(), authz.Principal{TenantID: s.tenant, UserID: s.target,
		Memberships: []authz.Membership{{DivisionID: s.divA, Role: authz.DivisionRoleSupervisor}, {DivisionID: s.divB, Role: authz.DivisionRoleStaff}}})
	return reqctx.WithActorID(reqctx.WithTenantID(ctx, s.tenant), s.target)
}

func TestDivisionMemberRules(t *testing.T) {
	t.Parallel()
	d := testdb.New(t)
	s := releaseSeed{tenant: d.SeedTenant(t, "Rules"), divA: uuid.NewV7(), divB: uuid.NewV7(), admin: uuid.NewV7(), target: uuid.NewV7(), other: uuid.NewV7()}
	newcomer := uuid.NewV7()
	d.Seed(t, s.tenant, func(tx pgx.Tx) error {
		for _, st := range []struct {
			sql  string
			args []any
		}{
			{`INSERT INTO divisions (id, tenant_id, name, task_prefix) VALUES ($1, $3, 'A', 'A'), ($2, $3, 'B', 'B')`, []any{s.divA, s.divB, s.tenant}},
			{`INSERT INTO users (id, tenant_id, email, display_name, tenant_role) VALUES
				($1, $5, 'admin@x.test', 'Admin', 'admin'), ($2, $5, 'sup@x.test', 'Sup', NULL),
				($3, $5, 'other@x.test', 'Other', NULL), ($4, $5, 'new@x.test', 'New', NULL)`,
				[]any{s.admin, s.target, s.other, newcomer, s.tenant}},
			{`INSERT INTO division_members (tenant_id, division_id, user_id, role) VALUES
				($1, $2, $4, 'supervisor'), ($1, $3, $4, 'staff'), ($1, $2, $5, 'supervisor')`,
				[]any{s.tenant, s.divA, s.divB, s.target, s.other}},
		} {
			if _, err := tx.Exec(context.Background(), st.sql, st.args...); err != nil {
				return err
			}
		}
		return nil
	})
	svc := &org.Service{InTx: func(ctx context.Context, fn func(pgx.Tx) error) error { return db.InTenantTx(ctx, d.App, s.tenant, fn) }}
	sup, admin := supervisorCtx(s), adminCtx(s)
	expect := func(name string, err error, want error) {
		t.Helper()
		if !errors.Is(err, want) && (want != nil || err != nil) {
			t.Errorf("%s: err %v, want %v", name, err, want)
		}
	}
	m, err := svc.PutDivisionMember(sup, s.divA, newcomer, authz.DivisionRoleStaff)
	expect("supervisor adds staff", err, nil)
	if m.Role != authz.DivisionRoleStaff || m.Name != "New" || m.CreatedAt.IsZero() {
		t.Errorf("member = %+v", m)
	}
	_, err = svc.PutDivisionMember(sup, s.divA, newcomer, authz.DivisionRoleStaff)
	expect("same role again", err, nil)
	_, err = svc.PutDivisionMember(sup, s.divA, newcomer, authz.DivisionRoleSupervisor)
	expect("supervisor promotes", err, apperr.ErrForbidden)
	expect("supervisor removes supervisor", svc.DeleteDivisionMember(sup, s.divA, s.other), apperr.ErrForbidden)
	_, err = svc.PutDivisionMember(sup, s.divB, newcomer, authz.DivisionRoleStaff)
	expect("staff member adds", err, apperr.ErrForbidden)
	_, err = svc.PutDivisionMember(sup, s.divA, uuid.NewV7(), authz.DivisionRoleStaff)
	expect("unknown user", err, apperr.ErrNotFound)
	_, err = svc.PutDivisionMember(admin, s.divA, newcomer, authz.DivisionRoleSupervisor)
	expect("admin promotes", err, nil)
	expect("supervisor removes promoted", svc.DeleteDivisionMember(sup, s.divA, newcomer), apperr.ErrForbidden)
	expect("admin removes", svc.DeleteDivisionMember(admin, s.divA, newcomer), nil)
	expect("remove non-member", svc.DeleteDivisionMember(sup, s.divA, newcomer), nil)
	page, err := svc.ListDivisionMembers(sup, s.divA, nil, 1)
	expect("list", err, nil)
	if len(page.Items) != 1 || page.NextCursor == nil {
		t.Fatalf("first page = %+v", page)
	}
	page2, err := svc.ListDivisionMembers(sup, s.divA, page.NextCursor, 1)
	expect("list next", err, nil)
	if len(page2.Items) != 1 || page2.NextCursor != nil || page2.Items[0].UserID == page.Items[0].UserID {
		t.Fatalf("second page = %+v", page2)
	}
	d.Seed(t, s.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `UPDATE divisions SET archived_at = now() WHERE tenant_id = $1 AND id = $2`, s.tenant, s.divA)
		return err
	})
	_, err = svc.PutDivisionMember(admin, s.divA, newcomer, authz.DivisionRoleStaff)
	expect("archived put", err, apperr.ErrConflict)
	expect("archived delete", svc.DeleteDivisionMember(admin, s.divA, s.other), apperr.ErrConflict)
}
