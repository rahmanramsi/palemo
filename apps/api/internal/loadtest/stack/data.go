package stack

import (
	"context"
	"encoding/json/v2"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/loadtest/dataset"
)

const (
	seed       = "palemo"
	freshFor   = 20 * time.Hour
	shapeSmall = "rows"
	smallRows  = 20
)

var ErrNoData = errors.New("the load data is missing or older than 20 hours: run loadtest data")

type stamp struct {
	Seed  string    `json:"seed"`
	Now   time.Time `json:"now"`
	Small bool      `json:"small"`
}

func (s stamp) data() *dataset.Data {
	shape := dataset.Target()
	if s.Small {
		shape = dataset.Rows(smallRows)
	}
	return dataset.Plan(dataset.Spec{Seed: s.Seed, Now: s.Now, Shape: shape})
}

func (p *Postgres) Fill(ctx context.Context, root string, now time.Time, small bool) (filled *dataset.Data, err error) {
	s := stamp{Seed: seed, Now: now.UTC().Truncate(time.Second), Small: small}
	data := s.data()
	if err := p.Drop(ctx, Database); err != nil {
		return nil, err
	}
	if err := p.Create(ctx, Database, "template0"); err != nil {
		return nil, err
	}
	if err := p.Migrate(ctx, root, Database); err != nil {
		return nil, fmt.Errorf("migrations: %w", err)
	}
	if err := p.Superuser(ctx, superuser, "ALTER SYSTEM SET fsync = off", "ALTER SYSTEM SET full_page_writes = off",
		"ALTER SYSTEM SET max_wal_size = '4GB'", "SELECT pg_reload_conf()"); err != nil {
		return nil, err
	}
	defer func() {
		err = errors.Join(err, p.Superuser(context.WithoutCancel(ctx), superuser, "ALTER SYSTEM RESET fsync",
			"ALTER SYSTEM RESET full_page_writes", "ALTER SYSTEM RESET max_wal_size", "SELECT pg_reload_conf()", "CHECKPOINT"))
	}()
	conn, err := pgx.Connect(ctx, p.OwnerURL(Database))
	if err != nil {
		return nil, err
	}
	defer func() { _ = conn.Close(context.WithoutCancel(ctx)) }()
	neighbour := dataset.Plan(dataset.Spec{Seed: s.Seed, Now: s.Now, Shape: dataset.Neighbour()})
	if err := dataset.Write(ctx, conn, data, neighbour); err != nil {
		return nil, err
	}
	note, err := json.Marshal(s)
	if err != nil {
		return nil, err
	}
	literal := "'" + string(note) + "'"
	if _, err := conn.Exec(ctx, "COMMENT ON DATABASE "+pgx.Identifier{Database}.Sanitize()+" IS "+literal); err != nil {
		return nil, err
	}
	return data, nil
}

func (p *Postgres) Filled(ctx context.Context) (*dataset.Data, error) {
	conn, err := pgx.Connect(ctx, p.SuperuserURL(superuser))
	if err != nil {
		return nil, err
	}
	defer func() { _ = conn.Close(context.WithoutCancel(ctx)) }()
	var note string
	err = conn.QueryRow(ctx, "SELECT coalesce(shobj_description(oid, 'pg_database'), '') FROM pg_database WHERE datname = $1", Database).Scan(&note)
	if errors.Is(err, pgx.ErrNoRows) || err == nil && note == "" {
		return nil, ErrNoData
	}
	if err != nil {
		return nil, err
	}
	var s stamp
	if err := json.Unmarshal([]byte(note), &s); err != nil {
		return nil, fmt.Errorf("load data stamp: %w", err)
	}
	if time.Since(s.Now) > freshFor {
		return nil, ErrNoData
	}
	return s.data(), nil
}

func (p *Postgres) Clone(ctx context.Context, database string, data *dataset.Data, sessions int) error {
	if err := p.Drop(ctx, database); err != nil {
		return err
	}
	if err := p.Create(ctx, database, Database); err != nil {
		return err
	}
	conn, err := pgx.Connect(ctx, p.OwnerURL(database))
	if err != nil {
		return err
	}
	defer func() { _ = conn.Close(context.WithoutCancel(ctx)) }()
	return data.WriteSessions(ctx, conn, time.Now(), sessions)
}
