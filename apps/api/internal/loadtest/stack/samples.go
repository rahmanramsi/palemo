package stack

import (
	"context"
	"fmt"
	"strconv"
	"strings"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
)

type DatabaseStats struct {
	Active     int     `json:"active"`
	IdleInTx   int     `json:"idle_in_transaction"`
	LockWaits  int     `json:"lock_waits"`
	BlocksHit  int64   `json:"blocks_hit"`
	BlocksRead int64   `json:"blocks_read"`
	Commits    int64   `json:"commits"`
	CacheRatio float64 `json:"cache_percent"`
}

func (p *Postgres) Monitor(ctx context.Context) (*pgx.Conn, error) {
	return pgx.Connect(ctx, p.SuperuserURL(superuser))
}

func ReadStats(ctx context.Context, conn *pgx.Conn, database string) (DatabaseStats, error) {
	var s DatabaseStats
	err := conn.QueryRow(ctx, `SELECT count(*) FILTER (WHERE a.state = 'active'), count(*) FILTER (WHERE a.state LIKE 'idle in transaction%'),
count(*) FILTER (WHERE a.wait_event_type = 'Lock'), max(d.blks_hit), max(d.blks_read), max(d.xact_commit)
FROM pg_stat_database d LEFT JOIN pg_stat_activity a ON a.datid = d.datid AND a.usename = $2 WHERE d.datname = $1`, database, app).
		Scan(&s.Active, &s.IdleInTx, &s.LockWaits, &s.BlocksHit, &s.BlocksRead, &s.Commits)
	if total := s.BlocksHit + s.BlocksRead; total > 0 {
		s.CacheRatio = 100 * float64(s.BlocksHit) / float64(total)
	}
	return s, err
}

type Statement struct {
	Name    string  `json:"name"`
	Calls   int64   `json:"calls"`
	TotalMS float64 `json:"total_ms"`
	MeanMS  float64 `json:"mean_ms"`
}

func (p *Postgres) ResetStatements(ctx context.Context, database string) error {
	return p.Superuser(ctx, database, "SELECT pg_stat_statements_reset()")
}

func (p *Postgres) TopStatements(ctx context.Context, database string, limit int) ([]Statement, error) {
	conn, err := pgx.Connect(ctx, p.SuperuserURL(database))
	if err != nil {
		return nil, err
	}
	defer func() { _ = conn.Close(context.WithoutCancel(ctx)) }()
	rows, err := conn.Query(ctx, `SELECT left(split_part(regexp_replace(btrim(s.query, E' \n'), '^-- name: ', ''), E'\n', 1), 90), s.calls, s.total_exec_time, s.mean_exec_time
FROM pg_stat_statements s JOIN pg_database d ON d.oid = s.dbid WHERE d.datname = $1 AND s.toplevel ORDER BY s.total_exec_time DESC LIMIT $2`, database, limit)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[Statement])
}

func (p *Postgres) Missing(ctx context.Context, database, table string, ids []uuid.UUID) (int, error) {
	conn, err := pgx.Connect(ctx, p.SuperuserURL(database))
	if err != nil {
		return 0, err
	}
	defer func() { _ = conn.Close(context.WithoutCancel(ctx)) }()
	var stored int
	err = conn.QueryRow(ctx, "SELECT count(*) FROM "+pgx.Identifier{table}.Sanitize()+" WHERE id = ANY($1)", ids).Scan(&stored)
	return len(ids) - stored, err
}

type MachineUse struct {
	Database float64 `json:"load_database_cpu_percent"`
	Machine  float64 `json:"docker_machine_cpu_percent"`
}

type CPUClock struct {
	at       time.Time
	database float64
	busy     float64
	total    float64
}

const (
	microseconds = 1e6
	idleField    = 4
	iowaitField  = 5
	stolenField  = 8
)

func ReadCPU(ctx context.Context) (CPUClock, error) {
	out, err := docker(ctx, "exec", Container, "sh", "-c", "head -1 /sys/fs/cgroup/cpu.stat; head -1 /proc/stat")
	if err != nil {
		return CPUClock{}, err
	}
	return parseCPU(out, time.Now())
}

func parseCPU(out string, at time.Time) (CPUClock, error) {
	used, machine, _ := strings.Cut(strings.TrimSpace(out), "\n")
	own, found := strings.CutPrefix(used, "usage_usec ")
	fields := strings.Fields(machine)
	if !found || len(fields) <= stolenField || fields[0] != "cpu" {
		return CPUClock{}, fmt.Errorf("unexpected CPU counters %q", out)
	}
	c := CPUClock{at: at}
	var err error
	if c.database, err = strconv.ParseFloat(own, 64); err != nil {
		return CPUClock{}, err
	}
	for i, field := range fields[1 : stolenField+1] {
		ticks, err := strconv.ParseFloat(field, 64)
		if err != nil {
			return CPUClock{}, err
		}
		c.total += ticks
		if i+1 != idleField && i+1 != iowaitField {
			c.busy += ticks
		}
	}
	return c, nil
}

func (c CPUClock) Since(before CPUClock) MachineUse {
	const percent = 100
	var use MachineUse
	if seconds := c.at.Sub(before.at).Seconds(); seconds > 0 {
		use.Database = percent * (c.database - before.database) / microseconds / seconds
	}
	if ticks := c.total - before.total; ticks > 0 {
		use.Machine = percent * (c.busy - before.busy) / ticks
	}
	return use
}

type Sample struct {
	At       time.Time      `json:"at"`
	Phase    string         `json:"phase"`
	MemoryMB float64        `json:"memory_mb"`
	CPUCores float64        `json:"cpu_cores"`
	Streams  int64          `json:"streams"`
	Database *DatabaseStats `json:"database,omitzero"`
	Machine  *MachineUse    `json:"machine,omitzero"`
}
