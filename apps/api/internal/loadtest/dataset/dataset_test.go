package dataset_test

import (
	"errors"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/loadtest/dataset"
	"github.com/palemo/palemo/api/internal/platform/testdb"
)

var reference = time.Date(2026, 11, 16, 3, 0, 0, 0, time.UTC)

func spec(shape dataset.Shape) dataset.Spec {
	return dataset.Spec{Seed: "test", Now: reference, Shape: shape}
}

func TestStaticSameSeedGivesSameData(t *testing.T) {
	first := dataset.Plan(spec(dataset.Rows(6))).Fingerprint()
	if again := dataset.Plan(spec(dataset.Rows(6))).Fingerprint(); again != first {
		t.Fatal("two runs with the same seed differ")
	}
	other := spec(dataset.Rows(6))
	other.Seed = "another"
	if dataset.Plan(other).Fingerprint() == first {
		t.Fatal("another seed gives the same data")
	}
}

func TestStaticTargetHasTheAgreedSize(t *testing.T) {
	d := dataset.Plan(spec(dataset.Target()))
	open := 0
	for _, task := range d.Tasks {
		if task.Open() {
			open++
		}
	}
	for name, c := range map[string]struct{ got, low, high int }{
		"users":      {len(d.Users), 300, 300},
		"divisions":  {len(d.Divisions), 12, 12},
		"tasks":      {len(d.Tasks), 60_000, 60_000},
		"open tasks": {open, 6000, 7000},
		"documents":  {len(d.Documents), 5000, 5000},
		"kpis":       {len(d.KPIs), 3 * 12 * 8 * 5, 4 * 12 * 8 * 5},
	} {
		if c.got < c.low || c.got > c.high {
			t.Errorf("%s = %d, want %d to %d", name, c.got, c.low, c.high)
		}
	}
}

func TestWriteFillsOnlyAnEmptyLoadDatabase(t *testing.T) {
	t.Parallel()
	d := testdb.New(t)
	conn, err := pgx.ConnectConfig(t.Context(), d.Owner.Config().ConnConfig)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = conn.Close(t.Context()) })
	main, neighbour := dataset.Plan(spec(dataset.Rows(4))), dataset.Plan(spec(dataset.Neighbour()))
	if err := dataset.Write(t.Context(), conn, main, neighbour); err != nil {
		t.Fatal(err)
	}
	if err := main.WriteSessions(t.Context(), conn, time.Now(), 2); err != nil {
		t.Fatal(err)
	}
	if err := dataset.Write(t.Context(), conn, main); !errors.Is(err, dataset.ErrNotEmpty) {
		t.Fatalf("second write = %v", err)
	}
	var tasks, disabled int
	d.Seed(t, main.Tenant, func(tx pgx.Tx) error {
		if err := tx.QueryRow(t.Context(), `SELECT count(*) FROM pg_trigger WHERE tgenabled = 'D'`).Scan(&disabled); err != nil {
			return err
		}
		return tx.QueryRow(t.Context(), `SELECT count(*) FROM tasks WHERE tenant_id = $1`, main.Tenant).Scan(&tasks)
	})
	if tasks != len(main.Tasks) || disabled != 0 {
		t.Fatalf("tasks %d of %d, disabled triggers %d", tasks, len(main.Tasks), disabled)
	}
}

func TestWriteRefusesOtherDatabases(t *testing.T) {
	t.Parallel()
	d := testdb.New(t)
	config := d.Owner.Config().ConnConfig
	config.Database = "postgres"
	conn, err := pgx.ConnectConfig(t.Context(), config)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = conn.Close(t.Context()) })
	if err := dataset.Write(t.Context(), conn, dataset.Plan(spec(dataset.Rows(3)))); !errors.Is(err, dataset.ErrDatabaseName) {
		t.Fatalf("write = %v", err)
	}
}
