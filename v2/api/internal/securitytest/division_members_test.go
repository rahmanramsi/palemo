package securitytest

import (
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/platform/db"
)

func TestDivisionMembershipConstraints(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	ctx := t.Context()
	other, staff, outsider, team := uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	f.d.Seed(t, f.tenantA, func(tx pgx.Tx) error {
		for _, st := range []struct {
			sql  string
			args []any
		}{
			{`INSERT INTO divisions (id, tenant_id, name, task_prefix) VALUES ($1, $2, 'Other', 'OTH')`, []any{other, f.tenantA}},
			{`INSERT INTO users (id, tenant_id, email, display_name) VALUES ($1, $2, 's@example.test', 'S'), ($3, $2, 'o@example.test', 'O')`, []any{staff, f.tenantA, outsider}},
			{`INSERT INTO division_members (tenant_id, division_id, user_id, role) VALUES ($1, $2, $3, 'staff'), ($1, $4, $5, 'staff')`, []any{f.tenantA, f.divisionA, staff, other, outsider}},
			{`INSERT INTO teams (id, tenant_id, division_id, name) VALUES ($1, $2, $3, 'T')`, []any{team, f.tenantA, f.divisionA}},
			{`INSERT INTO team_members (tenant_id, division_id, team_id, user_id) VALUES ($1, $2, $3, $4)`, []any{f.tenantA, f.divisionA, team, staff}},
		} {
			if _, err := tx.Exec(ctx, st.sql, st.args...); err != nil {
				return err
			}
		}
		return nil
	})

	for _, tc := range []struct {
		name, sql, state string
		args             []any
	}{
		{"team member who is not a member of the team's division", `INSERT INTO team_members (tenant_id, division_id, team_id, user_id) VALUES ($1, $2, $3, $4)`,
			sqlStateForeignKeyViolation, []any{f.tenantA, f.divisionA, team, outsider}},
		{"team membership filed under another division", `INSERT INTO team_members (tenant_id, division_id, team_id, user_id) VALUES ($1, $2, $3, $4)`,
			sqlStateForeignKeyViolation, []any{f.tenantA, other, team, outsider}},
		{"unknown division role", `INSERT INTO division_members (tenant_id, division_id, user_id, role) VALUES ($1, $2, $3, 'owner')`,
			sqlStateCheckViolation, []any{f.tenantA, f.divisionA, outsider}},
		{"unknown tenant role", `UPDATE users SET tenant_role = 'supervisor' WHERE id = $1`,
			sqlStateCheckViolation, []any{staff}},
		{"membership of another tenant's division", `INSERT INTO division_members (tenant_id, division_id, user_id, role) VALUES ($1, $2, $3, 'staff')`,
			sqlStateForeignKeyViolation, []any{f.tenantA, f.divisionB, outsider}},
	} {
		err := db.InTenantTx(ctx, f.d.App, f.tenantA, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, tc.sql, tc.args...)
			return err
		})
		if pe := pgErr(err); pe == nil || pe.Code != tc.state {
			t.Errorf("%s: err = %v, want SQLSTATE %s", tc.name, err, tc.state)
		}
	}

	err := db.InTenantTx(ctx, f.d.App, f.tenantA, func(tx pgx.Tx) error {
		mustExec(ctx, t, tx, `DELETE FROM division_members WHERE division_id = $1 AND user_id = $2`, f.divisionA, staff)
		var n int
		if err := tx.QueryRow(ctx, `SELECT count(*) FROM team_members WHERE user_id = $1`, staff).Scan(&n); err != nil {
			return err
		}
		if n != 0 {
			t.Errorf("team rows after removing the division membership = %d, want 0 (cascade)", n)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}

	err = db.InTenantTx(ctx, f.d.App, f.tenantB, func(tx pgx.Tx) error {
		var n int
		if err := tx.QueryRow(ctx, `SELECT count(*) FROM division_members`).Scan(&n); err != nil {
			return err
		}
		if n != 0 {
			t.Errorf("tenant B sees %d division_members rows of tenant A", n)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}
