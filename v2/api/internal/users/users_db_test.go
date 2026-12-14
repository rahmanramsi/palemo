package users_test

import (
	"context"
	"errors"
	"sync"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
	"github.com/palemo/palemo/v2/api/internal/platform/testdb"
	"github.com/palemo/palemo/v2/api/internal/users"
)

func seedAdmins(t *testing.T, d *testdb.DB, tenant uuid.UUID, n int) []uuid.UUID {
	t.Helper()
	ids := make([]uuid.UUID, 0, n)
	d.Seed(t, tenant, func(tx pgx.Tx) error {
		for i := range n {
			var id uuid.UUID
			if err := tx.QueryRow(t.Context(), `INSERT INTO users (tenant_id, email, display_name, role, locale)
				VALUES ($1, $2, $3, 'admin', 'en') RETURNING id`,
				tenant, "admin"+string(rune('a'+i))+"@example.test", "Admin "+string(rune('A'+i))).Scan(&id); err != nil {
				return err
			}
			ids = append(ids, id)
		}
		return nil
	})
	return ids
}

func adminCtx(tenant, user uuid.UUID) context.Context {
	ctx := authz.WithPrincipal(context.Background(), authz.Principal{TenantID: tenant, UserID: user, Role: authz.RoleAdmin})
	return reqctx.WithActorID(reqctx.WithTenantID(ctx, tenant), user)
}

// INTEG-5: two admins demoting each other concurrently must not leave the
// tenant without an active admin. Exactly one demotion wins; the other is
// refused (its actor is no longer an admin under the admin-row lock).
func TestUpdateConcurrentAdminDemotionKeepsAnAdmin(t *testing.T) {
	t.Parallel()
	d := testdb.New(t)
	tenant := d.SeedTenant(t, "Acme")
	ids := seedAdmins(t, d, tenant, 2)
	svc := &users.Service{InTx: func(ctx context.Context, fn func(pgx.Tx) error) error {
		return db.InTenantTx(ctx, d.App, tenant, fn)
	}}
	staff := string(authz.RoleStaff)
	var wg sync.WaitGroup
	errs := make([]error, 2)
	for i := range 2 {
		wg.Go(func() {
			// Version 1 = freshly inserted row.
			_, errs[i] = svc.Update(adminCtx(tenant, ids[i]), ids[1-i], 1, users.Patch{Role: &staff})
		})
	}
	wg.Wait()
	ok := 0
	for i, err := range errs {
		switch {
		case err == nil:
			ok++
		case errors.Is(err, apperr.ErrForbidden), errors.Is(err, apperr.ErrValidation):
		default:
			t.Errorf("admin %d: unexpected error %v", i, err)
		}
	}
	if ok != 1 {
		t.Fatalf("successful demotions = %d (errs %v), want exactly 1", ok, errs)
	}
	var active int
	if err := db.InTenantTx(t.Context(), d.App, tenant, func(tx pgx.Tx) error {
		return tx.QueryRow(t.Context(), `SELECT count(*) FROM users WHERE tenant_id = $1 AND role = 'admin' AND deactivated_at IS NULL`,
			tenant).Scan(&active)
	}); err != nil {
		t.Fatal(err)
	}
	if active != 1 {
		t.Fatalf("active admins = %d, want 1", active)
	}
}

// INTEG-3: a plain role update must take FOR NO KEY UPDATE on the user row,
// so a concurrent FK check (FOR KEY SHARE, e.g. an audit event naming the
// user as actor) is not blocked.
func TestUpdateUserDoesNotBlockFKReferences(t *testing.T) {
	t.Parallel()
	d := testdb.New(t)
	tenant := d.SeedTenant(t, "Acme")
	ids := seedAdmins(t, d, tenant, 1)
	ctx := t.Context()
	tx1, err := d.App.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx1.Rollback(ctx) }()
	if _, err := tx1.Exec(ctx, `SELECT set_config('app.tenant_id', $1, true)`, tenant.String()); err != nil {
		t.Fatal(err)
	}
	role := string(authz.RoleStaff)
	if _, err := q.New(tx1).UpdateUser(ctx, q.UpdateUserParams{Role: pgtypeText(role), TenantID: tenant, ID: ids[0], Version: 1}); err != nil {
		t.Fatal(err)
	}
	err = db.InTenantTx(ctx, d.App, tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `SELECT 1 FROM users WHERE tenant_id = $1 AND id = $2 FOR KEY SHARE NOWAIT`, tenant, ids[0])
		return err
	})
	if err != nil {
		t.Fatalf("FK-style KEY SHARE lock blocked by UpdateUser: %v", err)
	}
}

func pgtypeText(s string) pgtype.Text { return pgtype.Text{String: s, Valid: true} }
