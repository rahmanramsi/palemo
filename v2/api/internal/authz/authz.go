package authz

import (
	"slices"
	"time"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/tz"
)

type Role string

const (
	RoleAdmin      Role = "admin"
	RoleManager    Role = "manager"
	RoleSupervisor Role = "supervisor"
	RoleStaff      Role = "staff"
)

func (r Role) Valid() bool {
	switch r {
	case RoleAdmin, RoleManager, RoleSupervisor, RoleStaff:
		return true
	}
	return false
}

type Principal struct {
	TenantID              uuid.UUID
	UserID                uuid.UUID
	Role                  Role
	SupervisedDivisionIDs []uuid.UUID
	MemberDivisionIDs     []uuid.UUID
	TimeZone              string
	Location              *time.Location
	ArchivedDivisionIDs   []uuid.UUID
	PlatformAdmin         bool
}

func (p Principal) Loc() *time.Location {
	if p.Location != nil {
		return p.Location
	}
	return tz.LoadOrDefault(tz.Default)
}

func (p Principal) DivisionArchived(d uuid.UUID) bool {
	return slices.Contains(p.ArchivedDivisionIDs, d)
}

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

func (p Principal) SeesAllDivisions() bool {
	return p.Role == RoleAdmin || p.Role == RoleManager
}

func (p Principal) Supervises(d uuid.UUID) bool {
	return p.Role == RoleSupervisor && slices.Contains(p.SupervisedDivisionIDs, d)
}

func (p Principal) MemberOf(d uuid.UUID) bool {
	return slices.Contains(p.MemberDivisionIDs, d)
}

func (p Principal) CanReadDivision(d uuid.UUID) bool {
	return p.SeesAllDivisions() || p.Supervises(d) || p.MemberOf(d)
}

type DivisionFilter struct {
	All bool
	IDs []uuid.UUID
}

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

func DashboardDivisions(p Principal) DivisionFilter {
	if p.SeesAllDivisions() {
		return DivisionFilter{All: true}
	}
	if p.Role == RoleSupervisor {
		return DivisionFilter{IDs: slices.Clone(p.SupervisedDivisionIDs)}
	}
	return DivisionFilter{IDs: []uuid.UUID{}}
}

func (f DivisionFilter) Intersect(requested uuid.UUID) (DivisionFilter, bool) {
	if f.All || slices.Contains(f.IDs, requested) {
		return DivisionFilter{IDs: []uuid.UUID{requested}}, true
	}
	return DivisionFilter{IDs: []uuid.UUID{}}, false
}

type Resource struct {
	DivisionID   uuid.UUID
	UserID       uuid.UUID
	IsCreator    bool
	IsAssignee   bool
	IsPIC        bool
	IsReviewer   bool
	IsSubmitter  bool
	IsDecider    bool
	IsTeamMember bool
	IsShared     bool
	PastYear     bool
	PrivateDraft bool
}

type Effect uint8

const (
	Deny Effect = iota
	Allow
	Hide
	Conflict
)

type Decision struct {
	Effect Effect
	Code   string
}

func (d Decision) Allowed() bool { return d.Effect == Allow }

const (
	CodeForbidden             = "forbidden"
	CodeSelfReviewForbidden   = "self_review_forbidden"
	CodeNotAReviewer          = "not_a_reviewer"
	CodeObjectiveYearClosed   = "objective_year_closed"
	CodeTimerNotAssignee      = "timer_not_assignee"
	CodePlatformAdminRequired = "platform_admin_required"
	CodeDivisionArchived      = "division_archived"
)

func DivisionArchivedDetail(name string) string {
	if name == "" {
		return "This division is archived; restore it to make changes."
	}
	return "Division \"" + name + "\" is archived; restore it to make changes."
}

func ErrDivisionArchived(name string) error {
	return apperr.New(apperr.ErrConflict, CodeDivisionArchived, DivisionArchivedDetail(name))
}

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

func refusePastYearUnlessAdmin(admin bool, r Resource) Decision {
	if r.PastYear && !admin {
		return Decision{Effect: Deny, Code: CodeObjectiveYearClosed}
	}
	return allow
}

func Decide(p Principal, a Action, r Resource) Decision {
	d := decideBeforeArchiveCheck(p, a, r)
	if d.Effect == Allow && archiveGuardedWrite(a) && p.DivisionArchived(r.DivisionID) {
		return Decision{Effect: Conflict, Code: CodeDivisionArchived}
	}
	return d
}

func decideBeforeArchiveCheck(p Principal, a Action, r Resource) Decision {
	if !p.Role.Valid() || p.UserID == uuid.Nil() || p.TenantID == uuid.Nil() {
		return deny
	}
	admin := p.Role == RoleAdmin
	manager := p.Role == RoleManager

	switch a {
	case ActionSessionSelf, ActionMeRead, ActionMeUpdate, ActionMyReviews,
		ActionTenantRead, ActionPeopleList, ActionDivisionList, ActionTeamList,
		ActionObjectiveList, ActionProjectList, ActionTaskList, ActionTemplateRead,
		ActionTelemetry:
		return allow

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

	if !divisionScoped(a) {
		return deny
	}
	if r.DivisionID == uuid.Nil() {
		return deny
	}
	sup := p.Supervises(r.DivisionID)
	member := p.MemberOf(r.DivisionID)

	switch a {
	case ActionKnowledgeRead, ActionKnowledgeWrite:
		if r.PrivateDraft && !r.IsCreator {
			return hide
		}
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

	case ActionDashboardDivision:
		return decideIf(admin || manager || sup)

	case ActionDivisionRename, ActionDivisionSetSupervisors, ActionTeamCreate,
		ActionTeamUpdate, ActionTeamSetMembers, ActionDivisionArchive:
		return decideIf(admin)

	case ActionDivisionUpdateProfile:
		return decideIf(admin || manager || sup)

	case ActionObjectiveWrite, ActionKpiWrite:
		if !admin && !manager && !sup {
			return deny
		}
		return refusePastYearUnlessAdmin(admin, r)

	case ActionKpiLinkKnowledge:
		if r.IsPIC {
			return allow
		}
		return Decide(p, ActionKpiWrite, r)

	case ActionKpiUpdateActual:
		if !admin && !manager && !sup && !r.IsPIC {
			return deny
		}
		return refusePastYearUnlessAdmin(admin, r)

	case ActionKpiFeedback:
		if !admin && !manager && !sup {
			return deny
		}
		return refusePastYearUnlessAdmin(admin, r)

	case ActionProjectCreate:
		return decideIf(!admin && (manager || sup || member))
	case ActionTaskCreate:
		return decideIf(admin || manager || sup || member)
	case ActionProjectWrite:
		return decideIf(admin || manager || sup || r.IsCreator)
	case ActionProjectSetPeople:
		return decideIf(admin || manager || sup)
	case ActionProjectReopen:
		return decideIf(admin || manager)
	case ActionTaskUpdate:
		return decideIf(admin || manager || sup || r.IsCreator || r.IsAssignee)
	case ActionTaskDelete, ActionTaskManage:
		return decideIf(admin || manager || sup || r.IsCreator)
	case ActionTaskLinkKnowledge:
		return decideIf(admin || manager || sup || r.IsCreator || r.IsAssignee)
	case ActionTaskSetReviewers:
		return decideIf(!r.IsAssignee && (admin || manager || sup || r.IsCreator))
	case ActionTaskMove, ActionTaskSubmit:
		return decideIf(admin || manager || sup || r.IsCreator || r.IsAssignee || r.IsTeamMember)
	case ActionTaskComment, ActionTaskAttach:
		return decideIf(admin || manager || sup || r.IsCreator || r.IsAssignee || r.IsReviewer || r.IsTeamMember)
	case ActionTaskFollowers:
		return decideIf(admin || sup || r.IsAssignee)
	case ActionLabelWrite:
		return decideIf(admin || manager || sup)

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

	case ActionTimeStart:
		if !r.IsAssignee {
			return Decision{Effect: Deny, Code: CodeTimerNotAssignee}
		}
		return allow
	}
	return deny
}
