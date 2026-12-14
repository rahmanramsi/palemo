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
// decision. The server installs one per request; for operations whose policy
// is ResHandler it fails the request (500) if the handler returns success
// without calling Require. It also records the divisions of the division
// write actions Require allowed, which handlers.Deps.InTx re-checks against
// the archive state inside the mutation transaction (WrittenDivisions).
type Check struct {
	done atomic.Bool
	mu   sync.Mutex
	divs []uuid.UUID
}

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
	d := Decide(p, a, res)
	if c, ok := ctx.Value(checkKey).(*Check); ok {
		c.done.Store(true)
		if d.Allowed() && divisionWrite(a) {
			c.mu.Lock()
			if !slices.Contains(c.divs, res.DivisionID) {
				c.divs = append(c.divs, res.DivisionID)
			}
			c.mu.Unlock()
		}
	}
	return d.Err()
}

// WrittenDivisions returns the divisions of the division write actions that
// Require allowed so far in this request (nil when none or no Check).
func WrittenDivisions(ctx context.Context) []uuid.UUID {
	c, ok := ctx.Value(checkKey).(*Check)
	if !ok {
		return nil
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	return slices.Clone(c.divs)
}
