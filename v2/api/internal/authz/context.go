package authz

import (
	"context"
	"slices"
	"sync"
	"sync/atomic"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
)

type ctxKey int

const (
	principalKey ctxKey = iota
	checkKey
)

func WithPrincipal(ctx context.Context, p Principal) context.Context {
	return context.WithValue(ctx, principalKey, p)
}

func PrincipalFrom(ctx context.Context) (Principal, bool) {
	p, ok := ctx.Value(principalKey).(Principal)
	return p, ok
}

func MustPrincipal(ctx context.Context) (Principal, error) {
	p, ok := PrincipalFrom(ctx)
	if !ok {
		return Principal{}, apperr.ErrUnauthenticated
	}
	return p, nil
}

type Check struct {
	done                  atomic.Bool
	mu                    sync.Mutex
	allowedWriteDivisions []uuid.UUID
}

func WithCheck(ctx context.Context, c *Check) context.Context {
	return context.WithValue(ctx, checkKey, c)
}

func (c *Check) Done() bool { return c.done.Load() }

func Require(ctx context.Context, a Action, res Resource) error {
	p, err := MustPrincipal(ctx)
	if err != nil {
		return err
	}
	d := Decide(p, a, res)
	if c, ok := ctx.Value(checkKey).(*Check); ok {
		c.done.Store(true)
		if d.Allowed() && archiveGuardedWrite(a) {
			c.mu.Lock()
			if !slices.Contains(c.allowedWriteDivisions, res.DivisionID) {
				c.allowedWriteDivisions = append(c.allowedWriteDivisions, res.DivisionID)
			}
			c.mu.Unlock()
		}
	}
	return d.Err()
}

func WrittenDivisions(ctx context.Context) []uuid.UUID {
	c, ok := ctx.Value(checkKey).(*Check)
	if !ok {
		return nil
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	return slices.Clone(c.allowedWriteDivisions)
}
