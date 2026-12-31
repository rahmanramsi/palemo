package stack

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io/fs"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

const (
	Container = "siap_load_pg"
	Database  = "palemo_load"

	memoryLimit = "512m"
	sharedLimit = "128m"

	superuser    = "postgres"
	owner        = "palemo_owner"
	app          = "palemo_app"
	localOnly    = "load"
	startTimeout = time.Minute
	pollEvery    = 200 * time.Millisecond
)

var (
	ErrNotRunning = errors.New("the load database is not running: start it with loadtest env up")

	imageLine = regexp.MustCompile(`image:\s*(postgres:[^\s]+)`)
	loadName  = regexp.MustCompile(`^palemo_load[a-z0-9_]*$`)
)

type Postgres struct{ address string }

func docker(ctx context.Context, args ...string) (string, error) {
	var out, problem bytes.Buffer
	c := exec.CommandContext(ctx, "docker", args...) //nolint:gosec
	c.Stdout, c.Stderr = &out, &problem
	if err := c.Run(); err != nil {
		return "", fmt.Errorf("docker %s: %w: %s", args[0], err, strings.TrimSpace(problem.String()))
	}
	return strings.TrimSpace(out.String()), nil
}

func image(root string) (string, error) {
	raw, err := os.ReadFile(filepath.Join(root, "compose.yaml")) //nolint:gosec
	if err != nil {
		return "", err
	}
	m := imageLine.FindSubmatch(raw)
	if m == nil {
		return "", errors.New("compose.yaml names no postgres image")
	}
	return string(m[1]), nil
}

func Find(ctx context.Context) (*Postgres, error) {
	address, err := docker(ctx, "port", Container, "5432/tcp")
	if err != nil || address == "" {
		return nil, ErrNotRunning
	}
	first, _, _ := strings.Cut(address, "\n")
	return &Postgres{address: first}, nil
}

func Up(ctx context.Context, root string) (*Postgres, error) {
	if p, err := Find(ctx); err == nil {
		return p, p.wait(ctx)
	}
	name, err := image(root)
	if err != nil {
		return nil, err
	}
	roles, err := filepath.Abs(filepath.Join(root, "deploy", "postgres", "initdb"))
	if err != nil {
		return nil, err
	}
	_, err = docker(ctx, "run", "-d", "--name", Container, "--memory", memoryLimit, "--shm-size", sharedLimit, "-p", "127.0.0.1:0:5432",
		"-e", "POSTGRES_PASSWORD="+localOnly, "-e", "PALEMO_OWNER_PASSWORD="+localOnly, "-e", "PALEMO_APP_PASSWORD="+localOnly,
		"-v", roles+":/docker-entrypoint-initdb.d:ro", name, "postgres", "-c", "shared_preload_libraries=pg_stat_statements,auto_explain")
	if err != nil {
		return nil, err
	}
	p, err := Find(ctx)
	if err != nil {
		return nil, err
	}
	return p, p.wait(ctx)
}

func Down(ctx context.Context) error {
	if _, err := docker(ctx, "container", "inspect", Container); err != nil {
		return nil //nolint:nilerr
	}
	_, err := docker(ctx, "rm", "-f", "-v", Container)
	return err
}

func (p *Postgres) wait(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, startTimeout)
	defer cancel()
	for {
		err := p.Superuser(ctx, superuser, "SELECT 1")
		if err == nil {
			return nil
		}
		select {
		case <-ctx.Done():
			return fmt.Errorf("the load database did not start: %w", err)
		case <-time.After(pollEvery):
		}
	}
}

func (p *Postgres) Address() string { return p.address }

func (p *Postgres) url(user, database, address string) string {
	u := url.URL{Scheme: "postgres", User: url.UserPassword(user, localOnly), Host: address, Path: database, RawQuery: "sslmode=disable"}
	return u.String()
}

func (p *Postgres) SuperuserURL(database string) string {
	return p.url(superuser, database, p.address)
}
func (p *Postgres) OwnerURL(database string) string { return p.url(owner, database, p.address) }
func (p *Postgres) AppURL(database string) string   { return p.url(app, database, p.address) }

func (p *Postgres) AppURLThrough(address, database string) string {
	return p.url(app, database, address)
}

func execAll(ctx context.Context, connection string, statements ...string) error {
	conn, err := pgx.Connect(ctx, connection)
	if err != nil {
		return err
	}
	defer func() { _ = conn.Close(context.WithoutCancel(ctx)) }()
	for _, s := range statements {
		if _, err := conn.Exec(ctx, s, pgx.QueryExecModeSimpleProtocol); err != nil {
			return err
		}
	}
	return nil
}

func (p *Postgres) Superuser(ctx context.Context, database string, statements ...string) error {
	return execAll(ctx, p.SuperuserURL(database), statements...)
}

func (p *Postgres) Exists(ctx context.Context, database string) (bool, error) {
	conn, err := pgx.Connect(ctx, p.SuperuserURL(superuser))
	if err != nil {
		return false, err
	}
	defer func() { _ = conn.Close(context.WithoutCancel(ctx)) }()
	var found bool
	err = conn.QueryRow(ctx, "SELECT EXISTS (SELECT 1 FROM pg_database WHERE datname = $1)", database).Scan(&found)
	return found, err
}

func (p *Postgres) Drop(ctx context.Context, database string) error {
	if !loadName.MatchString(database) {
		return fmt.Errorf("refusing to drop %q", database)
	}
	return p.Superuser(ctx, superuser, "DROP DATABASE IF EXISTS "+pgx.Identifier{database}.Sanitize()+" WITH (FORCE)")
}

func (p *Postgres) Create(ctx context.Context, database, template string) error {
	if !loadName.MatchString(database) {
		return fmt.Errorf("refusing to create %q", database)
	}
	name := pgx.Identifier{database}.Sanitize()
	strategy := ""
	if template != "template0" {
		strategy = " STRATEGY FILE_COPY"
	}
	err := p.Superuser(ctx, superuser,
		"CREATE DATABASE "+name+" TEMPLATE "+pgx.Identifier{template}.Sanitize()+strategy+" OWNER "+owner,
		"REVOKE ALL ON DATABASE "+name+" FROM PUBLIC", "GRANT CONNECT, TEMPORARY ON DATABASE "+name+" TO "+app)
	if err != nil {
		return err
	}
	return p.Superuser(ctx, database, "ALTER SCHEMA public OWNER TO "+owner, "REVOKE CREATE ON SCHEMA public FROM PUBLIC",
		"GRANT USAGE ON SCHEMA public TO "+app, "CREATE EXTENSION IF NOT EXISTS pg_stat_statements")
}

func (p *Postgres) Migrate(ctx context.Context, root, database string) error {
	dir := os.DirFS(filepath.Join(root, "db", "migrations"))
	names, err := fs.Glob(dir, "*.up.sql")
	if err != nil {
		return err
	}
	slices.Sort(names)
	statements := make([]string, len(names))
	for i, name := range names {
		raw, err := fs.ReadFile(dir, name)
		if err != nil {
			return err
		}
		statements[i] = string(raw)
	}
	return execAll(ctx, p.OwnerURL(database), statements...)
}
