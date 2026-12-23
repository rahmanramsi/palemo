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
	scope                 *ScopeResult
}

type ScopeResult struct {
	DivisionID uuid.UUID
	Role       DivisionRole
	TenantRole TenantRole
}

func WithCheck(ctx context.Context, c *Check) context.Context {
	return context.WithValue(ctx, checkKey, c)
}

func (c *Check) Done() bool { return c.done.Load() }

func (c *Check) Scoped() bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.scope != nil
}

func DivisionScope(ctx context.Context, divisionID uuid.UUID) (ScopeResult, error) {
	p, err := MustPrincipal(ctx)
	if err != nil {
		return ScopeResult{}, err
	}
	if !p.CanReadDivision(divisionID) {
		return ScopeResult{}, apperr.ErrNotFound
	}
	role, _ := p.RoleIn(divisionID)
	res := ScopeResult{DivisionID: divisionID, Role: role, TenantRole: p.TenantRole}
	c, ok := ctx.Value(checkKey).(*Check)
	if !ok {
		return res, nil
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	switch {
	case c.scope == nil:
		c.scope = &res
	case c.scope.DivisionID != divisionID:
		return ScopeResult{}, apperr.ErrNotFound
	}
	return *c.scope, nil
}

func ScopeFrom(ctx context.Context) (ScopeResult, bool) {
	c, ok := ctx.Value(checkKey).(*Check)
	if !ok {
		return ScopeResult{}, false
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.scope == nil {
		return ScopeResult{}, false
	}
	return *c.scope, true
}

func Require(ctx context.Context, a Action, res Resource) error {
	p, err := MustPrincipal(ctx)
	if err != nil {
		return err
	}
	c, tracked := ctx.Value(checkKey).(*Check)
	if tracked {
		c.done.Store(true)
	}
	if autoScoped(a) && res.DivisionID != uuid.Nil() {
		if _, err := DivisionScope(ctx, res.DivisionID); err != nil {
			return err
		}
	}
	d := Decide(p, a, res)
	if tracked && d.Allowed() && archiveGuardedWrite(a) {
		c.mu.Lock()
		if !slices.Contains(c.allowedWriteDivisions, res.DivisionID) {
			c.allowedWriteDivisions = append(c.allowedWriteDivisions, res.DivisionID)
		}
		c.mu.Unlock()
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
