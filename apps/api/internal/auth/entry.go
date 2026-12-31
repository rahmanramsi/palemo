package auth

import (
	"context"
	"errors"
	"sync/atomic"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/db"
)

const (
	entryMaxWait              = 1500 * time.Millisecond
	entryWaitersPerConnection = 50
)

type entryGate struct {
	waiting atomic.Int64
}

func (g *entryGate) acquire(ctx context.Context, pool *pgxpool.Pool) (*pgxpool.Conn, error) {
	defer g.waiting.Add(-1)
	if g.waiting.Add(1) > int64(pool.Config().MaxConns)*entryWaitersPerConnection {
		return nil, apperr.ErrOverloaded
	}
	short, cancel := context.WithTimeout(ctx, entryMaxWait)
	defer cancel()
	conn, err := pool.Acquire(short)
	switch {
	case err == nil:
		return conn, nil
	case ctx.Err() != nil:
		return nil, err
	case errors.Is(err, context.DeadlineExceeded):
		return nil, apperr.ErrOverloaded
	}
	return nil, db.ConnectionLost(ctx, true, err)
}
