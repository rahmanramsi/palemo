package testdb

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
)

type Partial struct {
	*DB
	pending []migration
}

func NewBefore(t testing.TB, firstPending string) *Partial {
	t.Helper()
	setupOnce.Do(func() { setupErr = setup() })
	if setupErr != nil {
		t.Fatalf("testdb: %v", setupErr)
	}
	files, _, err := migrations()
	if err != nil {
		t.Fatalf("testdb: %v", err)
	}
	var applied, pending []migration
	for _, m := range files {
		if strings.Compare(m.name, firstPending) < 0 {
			applied = append(applied, m)
		} else {
			pending = append(pending, m)
		}
	}
	name := clonePrefix + randHex(8)
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	ident := pgx.Identifier{name}.Sanitize()
	if _, err := ownerMaintenancePool.Exec(ctx, "CREATE DATABASE "+ident); err != nil {
		t.Fatalf("testdb: create %s: %v", name, err)
	}
	d := &DB{Name: name}
	t.Cleanup(func() {
		if d.App != nil {
			d.App.Close()
		}
		if d.Owner != nil {
			d.Owner.Close()
		}
		ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
		defer cancel()
		if _, err := ownerMaintenancePool.Exec(ctx, "DROP DATABASE IF EXISTS "+ident); err != nil {
			t.Errorf("testdb: drop %s: %v", name, err)
		}
	})
	if err := applyMigrations(ctx, withDB(ownerBase, name), applied); err != nil {
		t.Fatalf("testdb: %v", err)
	}
	d.appURL = withDB(appBase, name)
	if d.App, err = newPool(ctx, d.appURL, 2); err != nil {
		t.Fatalf("testdb: app pool: %v", err)
	}
	if d.Owner, err = newPool(ctx, withDB(ownerBase, name), 2); err != nil {
		t.Fatalf("testdb: owner pool: %v", err)
	}
	return &Partial{DB: d, pending: pending}
}

func (p *Partial) ApplyPending(t testing.TB) {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	if err := applyMigrations(ctx, withDB(ownerBase, p.Name), p.pending); err != nil {
		t.Fatalf("testdb: %v", err)
	}
	p.pending = nil
}
