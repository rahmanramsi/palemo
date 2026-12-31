package runtimestats

import (
	"context"
	"log/slog"
	"runtime/metrics"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	Interval = 30 * time.Second
	Message  = "runtime stats"

	goroutines = "/sched/goroutines:goroutines"
	heap       = "/memory/classes/heap/objects:bytes"
	megabyte   = 1 << 20
)

type Pool interface{ Stat() *pgxpool.Stat }

func Log(ctx context.Context, logger *slog.Logger, pool Pool, every time.Duration) {
	ticker := time.NewTicker(every)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			logger.LogAttrs(ctx, slog.LevelInfo, Message, read(pool.Stat())...)
		}
	}
}

func read(db *pgxpool.Stat) []slog.Attr {
	samples := []metrics.Sample{{Name: goroutines}, {Name: heap}}
	metrics.Read(samples)
	return []slog.Attr{
		slog.Uint64("goroutines", samples[0].Value.Uint64()), slog.Uint64("heap_mb", samples[1].Value.Uint64()/megabyte),
		slog.Int("db_acquired", int(db.AcquiredConns())), slog.Int("db_total", int(db.TotalConns())),
		slog.Int64("db_waits", db.EmptyAcquireCount()), slog.Int64("db_wait_ms", db.EmptyAcquireWaitTime().Milliseconds()),
	}
}
