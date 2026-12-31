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

	"github.com/palemo/palemo/api/internal/audit"
	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/org"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/platform/pagination"
)

const MaxRange = 366 * 24 * time.Hour

type TxRunner func(ctx context.Context, fn func(tx pgx.Tx) error) error

type Service struct {
	InTx TxRunner
}

type Filter struct {
	EntityType *string
	EntityID   *uuid.UUID
	ActorID    *uuid.UUID
	UserID     *uuid.UUID
	From       *time.Time
	To         *time.Time
}

type Event struct {
	ID         uuid.UUID
	CreatedAt  time.Time
	ActorType  string
	ActorID    *uuid.UUID
	Actor      *org.Person
	Action     string
	EntityType string
	EntityID   *uuid.UUID
	EntityName *string
	RequestID  *string
	Before     map[string]any
	After      map[string]any
	Refs       map[uuid.UUID]Ref
}

type Ref struct {
	Type, Name string
}

const MaxRefsPerEvent = 50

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

func refID(s string) (uuid.UUID, bool) {
	const uuidTextLen = 36
	if len(s) < uuidTextLen || (len(s) > uuidTextLen && s[uuidTextLen] != ':') {
		return uuid.UUID{}, false
	}
	id, err := uuid.Parse(s[:uuidTextLen])
	if err != nil || id == uuid.Nil() {
		return uuid.UUID{}, false
	}
	return id, true
}

func withRefs(ctx context.Context, tx pgx.Tx, p authz.Principal, es []Event) error {
	qq, tenantID := q.New(tx), p.TenantID
	per := make([][]uuid.UUID, len(es))
	all := []uuid.UUID{}
	seen := map[uuid.UUID]bool{}
	addID := func(id uuid.UUID) {
		if !seen[id] {
			seen[id] = true
			all = append(all, id)
		}
	}
	for i, e := range es {
		per[i] = refIDs(e)
		for _, id := range per[i] {
			addID(id)
		}
		if e.EntityID != nil {
			addID(*e.EntityID)
		}
	}
	type typedID struct {
		refType string
		id      uuid.UUID
	}
	drafts, err := draftsOfOthers(ctx, tx, p, all)
	if err != nil {
		return err
	}
	names := map[uuid.UUID]Ref{}
	nameByTypedID := map[typedID]string{}
	if len(all) > 0 {
		rows, err := qq.AuditRefNames(ctx, q.AuditRefNamesParams{TenantID: tenantID, Ids: all})
		if err != nil {
			return err
		}
		for _, r := range rows {
			if drafts[r.ID] {
				continue
			}
			nameByTypedID[typedID{r.RefType, r.ID}] = r.Name
			if _, uuidV7AlreadyNamedByAnotherTable := names[r.ID]; !uuidV7AlreadyNamedByAnotherTable {
				names[r.ID] = Ref{Type: r.RefType, Name: r.Name}
			}
		}
	}
	for i := range es {
		e := &es[i]
		hideDraftTitle(p, e, drafts)
		if e.EntityID != nil {
			if n, ok := nameByTypedID[typedID{e.EntityType, *e.EntityID}]; ok {
				e.EntityName = &n
			}
		}
		e.Refs = make(map[uuid.UUID]Ref, len(per[i]))
		for _, id := range per[i] {
			if r, ok := names[id]; ok {
				e.Refs[id] = r
			}
		}
	}
	return nil
}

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

const postgresTimestampResolution = time.Microsecond

func narrowRangeToKeysetCursor(from, to, at pgtype.Timestamptz, backward bool) (pgtype.Timestamptz, pgtype.Timestamptz) {
	if at.InfinityModifier != pgtype.Finite || !at.Valid {
		return from, to
	}
	if backward {
		if from.InfinityModifier == pgtype.NegativeInfinity || (from.InfinityModifier == pgtype.Finite && from.Time.Before(at.Time)) {
			from = at
		}
		return from, to
	}
	justAfterCursor := pgtype.Timestamptz{Time: at.Time.Add(postgresTimestampResolution), Valid: true}
	if to.InfinityModifier == pgtype.Infinity || (to.InfinityModifier == pgtype.Finite && justAfterCursor.Time.Before(to.Time)) {
		to = justAfterCursor
	}
	return from, to
}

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
		"entity_type": et, "entity_id": optID(f.EntityID), "actor_id": optID(f.ActorID), "user_id": optID(f.UserID),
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
			from, to := narrowRangeToKeysetCursor(from, to, at, backward)
			tid := p.TenantID
			switch {
			case f.UserID != nil:
				if !backward {
					rs, err := qq.ListAuditEventsByUser(ctx, q.ListAuditEventsByUserParams{TenantID: tid, UserID: *f.UserID,
						FromAt: from, ToAt: to, AfterAt: at, AfterID: id, RowLimit: limit})
					return conv(rs, func(r q.ListAuditEventsByUserRow) row { return row(r) }), err
				}
				rs, err := qq.ListAuditEventsByUserBefore(ctx, q.ListAuditEventsByUserBeforeParams{TenantID: tid, UserID: *f.UserID,
					FromAt: from, ToAt: to, BeforeAt: at, BeforeID: id, RowLimit: limit})
				return conv(rs, func(r q.ListAuditEventsByUserBeforeRow) row { return row(r) }), err
			case f.EntityID != nil:
				if !backward {
					rs, err := qq.ListAuditEventsByEntity(ctx, q.ListAuditEventsByEntityParams{TenantID: tid, EntityType: et,
						EntityID: f.EntityID, ActorID: f.ActorID, FromAt: from, ToAt: to, AfterAt: at, AfterID: id, RowLimit: limit})
					return conv(rs, func(r q.ListAuditEventsByEntityRow) row { return row(r) }), err
				}
				rs, err := qq.ListAuditEventsByEntityBefore(ctx, q.ListAuditEventsByEntityBeforeParams{TenantID: tid, EntityType: et,
					EntityID: f.EntityID, ActorID: f.ActorID, FromAt: from, ToAt: to, BeforeAt: at, BeforeID: id, RowLimit: limit})
				return conv(rs, func(r q.ListAuditEventsByEntityBeforeRow) row { return row(r) }), err
			case f.ActorID != nil && f.EntityType != nil:
				if !backward {
					rs, err := qq.ListAuditEventsByActorType(ctx, q.ListAuditEventsByActorTypeParams{TenantID: tid, ActorID: f.ActorID,
						EntityType: et, FromAt: from, ToAt: to, AfterAt: at, AfterID: id, RowLimit: limit})
					return conv(rs, func(r q.ListAuditEventsByActorTypeRow) row { return row(r) }), err
				}
				rs, err := qq.ListAuditEventsByActorTypeBefore(ctx, q.ListAuditEventsByActorTypeBeforeParams{TenantID: tid, ActorID: f.ActorID,
					EntityType: et, FromAt: from, ToAt: to, BeforeAt: at, BeforeID: id, RowLimit: limit})
				return conv(rs, func(r q.ListAuditEventsByActorTypeBeforeRow) row { return row(r) }), err
			case f.ActorID != nil:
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
		return withRefs(ctx, tx, p, out.Items)
	})
	return out, err
}

var preEnumEntityTypesOfAppendOnlyRows = map[string]string{"knowledge": audit.EntityKnowledgeItem}

func enumEntityType(s string) string {
	if v, ok := preEnumEntityTypesOfAppendOnlyRows[s]; ok {
		return v
	}
	return s
}

func eventFrom(r row) Event {
	e := Event{ID: r.ID, CreatedAt: r.CreatedAt.Time.UTC(), ActorType: r.ActorType, ActorID: r.ActorID,
		Action: r.Action, EntityType: enumEntityType(r.EntityType), EntityID: r.EntityID,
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
		if err := withRefs(ctx, tx, p, es); err != nil {
			return err
		}
		out = es[0]
		return nil
	})
	return out, err
}

var secretFragments = []string{"password", "passwd", "token", "secret", "email", "session", "cookie",
	"useragent", "apikey", "authorization", "credential", "ipaddress", "clientip", "remoteaddr"}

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
