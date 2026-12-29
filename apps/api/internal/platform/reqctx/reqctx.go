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

func WithRequestID(ctx context.Context, id string) context.Context {
	return context.WithValue(ctx, requestIDKey, id)
}

func RequestID(ctx context.Context) string {
	id, _ := ctx.Value(requestIDKey).(string)
	return id
}

func WithTenantID(ctx context.Context, id uuid.UUID) context.Context {
	return context.WithValue(ctx, tenantIDKey, id)
}

func TenantID(ctx context.Context) (uuid.UUID, bool) {
	id, ok := ctx.Value(tenantIDKey).(uuid.UUID)
	return id, ok
}

func WithActorID(ctx context.Context, id uuid.UUID) context.Context {
	return context.WithValue(ctx, actorIDKey, id)
}

func ActorID(ctx context.Context) (uuid.UUID, bool) {
	id, ok := ctx.Value(actorIDKey).(uuid.UUID)
	return id, ok
}

type Info struct {
	mu        sync.Mutex
	tenantID  uuid.UUID
	actorID   uuid.UUID
	hasActor  bool
	hasTenant bool
	route     string
}

func WithInfo(ctx context.Context) (context.Context, *Info) {
	info := &Info{}
	return context.WithValue(ctx, infoKey, info), info
}

func InfoFrom(ctx context.Context) *Info {
	info, _ := ctx.Value(infoKey).(*Info)
	return info
}

func (i *Info) SetIdentity(tenantID, actorID uuid.UUID) {
	if i == nil {
		return
	}
	i.mu.Lock()
	i.tenantID, i.actorID, i.hasTenant, i.hasActor = tenantID, actorID, true, true
	i.mu.Unlock()
}

func (i *Info) SetRoute(pattern string) {
	if i == nil {
		return
	}
	i.mu.Lock()
	i.route = pattern
	i.mu.Unlock()
}

func (i *Info) Tenant() (uuid.UUID, bool) {
	if i == nil {
		return uuid.UUID{}, false
	}
	i.mu.Lock()
	defer i.mu.Unlock()
	return i.tenantID, i.hasTenant
}

func (i *Info) Actor() (uuid.UUID, bool) {
	if i == nil {
		return uuid.UUID{}, false
	}
	i.mu.Lock()
	defer i.mu.Unlock()
	return i.actorID, i.hasActor
}

func (i *Info) Route() string {
	if i == nil {
		return ""
	}
	i.mu.Lock()
	defer i.mu.Unlock()
	return i.route
}
