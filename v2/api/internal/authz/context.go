package authz

import (
	"context"
	"sync/atomic"

	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
)

type ctxKey int

const (
	principalKey ctxKey = iota
	checkKey
)

// WithPrincipal returns ctx carrying p. Only the session middleware calls it.
func WithPrincipal(ctx context.Context, p Principal) context.Context {
	return context.WithValue(ctx, principalKey, p)
}

// PrincipalFrom returns the authenticated principal, if any.
func PrincipalFrom(ctx context.Context) (Principal, bool) {
	p, ok := ctx.Value(principalKey).(Principal)
	return p, ok
}

// MustPrincipal returns the principal or ErrUnauthenticated.
func MustPrincipal(ctx context.Context) (Principal, error) {
	p, ok := PrincipalFrom(ctx)
	if !ok {
		return Principal{}, apperr.ErrUnauthenticated
	}
	return p, nil
}

// Check records that a handler made its resource-level authorization
// decision. The server installs one per request for operations whose policy
// is ResHandler and fails the request (500) if the handler returns success
// without calling Require.
type Check struct{ done atomic.Bool }

// WithCheck returns ctx carrying c.
func WithCheck(ctx context.Context, c *Check) context.Context {
	return context.WithValue(ctx, checkKey, c)
}

// Done reports whether Require was called.
func (c *Check) Done() bool { return c.done.Load() }

// Require decides action on res for the principal in ctx and returns the
// mapped error (404 hide / 403 deny) or nil. Handlers of ResHandler
// operations must call it after loading the resource and before mutating
// or returning it.
func Require(ctx context.Context, a Action, res Resource) error {
	p, err := MustPrincipal(ctx)
	if err != nil {
		return err
	}
	if c, ok := ctx.Value(checkKey).(*Check); ok {
		c.done.Store(true)
	}
	return Decide(p, a, res).Err()
}
