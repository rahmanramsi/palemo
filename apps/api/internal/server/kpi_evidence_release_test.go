package server_test

import (
	"context"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/api/internal/files"
	"github.com/palemo/palemo/api/internal/platform/db"
	"github.com/palemo/palemo/api/internal/platform/db/q"
)

func TestCleanerKeepsAnEvidenceFileThatACheckinIsClaiming(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	ctx := t.Context()
	div := f.seedDivision(t, f.tenant, "Sales")
	kpi := f.seedCheckinKPI(t, f.tenant, div, f.seedObjective(t, f.tenant, div, f.admin, 2027, "Grow"), f.admin, &f.admin)
	checkin, claimed, forgotten := uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	f.exec(t, f.tenant, `INSERT INTO kpi_checkins (id, tenant_id, kpi_id, period_start, value, created_by, updated_by)
		VALUES ($1, $2, $3, '2027-07-01', 5, $4, $4)`, checkin, f.tenant, kpi, f.admin)
	for _, id := range []uuid.UUID{claimed, forgotten} {
		f.exec(t, f.tenant, `INSERT INTO stored_files (id, tenant_id, purpose, object_key, media_type, size_bytes, sha256, display_name, status, created_by, created_at)
			VALUES ($1, $2, 'kpi_evidence', $3, 'application/pdf', 10, sha256('x'), 'x.pdf', 'available', $4, now() - interval '25 hours')`,
			id, f.tenant, files.ObjectKey(f.tenant, id), f.admin)
	}
	live := func(id uuid.UUID) bool {
		return f.countRows(t, f.tenant, `SELECT count(*) FROM stored_files WHERE id = $1 AND deleted_at IS NULL`, id) == 1
	}

	cleaned := make(chan error, 1)
	err := db.InTenantTx(ctx, f.db.App, f.tenant, func(tx pgx.Tx) error {
		qq := q.New(tx)
		rows, err := qq.LockClaimableKpiEvidenceFiles(ctx, q.LockClaimableKpiEvidenceFilesParams{TenantID: f.tenant, Ids: []uuid.UUID{claimed}, CreatedBy: f.admin})
		if err != nil || len(rows) != 1 {
			t.Fatalf("claim = %v %v", rows, err)
		}
		go func() {
			_, err := files.Purge(context.WithoutCancel(ctx), files.WorkerDeps{Pool: f.db.App, Store: f.store, Owner: f.owner}, time.Now())
			cleaned <- err
		}()
		select {
		case err := <-cleaned:
			cleaned <- err
		case <-time.After(time.Second):
		}
		_, err = qq.InsertKpiEvidence(ctx, q.InsertKpiEvidenceParams{TenantID: f.tenant, KpiID: kpi, CheckinID: checkin, Kind: "file", FileID: &claimed, CreatedBy: f.admin})
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := <-cleaned; err != nil {
		t.Fatal(err)
	}
	if !live(claimed) || live(forgotten) {
		t.Fatalf("claimed file live = %v, forgotten file live = %v; want true, false", live(claimed), live(forgotten))
	}

	err = db.InTenantTx(ctx, f.db.App, f.tenant, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if n, err := qq.ReleaseUnclaimedKpiEvidenceFiles(ctx, q.ReleaseUnclaimedKpiEvidenceFilesParams{TenantID: f.tenant, Ids: []uuid.UUID{claimed}}); err != nil || n != 0 {
			t.Errorf("a file claimed after the cleaner listed it: released %d, %v", n, err)
		}
		ids, err := qq.LockUnclaimedKpiEvidenceFiles(ctx, q.LockUnclaimedKpiEvidenceFilesParams{TenantID: f.tenant, Before: pgtype.Timestamptz{Time: time.Now(), Valid: true}, RowLimit: 10})
		if slices.Contains(ids, claimed) {
			t.Error("the cleaner lists a file that is evidence")
		}
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
}
