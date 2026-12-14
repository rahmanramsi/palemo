// Package activity serves the per-record activity views (F-before-032):
// GET /tasks/{id}/activity, /projects/{id}/activity, /objectives/{id}/activity,
// /kpis/{id}/activity and /divisions/{id}/activity. Entries are derived from audit_events of the
// record and of its owned children that are always readable whenever the
// record is (task: checklist items incl. deleted ones, reviews; objective:
// KPIs incl. deleted ones; division: teams; project and KPI: the record only).
//
// Authorization is the record's read rule (authz.Decide with the same
// Resource the record GET builds): unreadable, deleted or other-tenant
// records → 404. Entries expose changed field names and before/after values
// of non-free-text business fields only (valueFields); free text (titles,
// descriptions, notes, reasons, mission/vision texts), personal data and
// secret-like keys never leave this package.
package activity

import (
	"context"
	"errors"
	"slices"
	"strings"
	"time"
	"uuid"

	"encoding/json/v2"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/auditview"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/kpiperiod"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/pagination"
	"github.com/palemo/palemo/v2/api/internal/refnames"
)

// Page size bounds of the activity lists (ActivityLimit in openapi.yaml).
const (
	DefaultLimit = 20
	MaxLimit     = 50
)

// maxChildren bounds every child-id lookup (checklist items, reviews, KPIs,
// teams). Real records stay far below it (200 checklist items, 50 KPIs per
// objective); beyond it the oldest children's events are left out.
const maxChildren = 1000

// TxRunner runs fn in the caller's tenant transaction (handlers.Deps.InTx).
type TxRunner func(ctx context.Context, fn func(tx pgx.Tx) error) error

// Service implements the activity views. Tenant comes only from the session
// principal; every query filters tenant_id and runs under RLS.
type Service struct {
	InTx TxRunner
}

// Actor is the acting user (id, display name; never email).
type Actor struct {
	ID   uuid.UUID
	Name string
}

// Entity is the record an entry is about.
type Entity struct {
	Type string
	ID   uuid.UUID
	Name *string // current name; nil when deleted or unnamed (reviews)
}

// Change is one non-free-text field with its value before and after.
// BeforeName/AfterName are the display names of single-id values (refFields)
// the caller may read; nil otherwise.
type Change struct {
	Field      string
	Before     any
	After      any
	BeforeName *string
	AfterName  *string
}

// Entry is one activity entry.
type Entry struct {
	ID      uuid.UUID
	At      time.Time
	Actor   *Actor // nil = system action or unresolvable user
	Action  string
	Entity  Entity
	Fields  []string
	Changes []Change
	// Checkin: set on KPI check-in entries (kpi.checkin_*), nil otherwise.
	Checkin *Checkin
}

// Checkin is the period and the values of a KPI check-in entry, read from
// the audited {checkin: {period_start, value, note_*}} state (the note is
// never exposed).
type Checkin struct {
	PeriodStart time.Time
	// Period is PeriodStart under the KPI's current frequency; nil when it
	// is not a period start of that frequency or the frequency is unknown.
	Period        *kpiperiod.Period
	Before, After *float64
}

// scope is the set of entities whose events make up a record's activity.
type scope struct {
	types []string
	ids   []uuid.UUID
	names map[uuid.UUID]*string
	// freqs: the frequency of each KPI in scope (check-in periods).
	freqs map[uuid.UUID]kpiperiod.Frequency
}

func (s *scope) add(typ string, id uuid.UUID, name *string) {
	if _, ok := s.names[id]; ok {
		if name != nil {
			s.names[id] = name
		}
		return
	}
	if !slices.Contains(s.types, typ) {
		s.types = append(s.types, typ)
	}
	s.ids = append(s.ids, id)
	s.names[id] = name
}

func newScope() *scope {
	return &scope{names: map[uuid.UUID]*string{}, freqs: map[uuid.UUID]kpiperiod.Frequency{}}
}

func strPtr(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

func notFoundIfNoRows(err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return apperr.ErrNotFound
	}
	return err
}

// ForTask lists the activity of a task (same read rule as getTask).
func (s *Service) ForTask(ctx context.Context, id uuid.UUID, cursor *string, limit int) (pagination.Page[Entry], error) {
	return s.run(ctx, "task", id, cursor, limit, func(tx pgx.Tx, p authz.Principal) (*scope, error) {
		qq := q.New(tx)
		t, err := qq.ActivityTask(ctx, q.ActivityTaskParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return nil, notFoundIfNoRows(err)
		}
		if err := authz.Require(ctx, authz.ActionTaskRead, authz.Resource{DivisionID: t.DivisionID,
			IsAssignee: t.AssigneeID != nil && *t.AssigneeID == p.UserID, IsCreator: t.CreatedBy == p.UserID}); err != nil {
			return nil, err
		}
		sc := newScope()
		sc.add(audit.EntityTask, t.ID, strPtr(t.Title))
		children, err := qq.ActivityTaskChildren(ctx, q.ActivityTaskChildrenParams{TenantID: p.TenantID, TaskID: id, RowLimit: maxChildren})
		if err != nil {
			return nil, err
		}
		for _, c := range children {
			sc.add(c.EntityType, c.EntityID, strPtr(c.Name))
		}
		gone, err := qq.ActivityDeletedChecklistItemIDs(ctx, q.ActivityDeletedChecklistItemIDsParams{
			TenantID: p.TenantID, TaskID: id.String(), RowLimit: maxChildren})
		if err != nil {
			return nil, err
		}
		for _, g := range gone {
			sc.add(audit.EntityChecklistItem, g, nil)
		}
		return sc, nil
	})
}

// ForProject lists the activity of a project (same read rule as getProject).
// Events of the project's tasks are not included (each task has its own).
func (s *Service) ForProject(ctx context.Context, id uuid.UUID, cursor *string, limit int) (pagination.Page[Entry], error) {
	return s.run(ctx, "project", id, cursor, limit, func(tx pgx.Tx, p authz.Principal) (*scope, error) {
		qq := q.New(tx)
		r, err := qq.ActivityProject(ctx, q.ActivityProjectParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return nil, notFoundIfNoRows(err)
		}
		if err := authz.Require(ctx, authz.ActionProjectRead, authz.Resource{DivisionID: r.DivisionID}); err != nil {
			return nil, err
		}
		sc := newScope()
		sc.add(audit.EntityProject, r.ID, strPtr(r.Name))
		return sc, nil
	})
}

// ForObjective lists the activity of an objective and its KPIs (same read
// rule as getObjective).
func (s *Service) ForObjective(ctx context.Context, id uuid.UUID, cursor *string, limit int) (pagination.Page[Entry], error) {
	return s.run(ctx, "objective", id, cursor, limit, func(tx pgx.Tx, p authz.Principal) (*scope, error) {
		qq := q.New(tx)
		r, err := qq.ActivityObjective(ctx, q.ActivityObjectiveParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return nil, notFoundIfNoRows(err)
		}
		if err := authz.Require(ctx, authz.ActionObjectiveRead, authz.Resource{DivisionID: r.DivisionID}); err != nil {
			return nil, err
		}
		sc := newScope()
		sc.add(audit.EntityObjective, r.ID, strPtr(r.Name))
		kpis, err := qq.ActivityObjectiveKpis(ctx, q.ActivityObjectiveKpisParams{TenantID: p.TenantID, ObjectiveID: id, RowLimit: maxChildren})
		if err != nil {
			return nil, err
		}
		for _, k := range kpis {
			sc.add(audit.EntityKPI, k.ID, strPtr(k.Name))
			sc.freqs[k.ID] = kpiperiod.Frequency(k.Frequency)
		}
		return sc, nil
	})
}

// ForKpi lists the activity of one KPI (same read rule as getKpi, incl. its
// PIC): its own events, which include its check-ins (kpi.checkin_*) and the
// knowledge links on it (knowledge_link.*), all audited on entity kpi.
func (s *Service) ForKpi(ctx context.Context, id uuid.UUID, cursor *string, limit int) (pagination.Page[Entry], error) {
	return s.run(ctx, "kpi", id, cursor, limit, func(tx pgx.Tx, p authz.Principal) (*scope, error) {
		r, err := q.New(tx).ActivityKpi(ctx, q.ActivityKpiParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return nil, notFoundIfNoRows(err)
		}
		if err := authz.Require(ctx, authz.ActionKpiRead, authz.Resource{DivisionID: r.DivisionID,
			IsPIC: r.PicID != nil && *r.PicID == p.UserID}); err != nil {
			return nil, err
		}
		sc := newScope()
		sc.add(audit.EntityKPI, r.ID, strPtr(r.Name))
		sc.freqs[r.ID] = kpiperiod.Frequency(r.Frequency)
		return sc, nil
	})
}

// ForDivision lists the activity of a division and its teams (same read
// rule as getDivision).
func (s *Service) ForDivision(ctx context.Context, id uuid.UUID, cursor *string, limit int) (pagination.Page[Entry], error) {
	return s.run(ctx, "division", id, cursor, limit, func(tx pgx.Tx, p authz.Principal) (*scope, error) {
		qq := q.New(tx)
		if err := authz.Require(ctx, authz.ActionDivisionRead, authz.Resource{DivisionID: id}); err != nil {
			return nil, err
		}
		r, err := qq.ActivityDivision(ctx, q.ActivityDivisionParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return nil, notFoundIfNoRows(err)
		}
		sc := newScope()
		sc.add(audit.EntityDivision, r.ID, strPtr(r.Name))
		teams, err := qq.ActivityDivisionTeams(ctx, q.ActivityDivisionTeamsParams{TenantID: p.TenantID, DivisionID: id, RowLimit: maxChildren})
		if err != nil {
			return nil, err
		}
		for _, t := range teams {
			sc.add(audit.EntityTeam, t.ID, strPtr(t.Name))
		}
		return sc, nil
	})
}

var posInf = pgtype.Timestamptz{InfinityModifier: pgtype.Infinity, Valid: true}

type row = q.ListRecordActivityRow

// run authorizes and scopes the record (load), then pages its events with
// one statement per page (newest first).
//
// load takes the pgx.Tx, not *q.Queries: a func type with *q.Queries in its
// signature keeps the type's full method table (incl. the dev-login lookup)
// in the production binary (securitytest TestProductionBinaryHasNoDevLogin).
func (s *Service) run(ctx context.Context, kind string, id uuid.UUID, cursor *string, limit int,
	load func(tx pgx.Tx, p authz.Principal) (*scope, error)) (pagination.Page[Entry], error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return pagination.Page[Entry]{}, err
	}
	fh := pagination.FilterHash("activity:"+kind+":created_at_desc_id_desc", pagination.Filters{"id": id.String()})
	var out pagination.Page[Entry]
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		sc, err := load(tx, p)
		if err != nil {
			return err
		}
		key := func(r row) ([]string, uuid.UUID) {
			return []string{r.CreatedAt.Time.UTC().Format(time.RFC3339Nano)}, r.ID
		}
		fetch := func(after []string, cid uuid.UUID, lim int32, backward bool) ([]row, error) {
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
			if !backward {
				return qq.ListRecordActivity(ctx, q.ListRecordActivityParams{TenantID: p.TenantID, EntityTypes: sc.types,
					EntityIds: sc.ids, AfterAt: at, AfterID: cid, RowLimit: lim})
			}
			rs, err := qq.ListRecordActivityBefore(ctx, q.ListRecordActivityBeforeParams{TenantID: p.TenantID, EntityTypes: sc.types,
				EntityIds: sc.ids, BeforeAt: at, BeforeID: cid, RowLimit: lim})
			out := make([]row, 0, len(rs))
			for _, r := range rs {
				out = append(out, row(r))
			}
			return out, err
		}
		page, err := pagination.Keyset(cursor, limit, fh, key, nil, fetch)
		if err != nil {
			return err
		}
		out = pagination.MapPage(page, func(r row) Entry { return entryFrom(r, sc) })
		return nameRefs(ctx, qq, p, out.Items)
	})
	return out, err
}

func entryFrom(r row, sc *scope) Entry {
	e := Entry{ID: r.ID, At: r.CreatedAt.Time.UTC(), Action: r.Action, Entity: Entity{Type: r.EntityType}}
	if r.EntityID != nil {
		e.Entity.ID = *r.EntityID
		e.Entity.Name = sc.names[*r.EntityID]
	}
	if r.ActorType == "user" && r.ActorID != nil && r.ActorName.Valid {
		e.Actor = &Actor{ID: *r.ActorID, Name: r.ActorName.String}
	}
	e.Fields, e.Changes = Describe(r.EntityType, r.Before, r.After)
	if r.EntityType == audit.EntityKPI && strings.HasPrefix(r.Action, checkinActionPrefix) {
		e.Checkin = CheckinOf(sc.freqs[e.Entity.ID], r.Before, r.After)
	}
	return e
}

// checkinActionPrefix marks the KPI check-in audit actions
// (kpi.checkin_upsert, kpi.checkin_update, kpi.checkin_delete).
const checkinActionPrefix = "kpi.checkin_"

// CheckinOf reads the period and the values of a check-in event from its
// audited before/after `checkin` objects (exported for tests). The period
// uses the frequency recorded with the event; events written before the
// frequency was audited fall back to freq, the KPI's current frequency
// ("" = unknown → Period nil). nil when neither side carries a valid
// period_start.
func CheckinOf(freq kpiperiod.Frequency, beforeRaw, afterRaw []byte) *Checkin {
	side := func(raw []byte) (start time.Time, value *float64, f kpiperiod.Frequency, ok bool) {
		m, _ := decode(raw)["checkin"].(map[string]any)
		ps, _ := m["period_start"].(string)
		d, err := time.Parse(time.DateOnly, ps)
		if err != nil {
			return time.Time{}, nil, "", false
		}
		if v, isNum := m["value"].(float64); isNum {
			value = &v
		}
		if s, _ := m["frequency"].(string); kpiperiod.Frequency(s).Valid() {
			f = kpiperiod.Frequency(s)
		}
		return d, value, f, true
	}
	bs, bv, bf, bok := side(beforeRaw)
	as, av, af, aok := side(afterRaw)
	if !bok && !aok {
		return nil
	}
	c := &Checkin{Before: bv, After: av, PeriodStart: as}
	recorded := af
	if !aok {
		c.PeriodStart, recorded = bs, bf
	}
	if recorded != "" {
		freq = recorded
	}
	if p, ok := kpiperiod.PeriodOf(freq, c.PeriodStart); ok && p.Start.Equal(c.PeriodStart) {
		c.Period = &p
	}
	return c
}

// hiddenFields are internal bookkeeping, never listed.
var hiddenFields = []string{"version"}

// textSuffixes mark fields recorded as a digest of a free text
// (audit.PutText → x_bytes/x_sha256) or its length (x_length): the entry
// lists the base field name only.
var textSuffixes = []string{"_bytes", "_sha256", "_length"}

// valueFields are the fields whose before/after values an entry may show,
// per entity type: enums, dates, numbers, booleans and ids of users or of
// records of the same division. Everything else (names, titles, units,
// descriptions, notes, reasons, mission lists, project types) is free text
// or derived from it and appears by name only.
var valueFields = map[string][]string{
	audit.EntityTask: {"status", "priority", "assignee_id", "start_date", "due_date", "kpi_id", "project_id",
		"position", "completed"},
	audit.EntityChecklistItem: {"done", "position"},
	audit.EntityReview: {"status", "decision", "submission_no", "reviewer_pool", "reviewer_count", "assignee_id",
		"decided_by"},
	audit.EntityProject: {"status", "start_date", "finish_date", "completed_at", "template_id", "source",
		"task_count", "checklist_item_count", "people", "status_changed_by"},
	audit.EntityObjective: {"year", "mission_id", "kpi_weights", "people"},
	audit.EntityKPI: {"baseline", "target", "actual", "actual_source", "direction", "weight", "pic_id",
		"position", "objective_id"},
	audit.EntityDivision: {"supervisor_ids"},
	audit.EntityTeam:     {"member_ids"},
}

// commonValueFields are single-id fields shown for every entity type whose
// entries carry them (ids only, never free text): `task_id` (checklist item,
// review), `team_id` (no audited entity records it today; named when one
// does) and `knowledge_id` (knowledge_link.create/delete on an objective,
// KPI, project or task; JR-6).
var commonValueFields = []string{"task_id", "team_id", "knowledge_id"}

// commonRefFields name the commonValueFields for every entity type. A
// knowledge title is named only when the caller may read the item
// (refnames: knowledge read rule incl. shares); otherwise the name is null.
var commonRefFields = map[string]refnames.Kind{"task_id": refnames.Task, "team_id": refnames.Team,
	"knowledge_id": refnames.Knowledge}

// refKind returns the referenced record type of field on entityType.
func refKind(entityType, field string) (refnames.Kind, bool) {
	if k, ok := refFields[entityType][field]; ok {
		return k, true
	}
	k, ok := commonRefFields[field]
	return k, ok
}

// refFields are the single-id value fields whose display name an entry
// carries, per entity type, with the referenced record type (plus
// commonRefFields). Id lists (people, supervisor_ids, member_ids,
// kpi_weights keys) stay ids.
var refFields = map[string]map[string]refnames.Kind{
	audit.EntityTask:      {"assignee_id": refnames.User, "kpi_id": refnames.KPI, "project_id": refnames.Project},
	audit.EntityReview:    {"assignee_id": refnames.User, "decided_by": refnames.User},
	audit.EntityProject:   {"status_changed_by": refnames.User, "template_id": refnames.Template},
	audit.EntityObjective: {"mission_id": refnames.Mission},
	audit.EntityKPI:       {"pic_id": refnames.User, "objective_id": refnames.Objective},
}

func refID(v any) (uuid.UUID, bool) {
	s, ok := v.(string)
	if !ok {
		return uuid.UUID{}, false
	}
	id, err := uuid.Parse(s)
	return id, err == nil && id != (uuid.UUID{})
}

// nameRefs fills BeforeName/AfterName of the page's id changes with one
// lookup per record type (refnames: live records the caller may read).
func nameRefs(ctx context.Context, qq *q.Queries, p authz.Principal, entries []Entry) error {
	set := refnames.Set{}
	for _, e := range entries {
		for _, c := range e.Changes {
			k, ok := refKind(e.Entity.Type, c.Field)
			if !ok {
				continue
			}
			if id, ok := refID(c.Before); ok {
				set.Add(k, id)
			}
			if id, ok := refID(c.After); ok {
				set.Add(k, id)
			}
		}
	}
	if len(set) == 0 {
		return nil
	}
	names, err := refnames.Resolve(ctx, qq, p, set)
	if err != nil {
		return err
	}
	for i := range entries {
		e := &entries[i]
		for j := range e.Changes {
			c := &e.Changes[j]
			k, ok := refKind(e.Entity.Type, c.Field)
			if !ok {
				continue
			}
			if id, ok := refID(c.Before); ok {
				c.BeforeName = names.Get(k, id)
			}
			if id, ok := refID(c.After); ok {
				c.AfterName = names.Get(k, id)
			}
		}
	}
	return nil
}

// Describe turns an event's recorded before/after into the changed field
// names and the shown changes (exported for tests).
func Describe(entityType string, beforeRaw, afterRaw []byte) ([]string, []Change) {
	before, after := decode(beforeRaw), decode(afterRaw)
	allowed := valueFields[entityType]
	seen := map[string]bool{}
	var names []string
	add := func(k string) {
		if auditview.IsSensitiveKey(k) || slices.Contains(hiddenFields, k) {
			return
		}
		base := k
		for _, suf := range textSuffixes {
			if b, ok := strings.CutSuffix(k, suf); ok && b != "" {
				base = b
				break
			}
		}
		if !seen[base] {
			seen[base] = true
			names = append(names, base)
		}
	}
	for k := range before {
		add(k)
	}
	for k := range after {
		add(k)
	}
	slices.Sort(names)
	fields := make([]string, 0, len(names))
	changes := []Change{}
	for _, n := range names {
		fields = append(fields, n)
		if !slices.Contains(allowed, n) && !slices.Contains(commonValueFields, n) {
			continue
		}
		_, inB := before[n]
		_, inA := after[n]
		if !inB && !inA {
			continue // only a digest/length key matched the base name
		}
		changes = append(changes, Change{Field: n, Before: before[n], After: after[n]})
	}
	return fields, changes
}

func decode(raw []byte) map[string]any {
	if len(raw) == 0 {
		return nil
	}
	var m map[string]any
	if err := json.Unmarshal(raw, &m); err != nil {
		return nil
	}
	return m
}
