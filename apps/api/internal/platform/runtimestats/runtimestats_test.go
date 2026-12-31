package runtimestats

import (
	"bytes"
	"context"
	"encoding/json/v2"
	"log/slog"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

func TestLogWritesNumbersOnly(t *testing.T) {
	pool, err := pgxpool.New(t.Context(), "postgres://nobody@127.0.0.1:1/none")
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	var out bytes.Buffer
	synctest.Test(t, func(t *testing.T) {
		ctx, stop := context.WithTimeout(t.Context(), 2*Interval+time.Second)
		defer stop()
		Log(ctx, slog.New(slog.NewJSONHandler(&out, nil)), pool, Interval)
	})
	lines := strings.Split(strings.TrimSpace(out.String()), "\n")
	if len(lines) != 2 {
		t.Fatalf("%d lines in two intervals", len(lines))
	}
	var got map[string]any
	if err := json.Unmarshal([]byte(lines[0]), &got); err != nil {
		t.Fatal(err)
	}
	for _, key := range []string{"goroutines", "heap_mb", "db_acquired", "db_total", "db_waits", "db_wait_ms"} {
		if _, ok := got[key].(float64); !ok {
			t.Errorf("%s = %v, want a number", key, got[key])
		}
	}
	if n, _ := got["goroutines"].(float64); n < 1 {
		t.Errorf("goroutines = %v", n)
	}
}
