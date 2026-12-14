// Package authz is the single place where authorization rules live
// (PLAN §2c "Authz (G2)"). Decide is a pure function of the principal, the
// action and the resource; it never touches the database. Callers load the
// facts it needs (division of a task, whether the caller is the assignee, …)
// and pass them in Resource.
//
// Effects:
//   - Allow
//   - Hide (404 not_found): the caller may not even read the resource
//     ("tidak boleh baca → 404"), so its existence is not revealed.
//   - Deny (403 forbidden or a more specific code): the caller may read the
//     resource (or the action has no resource) but may not perform the action.
//
// Tenant isolation is not decided here: RLS and the tenant_id filter in every
// query already make other tenants' rows invisible (404).
package authz

import (
	"slices"
	"time"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/tz"
)

// Role is one of the four fixed v1 roles (PLAN §3).
type Role string

const (
	RoleAdmin      Role = "admin"
	RoleManager    Role = "manager"
	RoleSupervisor Role = "supervisor"
	RoleStaff      Role = "staff"
)

// Valid reports whether r is a known role.
func (r Role) Valid() bool {
	switch r {
	case RoleAdmin, RoleManager, RoleSupervisor, RoleStaff:
		return true
	}
	return false
}

// Principal is the authenticated caller. It is loaded from the database on
// every request (role, status and division assignments take effect
// immediately) and never from client input.
type Principal struct {
	TenantID uuid.UUID
	UserID   uuid.UUID
	Role     Role
	// SupervisedDivisionIDs: divisions with a division_supervisors row for
	// this user. MemberDivisionIDs: divisions reached through team membership.
	SupervisedDivisionIDs []uuid.UUID
	MemberDivisionIDs     []uuid.UUID
	// TimeZone is the tenant's IANA time zone (tenants.timezone, loaded in
	// the same batch as the principal) and Location its resolved location.
	// Use Loc() (never nil) for "today", due, week and risk.
	TimeZone string
	Location *time.Location
	// ArchivedDivisionIDs: the tenant's archived divisions
	// (divisions.archived_at, migration 000034), loaded with the principal on
	// every request (capped at 1000; the in-transaction re-check
	// org.RequireActiveDivisions stays authoritative). Archived divisions stay
	// readable exactly as before; Decide refuses every division write action
	// on them with 409 division_archived (see divisionWrite).
	ArchivedDivisionIDs []uuid.UUID
	// PlatformAdmin is users.platform_admin (Ecopa Platform Owner), loaded
	// with the principal on every request. It only unlocks /platform/*
	// (ActionPlatform*); it never widens tenant data access.
	PlatformAdmin bool
}

// Loc returns the tenant time zone, or the default (Asia/Jakarta) when the
// principal was built without one (tests).
func (p Principal) Loc() *time.Location {
	if p.Location != nil {
		return p.Location
	}
	return tz.LoadOrDefault(tz.Default)
}

// DivisionArchived reports whether division d is archived.
func (p Principal) DivisionArchived(d uuid.UUID) bool {
	return slices.Contains(p.ArchivedDivisionIDs, d)
}

// WithDivisionArchived returns p with division d's archive state set to
// archived (a copy; p is not modified). Used to compute the flags of a
// division whose state changed after the principal was loaded.
func (p Principal) WithDivisionArchived(d uuid.UUID, archived bool) Principal {
	if p.DivisionArchived(d) == archived {
		return p
	}
	if archived {
		p.ArchivedDivisionIDs = append(slices.Clone(p.ArchivedDivisionIDs), d)
	} else {
		p.ArchivedDivisionIDs = slices.DeleteFunc(slices.Clone(p.ArchivedDivisionIDs), func(x uuid.UUID) bool { return x == d })
	}
	return p
}

// SeesAllDivisions is true for roles that read every division (admin, manager).
func (p Principal) SeesAllDivisions() bool {
	return p.Role == RoleAdmin || p.Role == RoleManager
}

// Supervises reports whether p supervises division d. Only the supervisor
// role supervises: a stale division_supervisors row of a user whose role
// changed grants nothing (defense in depth; the loader filters it too).
func (p Principal) Supervises(d uuid.UUID) bool {
	return p.Role == RoleSupervisor && slices.Contains(p.SupervisedDivisionIDs, d)
}

// MemberOf reports whether p belongs to division d through a team.
func (p Principal) MemberOf(d uuid.UUID) bool {
	return slices.Contains(p.MemberDivisionIDs, d)
}

// CanReadDivision is the read-visibility predicate (PLAN §2c G2): admin and
// manager read every division; staff and supervisor only divisions they
// supervise or belong to.
func (p Principal) CanReadDivision(d uuid.UUID) bool {
	return p.SeesAllDivisions() || p.Supervises(d) || p.MemberOf(d)
}

// DivisionFilter is the same predicate for list queries, applied in SQL.
// All = true means "no division restriction" (use the unrestricted query);
// otherwise IDs is the complete set of readable divisions (possibly empty, in
// which case the list is empty). Pass IDs as the query's DivisionIds array.
type DivisionFilter struct {
	All bool
	IDs []uuid.UUID
}

// ReadableDivisions returns the SQL-side read-visibility filter for p.
func ReadableDivisions(p Principal) DivisionFilter {
	if p.SeesAllDivisions() {
		return DivisionFilter{All: true}
	}
	ids := make([]uuid.UUID, 0, len(p.SupervisedDivisionIDs)+len(p.MemberDivisionIDs))
	if p.Role == RoleSupervisor {
		ids = append(ids, p.SupervisedDivisionIDs...)
	}
	for _, d := range p.MemberDivisionIDs {
		if !slices.Contains(ids, d) {
			ids = append(ids, d)
		}
	}
	return DivisionFilter{IDs: ids}
}

// DashboardDivisions is the dashboard visibility (PLAN Q2): admin and
// manager see every division; a supervisor only the divisions they
// supervise (team membership does not count); staff none (the dashboard
// operations deny staff with 403 before this is used).
func DashboardDivisions(p Principal) DivisionFilter {
	if p.SeesAllDivisions() {
		return DivisionFilter{All: true}
	}
	if p.Role == RoleSupervisor {
		return DivisionFilter{IDs: slices.Clone(p.SupervisedDivisionIDs)}
	}
	return DivisionFilter{IDs: []uuid.UUID{}}
}

// Intersect narrows a requested division filter (e.g. ?division_id=) to the
// readable set. ok is false when the requested division is not readable
// (callers return an empty page, or 404 when the division is a path param).
func (f DivisionFilter) Intersect(requested uuid.UUID) (DivisionFilter, bool) {
	if f.All || slices.Contains(f.IDs, requested) {
		return DivisionFilter{IDs: []uuid.UUID{requested}}, true
	}
	return DivisionFilter{IDs: []uuid.UUID{}}, false
}

// Resource carries the facts about the target that a rule needs. Zero
// values mean "not applicable". DivisionID is the owning division for
// division-scoped resources (objective, KPI, project, task, team, division).
type Resource struct {
	DivisionID uuid.UUID
	// UserID is the target user for user resources (getUser, sessions).
	UserID uuid.UUID
	// Relations of the caller to the resource (computed by the handler).
	IsCreator   bool // created_by = caller
	IsAssignee  bool // task assignee = caller
	IsPIC       bool // KPI pic_id = caller
	IsReviewer  bool // caller is CURRENTLY an eligible reviewer of the review (PLAN Q4, G4)
	IsSubmitter bool // review submitted_by = caller
	IsDecider   bool // review decided_by = caller
	// IsShared: a knowledge item is shared with a division the caller reads
	// through membership/supervision or with a team the caller belongs to.
	IsShared bool
	// PastYear: the objective (of the objective/KPI resource) belongs to a
	// year before the current year in the organization time zone
	// (progress.IsPastYear). Such objectives and their KPIs are read-only
	// except for admins (PLAN §2c G3). For createObjective/updateObjective
	// set it when either the stored or the requested year is past.
	PastYear bool
}

// Effect is the outcome of Decide.
type Effect uint8

const (
	Deny  Effect = iota // 403
	Allow               // proceed
	Hide                // 404, do not reveal existence
	// Conflict (409 with Code): the caller may perform the action in
	// general, but the target's state refuses it (archived division).
	Conflict
)

// Decision is the result of Decide. Code refines the problem code for Deny.
type Decision struct {
	Effect Effect
	Code   string
}

// Allowed reports whether the decision is Allow.
func (d Decision) Allowed() bool { return d.Effect == Allow }

// Problem codes for denials (documented in openapi.yaml Forbidden).
const (
	CodeForbidden           = "forbidden"
	CodeSelfReviewForbidden = "self_review_forbidden"
	CodeNotAReviewer        = "not_a_reviewer"
	// CodeObjectiveYearClosed: objective/KPI of a past year, caller is not admin.
	CodeObjectiveYearClosed = "objective_year_closed"
	// CodeTimerNotAssignee: only the task's assignee tracks time on it.
	CodeTimerNotAssignee = "timer_not_assignee"
	// CodePlatformAdminRequired: /platform/* without users.platform_admin.
	CodePlatformAdminRequired = "platform_admin_required"
	// CodeDivisionArchived (409): a division write action on an archived
	// division (openapi.yaml Conflict).
	CodeDivisionArchived = "division_archived"
)

// DivisionArchivedDetail is the problem detail of CodeDivisionArchived.
// name may be empty when the caller does not know it (Decide is pure).
func DivisionArchivedDetail(name string) string {
	if name == "" {
		return "This division is archived; restore it to make changes."
	}
	return "Division \"" + name + "\" is archived; restore it to make changes."
}

// ErrDivisionArchived is the 409 division_archived error for name ("" when
// unknown).
func ErrDivisionArchived(name string) error {
	return apperr.New(apperr.ErrConflict, CodeDivisionArchived, DivisionArchivedDetail(name))
}

// Err converts a non-Allow decision into the domain error mapped by httpx
// (Hide → 404 not_found, Deny → 403 with Code). It returns nil for Allow.
func (d Decision) Err() error {
	switch d.Effect {
	case Allow:
		return nil
	case Hide:
		return apperr.ErrNotFound
	case Conflict:
		return ErrDivisionArchived("")
	default:
		code := d.Code
		if code == "" {
			code = CodeForbidden
		}
		return apperr.New(apperr.ErrForbidden, code, "You are not allowed to perform this action.")
	}
}

var (
	allow = Decision{Effect: Allow}
	deny  = Decision{Effect: Deny, Code: CodeForbidden}
	hide  = Decision{Effect: Hide}
)

func decideIf(ok bool) Decision {
	if ok {
		return allow
	}
	return deny
}

// pastYear refuses changes to past-year objectives/KPIs for non-admins.
func pastYear(admin bool, r Resource) Decision {
	if r.PastYear && !admin {
		return Decision{Effect: Deny, Code: CodeObjectiveYearClosed}
	}
	return allow
}

// Decide is the central authorization rule table. It is pure and total:
// an unknown action or an invalid role is denied.
//
// Archived divisions (migration 000034): after the normal rule allowed a
// division write action (divisionWrite) on an archived division, the
// decision becomes Conflict (409 division_archived). The order 404 → 403 →
// 409 never reveals the archive state to a caller without the right, and
// every permission flag computed through Can turns false for records of an
// archived division.
func Decide(p Principal, a Action, r Resource) Decision {
	d := decide(p, a, r)
	if d.Effect == Allow && divisionWrite(a) && p.DivisionArchived(r.DivisionID) {
		return Decision{Effect: Conflict, Code: CodeDivisionArchived}
	}
	return d
}

func decide(p Principal, a Action, r Resource) Decision {
	if !p.Role.Valid() || p.UserID == uuid.Nil() || p.TenantID == uuid.Nil() {
		return deny
	}
	admin := p.Role == RoleAdmin
	manager := p.Role == RoleManager

	switch a {
	// --- any authenticated user; lists are filtered in SQL by ReadableDivisions.
	case ActionSessionSelf, ActionMeRead, ActionMeUpdate, ActionMyTasks, ActionMyReviews,
		ActionTenantRead, ActionPeopleList, ActionDivisionList, ActionTeamList,
		ActionObjectiveList, ActionProjectList, ActionTaskList, ActionTemplateRead,
		ActionTelemetry:
		return allow

	// --- tenant and user administration: admin only (403 for others).
	case ActionTimeSelf, ActionKnowledgeList, ActionShareTargetList:
		return allow
	case ActionPublic:
		return allow
	case ActionDashboardView:
		return decideIf(admin || manager || p.Role == RoleSupervisor)
	case ActionProjectTypeList:
		if admin || manager || p.Role == RoleSupervisor {
			return allow
		}
		for _, d := range ReadableDivisions(p).IDs {
			if Decide(p, ActionProjectCreate, Resource{DivisionID: d}).Allowed() {
				return allow
			}
		}
		return deny
	case ActionPlatformRead, ActionPlatformWrite:
		if !p.PlatformAdmin {
			return Decision{Effect: Deny, Code: CodePlatformAdminRequired}
		}
		return allow
	case ActionTenantUpdate, ActionUserList, ActionUserCreate, ActionUserUpdate,
		ActionUserRevokeSessions, ActionDivisionCreate, ActionAuditList:
		return decideIf(admin)
	case ActionUserRead:
		return decideIf(admin || (r.UserID != uuid.Nil() && r.UserID == p.UserID))
	case ActionTemplateWrite:
		return decideIf(admin || manager)
	}

	// --- division-scoped actions: not readable → 404 first (PLAN §2c G2).
	if !scoped(a) {
		return deny
	}
	if r.DivisionID == uuid.Nil() {
		return deny // a scoped action needs its division; fail closed
	}
	sup := p.Supervises(r.DivisionID)
	member := p.MemberOf(r.DivisionID)

	// Knowledge (phase 6) has its own read predicate (same as the SQL list
	// filter): admin, manager, members/supervisors of the owning division,
	// the author, and members of divisions/teams it is shared with.
	switch a {
	case ActionKnowledgeRead, ActionKnowledgeWrite:
		if !p.CanReadDivision(r.DivisionID) && !r.IsCreator && !r.IsShared {
			return hide
		}
		if a == ActionKnowledgeRead {
			return allow
		}
		return decideIf(admin || manager || sup || r.IsCreator)
	case ActionKnowledgeCreate:
		if !p.CanReadDivision(r.DivisionID) {
			return hide
		}
		return decideIf(admin || manager || sup || member)
	}

	readable := p.CanReadDivision(r.DivisionID) || r.IsAssignee || r.IsReviewer || r.IsPIC ||
		r.IsSubmitter || r.IsDecider
	if !readable {
		return hide
	}

	switch a {
	case ActionDivisionRead, ActionTeamRead, ActionObjectiveRead, ActionKpiRead,
		ActionProjectRead, ActionTaskRead:
		return allow

	// Division dashboard (Q2): admin, manager, supervisor of the division.
	case ActionDashboardDivision:
		return decideIf(admin || manager || sup)

	// Structure changes are admin only (J-A1).
	case ActionDivisionRename, ActionDivisionSetSupervisors, ActionTeamCreate,
		ActionTeamUpdate, ActionTeamSetMembers, ActionDivisionArchive:
		return decideIf(admin)

	// Vision/mission (J-V0, Q5): supervisor of the division, manager, admin.
	case ActionDivisionUpdateProfile:
		return decideIf(admin || manager || sup)

	// Objectives and KPIs (Q5): supervisor of the division, manager, admin;
	// a past year is read-only except for admins (G3).
	case ActionObjectiveWrite, ActionKpiWrite:
		if !admin && !manager && !sup {
			return deny
		}
		return pastYear(admin, r)

	// Knowledge links on a KPI (api-gaps-3 #2): the KPI's editors (with the
	// past-year rule), or the KPI's PIC on their own KPI in any year (like
	// the task assignee, owner decision 4a; linking changes no score).
	case ActionKpiLinkKnowledge:
		if r.IsPIC {
			return allow
		}
		return Decide(p, ActionKpiWrite, r)

	// KPI actual (Q10): as above, or the KPI's PIC.
	case ActionKpiUpdateActual:
		if !admin && !manager && !sup && !r.IsPIC {
			return deny
		}
		return pastYear(admin, r)

	// Projects and tasks are created by any division member (Q6).
	// Owner decision 2026-12-13 #1: admins administer the organization but
	// do not create projects (also when an admin is a division member).
	case ActionProjectCreate:
		return decideIf(!admin && (manager || sup || member))
	case ActionTaskCreate:
		return decideIf(admin || manager || sup || member)
	case ActionProjectWrite:
		return decideIf(admin || manager || sup || r.IsCreator)
	// Project reviewers decide task reviews (Q4 rule 1, J-V5 is a supervisor
	// journey): the creator alone may not pick them.
	case ActionProjectSetPeople:
		return decideIf(admin || manager || sup)
	// Undoing a completion (completed → active|cancelled) is reserved to
	// admins and managers: completed_at feeds the duration dashboard.
	case ActionProjectReopen:
		return decideIf(admin || manager)
	case ActionTaskUpdate:
		return decideIf(admin || manager || sup || r.IsCreator || r.IsAssignee)
	// The assignee alone changes only the work state (status, position,
	// checklist); everything else needs ActionTaskManage.
	case ActionTaskDelete, ActionTaskManage:
		return decideIf(admin || manager || sup || r.IsCreator)
	case ActionTaskSubmit:
		return decideIf(admin || manager || sup || r.IsAssignee)
	// Knowledge links on a task (owner decision 2026-12-13 #4a): the task's
	// editors and its assignee, in every task status.
	case ActionTaskLinkKnowledge:
		return decideIf(admin || manager || sup || r.IsCreator || r.IsAssignee)

	// Reviews (Q4): eligibility is computed by the handler; the assignee
	// never reviews their own work.
	// Readable (division visibility, assignee, submitter, decider, eligible
	// reviewer) is enough to read a review.
	case ActionReviewRead:
		return allow
	case ActionReviewDecide:
		switch {
		case r.IsAssignee || r.IsSubmitter:
			return Decision{Effect: Deny, Code: CodeSelfReviewForbidden}
		case !r.IsReviewer:
			return Decision{Effect: Deny, Code: CodeNotAReviewer}
		}
		return allow

	// Time tracking (phase 4): only the task's assignee.
	case ActionTimeStart:
		if !r.IsAssignee {
			return Decision{Effect: Deny, Code: CodeTimerNotAssignee}
		}
		return allow
	}
	return deny
}
