package testdb

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	templatePrefix = "palemo_test_tpl_"
	clonePrefix    = "palemo_test_"
	maintenanceDB  = "postgres"
)

type DB struct {
	Name  string
	App   *pgxpool.Pool
	Owner *pgxpool.Pool

	appURL string
}

func (d *DB) AppURL() string { return d.appURL }

var (
	setupOnce            sync.Once
	setupErr             error
	ownerMaintenancePool *pgxpool.Pool
	ownerBase            *url.URL
	appBase              *url.URL
	tplName              string
)

func New(t testing.TB) *DB {
	t.Helper()
	setupOnce.Do(func() { setupErr = setup() })
	if setupErr != nil {
		if os.Getenv("TEST_DB_SKIP_UNAVAILABLE") == "1" && errors.Is(setupErr, errUnavailable) {
			t.Skipf("testdb: %v (TEST_DB_SKIP_UNAVAILABLE=1)", setupErr)
		}
		t.Fatalf("testdb: %v\nStart Postgres with `make db-up` (compose project palemo_v2, port 55432), or set TEST_DB_SKIP_UNAVAILABLE=1 to skip.", setupErr)
	}

	name := clonePrefix + randHex(8)
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	if _, err := ownerMaintenancePool.Exec(ctx, "CREATE DATABASE "+pgx.Identifier{name}.Sanitize()+" TEMPLATE "+pgx.Identifier{tplName}.Sanitize()); err != nil {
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
		if _, err := ownerMaintenancePool.Exec(ctx, "DROP DATABASE IF EXISTS "+pgx.Identifier{name}.Sanitize()); err != nil {
			t.Errorf("testdb: drop %s: %v", name, err)
		}
	})

	d.appURL = withDB(appBase, name)
	var err error
	if d.App, err = newPool(ctx, d.appURL, 4); err != nil {
		t.Fatalf("testdb: app pool: %v", err)
	}
	if d.Owner, err = newPool(ctx, withDB(ownerBase, name), 2); err != nil {
		t.Fatalf("testdb: owner pool: %v", err)
	}
	return d
}

func (d *DB) Seed(t testing.TB, tenantID uuid.UUID, fn func(tx pgx.Tx) error) {
	t.Helper()
	ctx := context.Background()
	err := pgx.BeginFunc(ctx, d.Owner, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT set_config('app.tenant_id', $1, true)`, tenantID.String()); err != nil {
			return err
		}
		return fn(tx)
	})
	if err != nil {
		t.Fatalf("testdb: seed: %v", err)
	}
}

func (d *DB) SeedTenant(t testing.TB, name string) uuid.UUID {
	t.Helper()
	id := uuid.NewV7()
	d.Seed(t, id, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `INSERT INTO tenants (id, name) VALUES ($1, $2)`, id, name)
		return err
	})
	return id
}

var errUnavailable = errors.New("postgres unavailable")

func setup() error {
	root, err := moduleRoot()
	if err != nil {
		return err
	}
	dotenvDefaultsNotProcessEnv, err := loadDotenv(root)
	if err != nil {
		return err
	}
	if ownerBase, err = parseURL("TEST_DB_OWNER_URL", dotenvDefaultsNotProcessEnv["MIGRATE_DATABASE_URL"]); err != nil {
		return err
	}
	if appBase, err = parseURL("TEST_DB_APP_URL", dotenvDefaultsNotProcessEnv["DATABASE_URL"]); err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()

	ownerMaintenancePool, err = newPool(ctx, withDB(ownerBase, maintenanceDB), 4)
	if err != nil {
		return fmt.Errorf("%w: connect as owner to %s: %v", errUnavailable, ownerBase.Redacted(), err) //nolint:errorlint
	}

	files, hash, err := migrations()
	if err != nil {
		return err
	}
	tplName = templatePrefix + hash
	return ensureTemplate(ctx, files)
}

func parseURL(env, def string) (*url.URL, error) {
	raw := os.Getenv(env)
	if raw == "" {
		raw = def
	}
	if raw == "" {
		return nil, fmt.Errorf("%s is not set and no default was found in .env/.env.example", env)
	}
	u, err := url.Parse(raw)
	if err != nil || (u.Scheme != "postgres" && u.Scheme != "postgresql") {
		return nil, fmt.Errorf("%s must be a postgres:// URL", env)
	}
	if p := u.Port(); p == "" || p == "5432" {
		return nil, fmt.Errorf("%s must name an explicit port other than 5432 (legacy Postgres); use 55432 from compose.yaml", env)
	}
	return u, nil
}

func withDB(base *url.URL, name string) string {
	u := *base
	u.Path = "/" + name
	return u.String()
}

func newPool(ctx context.Context, connURL string, maxConns int32) (*pgxpool.Pool, error) {
	cfg, err := pgxpool.ParseConfig(connURL)
	if err != nil {
		return nil, errors.New("invalid connection string")
	}
	cfg.MaxConns = maxConns
	cfg.ConnConfig.ConnectTimeout = 5 * time.Second
	cfg.ConnConfig.RuntimeParams["application_name"] = "palemo-testdb"
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, err
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, err
	}
	return pool, nil
}

type migration struct {
	name string
	sql  string
}

func migrations() ([]migration, string, error) {
	root, err := moduleRoot()
	if err != nil {
		return nil, "", err
	}
	dir := filepath.Join(root, "db", "migrations")
	paths, err := filepath.Glob(filepath.Join(dir, "*.up.sql"))
	if err != nil || len(paths) == 0 {
		return nil, "", fmt.Errorf("no migrations found in %s", dir)
	}
	slices.Sort(paths)
	h := sha256.New()
	out := make([]migration, 0, len(paths))
	for _, p := range paths {
		b, err := os.ReadFile(p) //nolint:gosec
		if err != nil {
			return nil, "", err
		}
		name := filepath.Base(p)
		if strings.Contains(strings.ToUpper(string(b)), "CONCURRENTLY") {
			return nil, "", fmt.Errorf("%s: CONCURRENTLY migrations are not supported by testdb yet", name)
		}
		fmt.Fprintf(h, "%s\x00%d\x00", name, len(b))
		h.Write(b)
		out = append(out, migration{name: name, sql: string(b)})
	}
	return out, hex.EncodeToString(h.Sum(nil))[:16], nil
}

func ensureTemplate(ctx context.Context, files []migration) error {
	conn, err := ownerMaintenancePool.Acquire(ctx)
	if err != nil {
		return fmt.Errorf("%w: %v", errUnavailable, err) //nolint:errorlint
	}
	defer conn.Release()

	sum := sha256.Sum256([]byte("palemo-testdb-template"))
	templateBuildLockKey := int64(binary.BigEndian.Uint64(sum[:8])) //nolint:gosec
	if _, err := conn.Exec(ctx, `SELECT pg_advisory_lock($1)`, templateBuildLockKey); err != nil {
		return fmt.Errorf("advisory lock: %w", err)
	}
	defer func() {
		_, _ = conn.Exec(context.WithoutCancel(ctx), `SELECT pg_advisory_unlock($1)`, templateBuildLockKey)
	}()

	var isTemplate *bool
	err = conn.QueryRow(ctx, `SELECT datistemplate FROM pg_database WHERE datname = $1`, tplName).Scan(&isTemplate)
	alreadyBuilt := err == nil && isTemplate != nil && *isTemplate
	leftHalfBuiltByCrashedRun := err == nil
	switch {
	case alreadyBuilt:
		return nil
	case leftHalfBuiltByCrashedRun:
		if _, err := conn.Exec(ctx, "DROP DATABASE "+pgx.Identifier{tplName}.Sanitize()); err != nil {
			return fmt.Errorf("drop incomplete template: %w", err)
		}
	case !errors.Is(err, pgx.ErrNoRows):
		return fmt.Errorf("look up template: %w", err)
	}

	dropStaleTemplates(ctx, conn.Conn())

	ident := pgx.Identifier{tplName}.Sanitize()
	if _, err := conn.Exec(ctx, "CREATE DATABASE "+ident); err != nil {
		return fmt.Errorf("create template: %w", err)
	}
	if err := applyMigrations(ctx, withDB(ownerBase, tplName), files); err != nil {
		_, _ = conn.Exec(ctx, "DROP DATABASE IF EXISTS "+ident)
		return err
	}
	if _, err := conn.Exec(ctx, "ALTER DATABASE "+ident+" WITH IS_TEMPLATE true ALLOW_CONNECTIONS false"); err != nil {
		return fmt.Errorf("mark template: %w", err)
	}
	return nil
}

func dropStaleTemplates(ctx context.Context, conn *pgx.Conn) {
	rows, err := conn.Query(ctx, `SELECT datname FROM pg_database WHERE datname LIKE $1 AND datname <> $2`,
		templatePrefix+"%", tplName)
	if err != nil {
		return
	}
	names, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return
	}
	for _, n := range names {
		id := pgx.Identifier{n}.Sanitize()
		_, _ = conn.Exec(ctx, "ALTER DATABASE "+id+" WITH IS_TEMPLATE false")
		_, _ = conn.Exec(ctx, "DROP DATABASE IF EXISTS "+id)
	}
}

func applyMigrations(ctx context.Context, connURL string, files []migration) error {
	conn, err := pgx.Connect(ctx, connURL)
	if err != nil {
		return fmt.Errorf("connect to template: %w", err)
	}
	defer func() { _ = conn.Close(context.WithoutCancel(ctx)) }()
	for _, m := range files {
		if _, err := conn.Exec(ctx, m.sql, pgx.QueryExecModeSimpleProtocol); err != nil {
			return fmt.Errorf("apply %s: %w", m.name, err)
		}
	}
	return nil
}

func moduleRoot() (string, error) {
	_, self, _, ok := runtime.Caller(0)
	if !ok {
		return "", errors.New("locate testdb source")
	}
	return filepath.Join(filepath.Dir(self), "..", "..", ".."), nil
}

func loadDotenv(root string) (map[string]string, error) {
	var b []byte
	var err error
	for _, name := range []string{".env", ".env.example"} {
		b, err = os.ReadFile(filepath.Join(root, name)) //nolint:gosec
		if err == nil {
			break
		}
		if !errors.Is(err, os.ErrNotExist) {
			return nil, fmt.Errorf("read %s: %w", name, err)
		}
	}
	vals := map[string]string{}
	if b == nil {
		return vals, nil
	}
	for line := range strings.Lines(string(b)) {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		k, v, ok := strings.Cut(line, "=")
		if ok {
			vals[strings.TrimSpace(strings.TrimPrefix(k, "export "))] = strings.TrimSpace(v)
		}
	}
	return vals, nil
}

func randHex(n int) string {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}
