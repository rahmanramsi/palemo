package auditview

import (
	"context"
	"errors"
	"maps"
	"slices"
	"strings"
	"time"
	"uuid"

	"encoding/json/v2"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/org"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/pagination"
)

// MaxRange is the longest from..to span accepted when both are given.
const MaxRange = 366 * 24 * time.Hour

// TxRunner runs fn in the caller's tenant transaction (handlers.Deps.InTx).
type TxRunner func(ctx context.Context, fn func(tx pgx.Tx) error) error

// Service implements the admin audit view. Tenant comes only from the
// session principal; every query filters tenant_id and runs under RLS.
type Service struct {
	InTx TxRunner
}

// Filter holds the listAuditEvents filters (nil = absent). Validated by the
// handler: EntityID implies EntityType; From < To.
type Filter struct {
	EntityType *string
	EntityID   *uuid.UUID
	ActorID    *uuid.UUID
	From       *time.Time
	To         *time.Time
}

// Event is one audit event with before/after already sanitized.
type Event struct {
	ID        uuid.UUID
	CreatedAt time.Time
	ActorType string
	ActorID   *uuid.UUID
	// Actor is the acting user (id, display name), LEFT JOINed in the same
	// query; nil for system events or an actor that no longer resolves.
	Actor      *org.Person
	Action     string
	EntityType string
	EntityID   *uuid.UUID
	RequestID  *string
	Before     map[string]any // nil = JSON null
	After      map[string]any
	// Refs names the records referenced by id in Before/After (never nil
	// after List/Get; see withRefs).
	Refs map[uuid.UUID]Ref
}

// Ref is a referenced record's kind (openapi AuditRefType) and name.
type Ref struct {
	Type, Name string
}

// MaxRefsPerEvent bounds the ids resolved per event (AuditEvent.refs
// maxProperties).
const MaxRefsPerEvent = 50

// refIDs returns the distinct ids referenced in e.Before then e.After
// (string values that are a UUID or start with "<uuid>:"), at most
// MaxRefsPerEvent, in a deterministic order (object keys sorted).
func refIDs(e Event) []uuid.UUID {
	var out []uuid.UUID
	seen := map[uuid.UUID]bool{}
	var walk func(v any)
	walk = func(v any) {
		if len(out) >= MaxRefsPerEvent {
			return
		}
		switch t := v.(type) {
		case map[string]any:
			for _, k := range slices.Sorted(maps.Keys(t)) {
				walk(t[k])
			}
		case []any:
			for _, x := range t {
				walk(x)
			}
		case string:
			if id, ok := refID(t); ok && !seen[id] {
				seen[id] = true
				out = append(out, id)
			}
		}
	}
	walk(e.Before)
	walk(e.After)
	return out
}

// refID parses "<uuid>" or "<uuid>:<suffix>" (e.g. people "<user id>:<role>").
func refID(s string) (uuid.UUID, bool) {
	const n = 36
	if len(s) < n || (len(s) > n && s[n] != ':') {
		return uuid.UUID{}, false
	}
	id, err := uuid.Parse(s[:n])
	if err != nil || id == uuid.Nil() {
		return uuid.UUID{}, false
	}
	return id, true
}

// withRefs fills Refs of every event with one query (tenant-scoped primary
// key lookups; ≤ MaxRefsPerEvent ids per event).
func withRefs(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, es []Event) error {
	per := make([][]uuid.UUID, len(es))
	all := []uuid.UUID{}
	seen := map[uuid.UUID]bool{}
	for i := range es {
		per[i] = refIDs(es[i])
		for _, id := range per[i] {
			if !seen[id] {
				seen[id] = true
				all = append(all, id)
			}
		}
	}
	names := map[uuid.UUID]Ref{}
	if len(all) > 0 {
		rows, err := qq.AuditRefNames(ctx, q.AuditRefNamesParams{TenantID: tenantID, Ids: all})
		if err != nil {
			return err
		}
		for _, r := range rows {
			// UUIDv7 ids are unique across tables; keep the first on a clash.
			if _, ok := names[r.ID]; !ok {
				names[r.ID] = Ref{Type: r.RefType, Name: r.Name}
			}
		}
	}
	for i := range es {
		e := &es[i]
		e.Refs = make(map[uuid.UUID]Ref, len(per[i]))
		for _, id := range per[i] {
			if r, ok := names[id]; ok {
				e.Refs[id] = r
			}
		}
	}
	return nil
}

// row is the common shape of every List* query row (identical columns).
type row = q.ListAuditEventsRow

var (
	negInf = pgtype.Timestamptz{InfinityModifier: pgtype.NegativeInfinity, Valid: true}
	posInf = pgtype.Timestamptz{InfinityModifier: pgtype.Infinity, Valid: true}
)

func ts(t *time.Time, dflt pgtype.Timestamptz) pgtype.Timestamptz {
	if t == nil {
		return dflt
	}
	return pgtype.Timestamptz{Time: *t, Valid: true}
}

func optID(id *uuid.UUID) string {
	if id == nil {
		return ""
	}
	return id.String()
}

func optTime(t *time.Time) string {
	if t == nil {
		return ""
	}
	return t.UTC().Format(time.RFC3339Nano)
}

func conv[R any](rs []R, f func(R) row) []row {
	out := make([]row, 0, len(rs))
	for _, r := range rs {
		out = append(out, f(r))
	}
	return out
}

// tighten narrows the plain [from, to) range to the keyset cursor so the
// index scan starts at the cursor, not at the range bound (otherwise every
// next page re-walks all rows above the cursor, like OFFSET). Forward
// ((t, id) < (at, id')): t <= at, so to = min(to, at + 1µs). Backward
// ((t, id) > (at, id')): from = max(from, at). Postgres stores µs.
func tighten(from, to, at pgtype.Timestamptz, backward bool) (pgtype.Timestamptz, pgtype.Timestamptz) {
	if at.InfinityModifier != pgtype.Finite || !at.Valid {
		return from, to
	}
	if backward {
		if from.InfinityModifier == pgtype.NegativeInfinity || (from.InfinityModifier == pgtype.Finite && from.Time.Before(at.Time)) {
			from = at
		}
		return from, to
	}
	up := pgtype.Timestamptz{Time: at.Time.Add(time.Microsecond), Valid: true}
	if to.InfinityModifier == pgtype.Infinity || (to.InfinityModifier == pgtype.Finite && up.Time.Before(to.Time)) {
		to = up
	}
	return from, to
}

// List returns one page of audit events, newest first (admin only).
func (s *Service) List(ctx context.Context, f Filter, lq org.ListQuery) (pagination.Page[Event], error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return pagination.Page[Event]{}, err
	}
	if err := authz.Require(ctx, authz.ActionAuditList, authz.Resource{}); err != nil {
		return pagination.Page[Event]{}, err
	}
	et := ""
	if f.EntityType != nil {
		et = *f.EntityType
	}
	fh := pagination.FilterHash("audit:created_at_desc_id_desc", pagination.Filters{
		"entity_type": et, "entity_id": optID(f.EntityID), "actor_id": optID(f.ActorID),
		"from": optTime(f.From), "to": optTime(f.To)})
	from, to := ts(f.From, negInf), ts(f.To, posInf)
	var out pagination.Page[Event]
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		key := func(r row) ([]string, uuid.UUID) {
			return []string{r.CreatedAt.Time.UTC().Format(time.RFC3339Nano)}, r.ID
		}
		fetch := func(after []string, id uuid.UUID, limit int32, backward bool) ([]row, error) {
			at := posInf
			if after != nil {
				if len(after) != 1 {
					return nil, pagination.ErrInvalidCursor
				}
				t, err := time.Parse(time.RFC3339Nano, after[0])
				if err != nil {
					return nil, pagination.ErrInvalidCursor
				}
				at = pgtype.Timestamptz{Time: t, Valid: true}
			}
			from, to := tighten(from, to, at, backward)
			tid := p.TenantID
			switch {
			case f.EntityID != nil: // entity index (+ actor residual filter)
				if !backward {
					rs, err := qq.ListAuditEventsByEntity(ctx, q.ListAuditEventsByEntityParams{TenantID: tid, EntityType: et,
						EntityID: f.EntityID, ActorID: f.ActorID, FromAt: from, ToAt: to, AfterAt: at, AfterID: id, RowLimit: limit})
					return conv(rs, func(r q.ListAuditEventsByEntityRow) row { return row(r) }), err
				}
				rs, err := qq.ListAuditEventsByEntityBefore(ctx, q.ListAuditEventsByEntityBeforeParams{TenantID: tid, EntityType: et,
					EntityID: f.EntityID, ActorID: f.ActorID, FromAt: from, ToAt: to, BeforeAt: at, BeforeID: id, RowLimit: limit})
				return conv(rs, func(r q.ListAuditEventsByEntityBeforeRow) row { return row(r) }), err
			case f.ActorID != nil && f.EntityType != nil: // actor+type index
				if !backward {
					rs, err := qq.ListAuditEventsByActorType(ctx, q.ListAuditEventsByActorTypeParams{TenantID: tid, ActorID: f.ActorID,
						EntityType: et, FromAt: from, ToAt: to, AfterAt: at, AfterID: id, RowLimit: limit})
					return conv(rs, func(r q.ListAuditEventsByActorTypeRow) row { return row(r) }), err
				}
				rs, err := qq.ListAuditEventsByActorTypeBefore(ctx, q.ListAuditEventsByActorTypeBeforeParams{TenantID: tid, ActorID: f.ActorID,
					EntityType: et, FromAt: from, ToAt: to, BeforeAt: at, BeforeID: id, RowLimit: limit})
				return conv(rs, func(r q.ListAuditEventsByActorTypeBeforeRow) row { return row(r) }), err
			case f.ActorID != nil: // actor index
				if !backward {
					rs, err := qq.ListAuditEventsByActor(ctx, q.ListAuditEventsByActorParams{TenantID: tid, ActorID: f.ActorID,
						FromAt: from, ToAt: to, AfterAt: at, AfterID: id, RowLimit: limit})
					return conv(rs, func(r q.ListAuditEventsByActorRow) row { return row(r) }), err
				}
				rs, err := qq.ListAuditEventsByActorBefore(ctx, q.ListAuditEventsByActorBeforeParams{TenantID: tid, ActorID: f.ActorID,
					FromAt: from, ToAt: to, BeforeAt: at, BeforeID: id, RowLimit: limit})
				return conv(rs, func(r q.ListAuditEventsByActorBeforeRow) row { return row(r) }), err
			case f.EntityType != nil:
				if !backward {
					rs, err := qq.ListAuditEventsByType(ctx, q.ListAuditEventsByTypeParams{TenantID: tid, EntityType: et,
						FromAt: from, ToAt: to, AfterAt: at, AfterID: id, RowLimit: limit})
					return conv(rs, func(r q.ListAuditEventsByTypeRow) row { return row(r) }), err
				}
				rs, err := qq.ListAuditEventsByTypeBefore(ctx, q.ListAuditEventsByTypeBeforeParams{TenantID: tid, EntityType: et,
					FromAt: from, ToAt: to, BeforeAt: at, BeforeID: id, RowLimit: limit})
				return conv(rs, func(r q.ListAuditEventsByTypeBeforeRow) row { return row(r) }), err
			}
			if !backward {
				return qq.ListAuditEvents(ctx, q.ListAuditEventsParams{TenantID: tid, FromAt: from, ToAt: to,
					AfterAt: at, AfterID: id, RowLimit: limit})
			}
			rs, err := qq.ListAuditEventsBefore(ctx, q.ListAuditEventsBeforeParams{TenantID: tid, FromAt: from, ToAt: to,
				BeforeAt: at, BeforeID: id, RowLimit: limit})
			return conv(rs, func(r q.ListAuditEventsBeforeRow) row { return row(r) }), err
		}
		page, err := pagination.Keyset(lq.Cursor, lq.Limit, fh, key, nil, fetch)
		if err != nil {
			return err
		}
		out = pagination.MapPage(page, eventFrom)
		return withRefs(ctx, qq, p.TenantID, out.Items)
	})
	return out, err
}

// legacyEntityTypes maps entity_type values recorded before the contract
// enum AuditEntityType existed (append-only rows are never rewritten) to
// their enum value, so responses always satisfy the enum.
var legacyEntityTypes = map[string]string{"knowledge": audit.EntityKnowledgeItem}

func entityType(s string) string {
	if v, ok := legacyEntityTypes[s]; ok {
		return v
	}
	return s
}

func eventFrom(r row) Event {
	e := Event{ID: r.ID, CreatedAt: r.CreatedAt.Time.UTC(), ActorType: r.ActorType, ActorID: r.ActorID,
		Action: r.Action, EntityType: entityType(r.EntityType), EntityID: r.EntityID,
		Before: Sanitize(r.Before), After: Sanitize(r.After)}
	if r.RequestID.Valid {
		s := r.RequestID.String
		e.RequestID = &s
	}
	if r.ActorType == "user" && r.ActorID != nil && r.ActorName.Valid {
		e.Actor = &org.Person{ID: *r.ActorID, Name: r.ActorName.String}
	}
	return e
}

// Get returns one audit event of the caller's tenant (admin only, the same
// rule as List); another tenant's or an unknown id → apperr.ErrNotFound.
func (s *Service) Get(ctx context.Context, id uuid.UUID) (Event, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Event{}, err
	}
	if err := authz.Require(ctx, authz.ActionAuditList, authz.Resource{}); err != nil {
		return Event{}, err
	}
	var out Event
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		r, err := q.New(tx).GetAuditEvent(ctx, q.GetAuditEventParams{TenantID: p.TenantID, ID: id})
		if errors.Is(err, pgx.ErrNoRows) {
			return apperr.ErrNotFound
		}
		if err != nil {
			return err
		}
		out = eventFrom(row(r))
		es := []Event{out}
		if err := withRefs(ctx, q.New(tx), p.TenantID, es); err != nil {
			return err
		}
		out = es[0]
		return nil
	})
	return out, err
}

// secretFragments: a key containing any of these (case-insensitive, after
// removing '-' and '_') is dropped from before/after at every depth.
var secretFragments = []string{"password", "passwd", "token", "secret", "email", "session", "cookie",
	"useragent", "apikey", "authorization", "credential", "ipaddress", "clientip", "remoteaddr"}

// IsSensitiveKey reports whether an audit before/after key must never be
// exposed (secret-like names, contact data, IP address, user agent).
func IsSensitiveKey(k string) bool {
	n := strings.ToLower(k)
	if n == "ip" || strings.HasPrefix(n, "ip_") || strings.HasSuffix(n, "_ip") {
		return true
	}
	n = strings.NewReplacer("_", "", "-", "", " ", "").Replace(n)
	for _, f := range secretFragments {
		if strings.Contains(n, f) {
			return true
		}
	}
	return false
}

// Sanitize decodes a before/after JSON object and removes sensitive keys
// recursively. NULL, non-object or undecodable values become nil (JSON null).
func Sanitize(raw []byte) map[string]any {
	if len(raw) == 0 {
		return nil
	}
	var m map[string]any
	if err := json.Unmarshal(raw, &m); err != nil || m == nil {
		return nil
	}
	stripMap(m)
	return m
}

func stripMap(m map[string]any) {
	for k, val := range m {
		if IsSensitiveKey(k) {
			delete(m, k)
			continue
		}
		m[k] = strip(val)
	}
}

func strip(v any) any {
	switch t := v.(type) {
	case map[string]any:
		stripMap(t)
		return t
	case []any:
		for i := range t {
			t[i] = strip(t[i])
		}
		return t
	}
	return v
}
