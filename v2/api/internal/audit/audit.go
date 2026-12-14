// Package audit records business mutations in audit_events inside the
// caller's transaction (spec 05, PLAN §2c "Audit"): actor, tenant, entity,
// request ID, before/after of the changed business fields only, timestamp.
// Personal data (email, names) is never stored in before/after.
package audit

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"maps"
	"slices"
	"uuid"

	"encoding/json/v2"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
)

// Fields is a flat map of business field name → value (JSON-encodable).
type Fields map[string]any

// Entity types recorded in audit_events.entity_type. This list is the
// contract enum AuditEntityType: TestAuditEntityTypesMatchContract
// (internal/server) fails when an Event literal outside this package sets
// EntityType to anything but one of these constants, when a constant is
// never used, or when the list differs from openapi.yaml. Naming: the
// singular of the table (knowledge_items → knowledge_item).
const (
	EntityChecklistItem   = "checklist_item"
	EntityDivision        = "division"
	EntityKnowledgeItem   = "knowledge_item" // was "knowledge" before 2026-12-11
	EntityKPI             = "kpi"
	EntityObjective       = "objective"
	EntityProject         = "project"
	EntityProjectTemplate = "project_template"
	EntityReview          = "review"
	EntityTask            = "task"
	EntityTeam            = "team"
	EntityTenant          = "tenant"
	EntityTimeEntry       = "time_entry"
	EntityUser            = "user"
)

// EntityTypes lists every Entity* constant (sorted).
var EntityTypes = []string{
	EntityChecklistItem, EntityDivision, EntityKnowledgeItem, EntityKPI, EntityObjective, EntityProject,
	EntityProjectTemplate, EntityReview, EntityTask, EntityTeam, EntityTenant, EntityTimeEntry, EntityUser,
}

// ValidEntityType reports whether s is a recorded entity type.
func ValidEntityType(s string) bool { return slices.Contains(EntityTypes, s) }

// Event is one audited mutation. Tenant, actor and request ID come from ctx
// (set by the session middleware), never from the caller.
type Event struct {
	Action     string    // e.g. "division.update", "user.sessions_revoked"
	EntityType string    // e.g. "division", "user", "tenant"
	EntityID   uuid.UUID // zero for entity-less events
	// Before/After hold the business fields. Record keeps only keys whose
	// value changed (a key present on one side only counts as changed) and
	// drops personal fields. For creates pass After only; for deletes Before only.
	Before Fields
	After  Fields
	// System records the event as a server action (actor_type 'system',
	// actor_id NULL) even when a user is in ctx, e.g. a timer auto-closed
	// after 12 h while that user happened to read it. The request ID is kept.
	System bool
}

// personalFields are never written to before/after (spec 05: no email/name).
var personalFields = []string{"email", "display_name", "ecopa_sub"}

// userNameFields are personal for user entities only (a division "name" is a
// business field; a user's "name" is personal data).
var userNameFields = []string{"name"}

// ErrNoTenant is returned when ctx carries no tenant.
var ErrNoTenant = errors.New("audit: no tenant in context")

// Record writes ev in tx. Call it in the same transaction as the mutation.
func Record(ctx context.Context, tx pgx.Tx, ev Event) error {
	tenantID, ok := reqctx.TenantID(ctx)
	if !ok || tenantID == uuid.Nil() {
		return ErrNoTenant
	}
	if ev.Action == "" || ev.EntityType == "" {
		return errors.New("audit: action and entity type are required")
	}
	if !ValidEntityType(ev.EntityType) {
		return fmt.Errorf("audit: unknown entity type %q (add an audit.Entity* constant and the contract enum)", ev.EntityType)
	}
	before, after, err := Diff(ev.EntityType, ev.Before, ev.After)
	if err != nil {
		return err
	}
	p := q.InsertAuditEventParams{
		TenantID:   tenantID,
		ActorType:  "system",
		Action:     ev.Action,
		EntityType: ev.EntityType,
		Before:     before,
		After:      after,
	}
	if actor, ok := reqctx.ActorID(ctx); ok && actor != uuid.Nil() && !ev.System {
		p.ActorType = "user"
		p.ActorID = &actor
	}
	if ev.EntityID != uuid.Nil() {
		id := ev.EntityID
		p.EntityID = &id
	}
	if rid := reqctx.RequestID(ctx); rid != "" {
		p.RequestID = pgtype.Text{String: rid, Valid: true}
	}
	if err := q.New(tx).InsertAuditEvent(ctx, p); err != nil {
		return fmt.Errorf("audit: insert: %w", err)
	}
	return nil
}

// RecordMany writes evs (user or system events of the ctx actor, as Record)
// in ONE statement, e.g. the per-check-in events of an import. Events with
// System set are rejected (use Record).
func RecordMany(ctx context.Context, tx pgx.Tx, evs []Event) error {
	if len(evs) == 0 {
		return nil
	}
	tenantID, ok := reqctx.TenantID(ctx)
	if !ok || tenantID == uuid.Nil() {
		return ErrNoTenant
	}
	p := q.InsertAuditEventsParams{TenantID: tenantID, ActorType: "system",
		Actions: make([]string, 0, len(evs)), EntityTypes: make([]string, 0, len(evs)),
		EntityIds: make([]uuid.UUID, 0, len(evs)), Befores: make([][]byte, 0, len(evs)), Afters: make([][]byte, 0, len(evs))}
	for _, ev := range evs {
		if ev.Action == "" || ev.EntityType == "" || ev.System {
			return errors.New("audit: action and entity type are required; system events use Record")
		}
		if !ValidEntityType(ev.EntityType) {
			return fmt.Errorf("audit: unknown entity type %q (add an audit.Entity* constant and the contract enum)", ev.EntityType)
		}
		before, after, err := Diff(ev.EntityType, ev.Before, ev.After)
		if err != nil {
			return err
		}
		p.Actions = append(p.Actions, ev.Action)
		p.EntityTypes = append(p.EntityTypes, ev.EntityType)
		p.EntityIds = append(p.EntityIds, ev.EntityID)
		p.Befores = append(p.Befores, before)
		p.Afters = append(p.Afters, after)
	}
	if actor, ok := reqctx.ActorID(ctx); ok && actor != uuid.Nil() {
		p.ActorType = "user"
		p.ActorID = &actor
	}
	if rid := reqctx.RequestID(ctx); rid != "" {
		p.RequestID = pgtype.Text{String: rid, Valid: true}
	}
	if err := q.New(tx).InsertAuditEvents(ctx, p); err != nil {
		return fmt.Errorf("audit: insert: %w", err)
	}
	return nil
}

// Diff returns the JSON before/after objects restricted to changed,
// non-personal keys (nil when a side is empty).
func Diff(entityType string, before, after Fields) (b, a []byte, err error) {
	drop := func(k string) bool {
		return slices.Contains(personalFields, k) || (entityType == EntityUser && slices.Contains(userNameFields, k))
	}
	keys := map[string]struct{}{}
	for k := range before {
		keys[k] = struct{}{}
	}
	for k := range after {
		keys[k] = struct{}{}
	}
	bOut, aOut := Fields{}, Fields{}
	for _, k := range slices.Sorted(maps.Keys(keys)) {
		if drop(k) {
			continue
		}
		bv, inB := before[k]
		av, inA := after[k]
		if inB && inA {
			eq, err := sameJSON(bv, av)
			if err != nil {
				return nil, nil, err
			}
			if eq {
				continue
			}
		}
		if inB {
			bOut[k] = bv
		}
		if inA {
			aOut[k] = av
		}
	}
	if b, err = encode(bOut); err != nil {
		return nil, nil, err
	}
	if a, err = encode(aOut); err != nil {
		return nil, nil, err
	}
	return b, a, nil
}

func sameJSON(x, y any) (bool, error) {
	xb, err := json.Marshal(x, httpx.MarshalOptions, json.Deterministic(true))
	if err != nil {
		return false, fmt.Errorf("audit: encode: %w", err)
	}
	yb, err := json.Marshal(y, httpx.MarshalOptions, json.Deterministic(true))
	if err != nil {
		return false, fmt.Errorf("audit: encode: %w", err)
	}
	return bytes.Equal(xb, yb), nil
}

func encode(f Fields) ([]byte, error) {
	if len(f) == 0 {
		return nil, nil
	}
	b, err := json.Marshal(f, httpx.MarshalOptions, json.Deterministic(true))
	if err != nil {
		return nil, fmt.Errorf("audit: encode: %w", err)
	}
	return b, nil
}

// PutText records a free-text field as its byte length and SHA-256 digest
// under key_bytes / key_sha256 (both nil when s is nil), never the text
// itself: audit before/after keep no user-written bodies (wave-4 rule).
func PutText(f Fields, key string, s *string) {
	if s == nil {
		f[key+"_bytes"], f[key+"_sha256"] = nil, nil
		return
	}
	sum := sha256.Sum256([]byte(*s))
	f[key+"_bytes"], f[key+"_sha256"] = len(*s), hex.EncodeToString(sum[:])
}
