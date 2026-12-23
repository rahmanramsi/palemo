package tasks

import (
	"context"
	"encoding/json"
	"errors"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/org"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
)

func scopedCtx(t *testing.T, p authz.Principal, division uuid.UUID) context.Context {
	t.Helper()
	ctx := authz.WithCheck(authz.WithPrincipal(context.Background(), p), &authz.Check{})
	if _, err := authz.DivisionScope(ctx, division); err != nil {
		t.Fatalf("DivisionScope: %v", err)
	}
	return ctx
}

func noTx(t *testing.T) TxRunner {
	return func(context.Context, func(pgx.Tx) error) error {
		t.Fatal("the list must not reach the database")
		return nil
	}
}

func TestListsRefuseADivisionOtherThanTheScopedOne(t *testing.T) {
	t.Parallel()
	a, b := uuid.NewV7(), uuid.NewV7()
	p := authz.Principal{TenantID: uuid.NewV7(), UserID: uuid.NewV7(),
		Memberships: []authz.Membership{{DivisionID: a, Role: authz.DivisionRoleStaff}, {DivisionID: b, Role: authz.DivisionRoleStaff}}}
	s := &Service{InTx: noTx(t)}
	ctx := scopedCtx(t, p, a)
	if _, err := s.List(ctx, ListFilter{DivisionID: b}, org.ListQuery{Limit: 10}); !errors.Is(err, apperr.ErrNotFound) {
		t.Fatalf("List other division: got %v, want not found", err)
	}
	if _, err := s.ListSeries(ctx, SeriesFilter{DivisionID: b}); !errors.Is(err, apperr.ErrNotFound) {
		t.Fatalf("ListSeries other division: got %v, want not found", err)
	}
}

func TestListsRefuseWithoutAScope(t *testing.T) {
	t.Parallel()
	d := uuid.NewV7()
	p := authz.Principal{TenantID: uuid.NewV7(), UserID: uuid.NewV7(), TenantRole: authz.TenantRoleManager}
	s := &Service{InTx: noTx(t)}
	ctx := authz.WithCheck(authz.WithPrincipal(context.Background(), p), &authz.Check{})
	if _, err := s.List(ctx, ListFilter{DivisionID: d}, org.ListQuery{Limit: 10}); !errors.Is(err, apperr.ErrNotFound) {
		t.Fatalf("List without scope: got %v, want not found", err)
	}
	if _, err := s.ListSeries(ctx, SeriesFilter{DivisionID: d}); !errors.Is(err, apperr.ErrNotFound) {
		t.Fatalf("ListSeries without scope: got %v, want not found", err)
	}
}

func TestRecurringJobsCarryTheDivision(t *testing.T) {
	t.Parallel()
	tenant, division, series := uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	for _, args := range []any{
		RecurringTickArgs{TenantID: tenant, DivisionID: division},
		OccurrenceArgs{TenantID: tenant, DivisionID: division, SeriesID: series, Date: "2026-12-17"},
	} {
		raw, err := json.Marshal(args)
		if err != nil {
			t.Fatal(err)
		}
		var m map[string]any
		if err := json.Unmarshal(raw, &m); err != nil {
			t.Fatal(err)
		}
		if m["division_id"] != division.String() || m["tenant_id"] != tenant.String() {
			t.Fatalf("%T: %s lacks tenant_id or division_id", args, raw)
		}
	}
	if o := (RecurringTickArgs{}).InsertOpts(); !o.UniqueOpts.ByArgs || o.UniqueOpts.ByPeriod == 0 {
		t.Fatalf("recurring_tick must be unique per args and period: %+v", o.UniqueOpts)
	}
	if o := (OccurrenceArgs{}).InsertOpts(); !o.UniqueOpts.ByArgs {
		t.Fatalf("recurring_occurrence must be unique per args: %+v", o.UniqueOpts)
	}
}

func TestOccurrenceWithoutDivisionIsCancelled(t *testing.T) {
	t.Parallel()
	_, err := RunOccurrence(context.Background(), nil, OccurrenceArgs{TenantID: uuid.NewV7(), SeriesID: uuid.NewV7(), Date: "2026-12-17"}, time.Time{})
	if !errors.Is(err, errNoDivision) {
		t.Fatalf("got %v, want cancelled job without division", err)
	}
}
