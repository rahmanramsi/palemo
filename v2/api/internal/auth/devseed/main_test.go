package main

import (
	"testing"

	"github.com/palemo/palemo/v2/api/internal/platform/testdb"
)

func TestSeedIsIdempotentAndCreatesRoles(t *testing.T) {
	d := testdb.New(t)
	t.Setenv("APP_ENV", "test")
	t.Setenv("MIGRATE_DATABASE_URL", d.Owner.Config().ConnString())
	for range 2 {
		if err := run(); err != nil {
			t.Fatal(err)
		}
	}
	type row struct{ email, tenantRole, memberships string }
	tx, err := d.Owner.Begin(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(t.Context()) }()
	if _, err := tx.Exec(t.Context(), `SELECT set_config('app.tenant_id', $1, true)`, tenantID); err != nil {
		t.Fatal(err)
	}
	rows, err := tx.Query(t.Context(), `
		SELECT u.email, coalesce(u.tenant_role, ''),
		       coalesce(string_agg(d.name || ':' || dm.role, ',' ORDER BY d.name), '')
		FROM users u
		LEFT JOIN division_members dm ON dm.tenant_id = u.tenant_id AND dm.user_id = u.id
		LEFT JOIN divisions d ON d.tenant_id = dm.tenant_id AND d.id = dm.division_id
		WHERE u.tenant_id = $1
		GROUP BY u.email, u.tenant_role
		ORDER BY u.email`, tenantID)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var got []row
	for rows.Next() {
		var r row
		if err := rows.Scan(&r.email, &r.tenantRole, &r.memberships); err != nil {
			t.Fatal(err)
		}
		got = append(got, r)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	want := []row{
		{"admin@palemo.test", "admin", "Operations:staff"},
		{"manager@palemo.test", "manager", ""},
		{"nodivision@palemo.test", "", ""},
		{"staff@palemo.test", "", "Operations:staff"},
		{"supervisor@palemo.test", "", "Finance:staff,Operations:supervisor"},
	}
	if len(got) != len(want) {
		t.Fatalf("users = %v, want %v", got, want)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Errorf("user %d = %+v, want %+v", i, got[i], want[i])
		}
	}
}
