// Package reqctx carries request-scoped identifiers in context.Context.
//
// Values here are set only by server middleware (request ID middleware, the
// session middleware in phase 1). They are used for logging and audit; they
// must never be populated from client-supplied tenant/actor identifiers.
package reqctx

import (
	"context"
	"sync"
	"uuid"
)

type ctxKey int

const (
	requestIDKey ctxKey = iota
	tenantIDKey
	actorIDKey
	infoKey
)

// WithRequestID returns ctx carrying the request ID.
func WithRequestID(ctx context.Context, id string) context.Context {
	return context.WithValue(ctx, requestIDKey, id)
}

// RequestID returns the request ID or "" when absent.
func RequestID(ctx context.Context) string {
	id, _ := ctx.Value(requestIDKey).(string)
	return id
}

// WithTenantID returns ctx carrying the authenticated tenant ID (log/audit use).
func WithTenantID(ctx context.Context, id uuid.UUID) context.Context {
	return context.WithValue(ctx, tenantIDKey, id)
}

// TenantID returns the authenticated tenant ID, if any.
func TenantID(ctx context.Context) (uuid.UUID, bool) {
	id, ok := ctx.Value(tenantIDKey).(uuid.UUID)
	return id, ok
}

// WithActorID returns ctx carrying the authenticated actor (user) ID.
func WithActorID(ctx context.Context, id uuid.UUID) context.Context {
	return context.WithValue(ctx, actorIDKey, id)
}

// ActorID returns the authenticated actor ID, if any.
func ActorID(ctx context.Context) (uuid.UUID, bool) {
	id, ok := ctx.Value(actorIDKey).(uuid.UUID)
	return id, ok
}

// Info is a mutable per-request holder placed in the context by the
// outermost (request ID) middleware. Inner middleware fills it (the session
// middleware sets tenant/actor, the server sets the matched route pattern)
// so outer middleware — the access log and panic recovery, which only see
// the outer request context — can still log them. Values come only from
// server-side resolution, never from client-supplied identifiers. Safe for
// concurrent use.
type Info struct {
	mu        sync.Mutex
	tenantID  uuid.UUID
	actorID   uuid.UUID
	hasActor  bool
	hasTenant bool
	route     string
}

// WithInfo returns ctx carrying a new, empty Info and the holder itself.
func WithInfo(ctx context.Context) (context.Context, *Info) {
	info := &Info{}
	return context.WithValue(ctx, infoKey, info), info
}

// InfoFrom returns the request's Info holder, or nil when absent.
func InfoFrom(ctx context.Context) *Info {
	info, _ := ctx.Value(infoKey).(*Info)
	return info
}

// SetIdentity records the authenticated tenant and actor. Nil-safe.
func (i *Info) SetIdentity(tenantID, actorID uuid.UUID) {
	if i == nil {
		return
	}
	i.mu.Lock()
	i.tenantID, i.actorID, i.hasTenant, i.hasActor = tenantID, actorID, true, true
	i.mu.Unlock()
}

// SetRoute records the matched route pattern (e.g. "GET /api/v1/me"). Nil-safe.
func (i *Info) SetRoute(pattern string) {
	if i == nil {
		return
	}
	i.mu.Lock()
	i.route = pattern
	i.mu.Unlock()
}

// Tenant returns the recorded tenant ID, if any. Nil-safe.
func (i *Info) Tenant() (uuid.UUID, bool) {
	if i == nil {
		return uuid.UUID{}, false
	}
	i.mu.Lock()
	defer i.mu.Unlock()
	return i.tenantID, i.hasTenant
}

// Actor returns the recorded actor ID, if any. Nil-safe.
func (i *Info) Actor() (uuid.UUID, bool) {
	if i == nil {
		return uuid.UUID{}, false
	}
	i.mu.Lock()
	defer i.mu.Unlock()
	return i.actorID, i.hasActor
}

// Route returns the recorded route pattern ("" when none). Nil-safe.
func (i *Info) Route() string {
	if i == nil {
		return ""
	}
	i.mu.Lock()
	defer i.mu.Unlock()
	return i.route
}
