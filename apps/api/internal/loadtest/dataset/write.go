package dataset

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"iter"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/objectstore"
)

const (
	SessionLifetime = 7 * 24 * time.Hour
	firstRows       = 2000
)

var (
	loadDatabase = regexp.MustCompile(`^palemo_(load|test)[a-z0-9_]*$`)
	largeTables  = []string{"audit_events", "notifications"}
)

var (
	ErrDatabaseName = errors.New("dataset: only databases named palemo_load* may be filled")
	ErrNotEmpty     = errors.New("dataset: the database already holds an organization")
)

func (d *Data) Fingerprint() string {
	h := sha256.New()
	for _, t := range d.Tables() {
		fmt.Fprintf(h, "%s%v\n", t.Name, t.Columns)
		for row := range t.Rows {
			fmt.Fprintf(h, "%v\n", row)
		}
	}
	return hex.EncodeToString(h.Sum(nil))
}

func Write(ctx context.Context, conn *pgx.Conn, data ...*Data) error {
	if !loadDatabase.MatchString(conn.Config().Database) {
		return fmt.Errorf("%w: %q", ErrDatabaseName, conn.Config().Database)
	}
	var used bool
	if err := conn.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM maint_list_tenants(NULL, 1, false))`).Scan(&used); err != nil {
		return fmt.Errorf("dataset: check for existing data: %w", err)
	}
	if used {
		return ErrNotEmpty
	}
	for _, d := range data {
		if err := d.write(ctx, conn); err != nil {
			return err
		}
	}
	_, err := conn.Exec(ctx, "VACUUM (ANALYZE)")
	return err
}

func (d *Data) write(ctx context.Context, conn *pgx.Conn) error {
	return pgx.BeginFunc(ctx, conn, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT set_config('app.tenant_id', $1, true)`, d.Tenant.String()); err != nil {
			return fmt.Errorf("dataset: tenant: %w", err)
		}
		if _, err := tx.Exec(ctx, "SET LOCAL enable_seqscan = off"); err != nil {
			return fmt.Errorf("dataset: index use in triggers: %w", err)
		}
		signals, err := signalTriggers(ctx, tx)
		if err != nil {
			return err
		}
		if err := switchTriggers(ctx, tx, signals, "DISABLE"); err != nil {
			return err
		}
		for _, t := range d.Tables() {
			fill := copyThroughStaging
			if slices.Contains(largeTables, t.Name) {
				fill = withoutIndexes
			}
			if err := fill(ctx, tx, t); err != nil {
				return fmt.Errorf("dataset: fill %s: %w", t.Name, err)
			}
		}
		if _, err := tx.Exec(ctx, "SET CONSTRAINTS ALL IMMEDIATE"); err != nil {
			return fmt.Errorf("dataset: constraints: %w", err)
		}
		return switchTriggers(ctx, tx, signals, "ENABLE")
	})
}

func copyThroughStaging(ctx context.Context, tx pgx.Tx, t Table) error {
	columns := make([]string, len(t.Columns))
	for i, c := range t.Columns {
		columns[i] = pgx.Identifier{c}.Sanitize()
	}
	list, target := strings.Join(columns, ", "), pgx.Identifier{t.Name}.Sanitize()
	if _, err := tx.Exec(ctx, "CREATE TEMP TABLE staging ON COMMIT DROP AS SELECT "+list+" FROM "+target+" WITH NO DATA"); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, "ALTER TABLE staging ADD COLUMN staging_row bigserial"); err != nil {
		return err
	}
	next, stop := iter.Pull(t.Rows)
	defer stop()
	count, err := tx.CopyFrom(ctx, pgx.Identifier{"staging"}, t.Columns, pgx.CopyFromFunc(func() ([]any, error) {
		row, _ := next()
		return row, nil
	}))
	if err != nil {
		return err
	}
	insert := "INSERT INTO " + target + " (" + list + ") SELECT " + list + " FROM staging WHERE staging_row "
	if _, err := tx.Exec(ctx, insert+"<= $1", firstRows); err != nil {
		return err
	}
	if count > firstRows {
		if _, err := tx.Exec(ctx, "ANALYZE"); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, insert+"> $1", firstRows); err != nil {
			return err
		}
	}
	_, err = tx.Exec(ctx, "DROP TABLE staging")
	return err
}

func withoutIndexes(ctx context.Context, tx pgx.Tx, t Table) error {
	rows, err := tx.Query(ctx, `SELECT i.indexrelid::regclass::text, pg_get_indexdef(i.indexrelid) FROM pg_index i
WHERE i.indrelid = $1::regclass AND NOT EXISTS (SELECT 1 FROM pg_constraint c WHERE c.conindid = i.indexrelid) ORDER BY 1`, t.Name)
	if err != nil {
		return err
	}
	type index struct{ Name, Definition string }
	indexes, err := pgx.CollectRows(rows, pgx.RowToStructByPos[index])
	if err != nil {
		return err
	}
	for _, i := range indexes {
		if _, err := tx.Exec(ctx, "DROP INDEX "+i.Name); err != nil {
			return err
		}
	}
	if err := copyThroughStaging(ctx, tx, t); err != nil {
		return err
	}
	for _, i := range indexes {
		if _, err := tx.Exec(ctx, i.Definition); err != nil {
			return err
		}
	}
	return nil
}

type trigger struct{ table, name string }

func signalTriggers(ctx context.Context, tx pgx.Tx) ([]trigger, error) {
	rows, err := tx.Query(ctx, `SELECT c.relname, t.tgname FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
JOIN pg_proc p ON p.oid = t.tgfoid JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND NOT t.tgisinternal AND p.proname LIKE 'palemo\_signal\_%' ORDER BY 1, 2`)
	if err != nil {
		return nil, fmt.Errorf("dataset: list signal triggers: %w", err)
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (trigger, error) {
		var t trigger
		err := r.Scan(&t.table, &t.name)
		return t, err
	})
}

func switchTriggers(ctx context.Context, tx pgx.Tx, triggers []trigger, action string) error {
	for _, t := range triggers {
		sql := "ALTER TABLE " + pgx.Identifier{t.table}.Sanitize() + " " + action + " TRIGGER " + pgx.Identifier{t.name}.Sanitize()
		if _, err := tx.Exec(ctx, sql); err != nil {
			return fmt.Errorf("dataset: %s %s: %w", action, t.name, err)
		}
	}
	return nil
}

func (d *Data) SessionToken(user, session int) string {
	return d.src.token("session", user*100+session)
}

func (d *Data) WriteSessions(ctx context.Context, conn *pgx.Conn, now time.Time, perUser int) error {
	return pgx.BeginFunc(ctx, conn, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT set_config('app.tenant_id', $1, true)`, d.Tenant.String()); err != nil {
			return fmt.Errorf("dataset: tenant: %w", err)
		}
		if _, err := tx.Exec(ctx, `DELETE FROM sessions WHERE tenant_id = $1`, d.Tenant); err != nil {
			return fmt.Errorf("dataset: clear sessions: %w", err)
		}
		var rows [][]any
		for u, user := range d.Users {
			for n := range perUser {
				hash := sha256.Sum256([]byte(d.SessionToken(u, n)))
				rows = append(rows, []any{hash[:], d.Tenant, user.ID, now, now.Add(SessionLifetime), now.Add(SessionLifetime)})
			}
		}
		_, err := tx.CopyFrom(ctx, pgx.Identifier{"sessions"},
			[]string{"token_hash", "tenant_id", "user_id", "created_at", "expires_at", "idle_expires_at"}, pgx.CopyFromRows(rows))
		if err != nil {
			return fmt.Errorf("dataset: sessions: %w", err)
		}
		return nil
	})
}

func (d *Data) Upload(ctx context.Context, store objectstore.Store) (int, error) {
	count := 0
	for o := range d.Objects() {
		if err := store.Put(ctx, o.Key, bytes.NewReader(o.Body), int64(len(o.Body)), o.ContentType); err != nil {
			return count, fmt.Errorf("dataset: upload: %w", err)
		}
		count++
	}
	return count, nil
}
