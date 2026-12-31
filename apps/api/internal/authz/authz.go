package authz

import (
	"slices"
	"time"
	"uuid"

	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/tz"
)

type TenantRole string

const (
	TenantRoleNone    TenantRole = ""
	TenantRoleAdmin   TenantRole = "admin"
	TenantRoleManager TenantRole = "manager"
)

func (r TenantRole) Valid() bool {
	switch r {
	case TenantRoleNone, TenantRoleAdmin, TenantRoleManager:
		return true
	}
	return false
}

type DivisionRole string

const (
	DivisionRoleSupervisor DivisionRole = "supervisor"
	DivisionRoleStaff      DivisionRole = "staff"
)

func (r DivisionRole) Valid() bool {
	return r == DivisionRoleSupervisor || r == DivisionRoleStaff
}

type Membership struct {
	DivisionID uuid.UUID
	Role       DivisionRole
}

type Principal struct {
	TenantID            uuid.UUID
	UserID              uuid.UUID
	TenantRole          TenantRole
	Memberships         []Membership
	TimeZone            string
	Location            *time.Location
	ArchivedDivisionIDs []uuid.UUID
	PlatformAdmin       bool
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

func (p Principal) IsAdmin() bool { return p.TenantRole == TenantRoleAdmin }

func (p Principal) IsManager() bool { return p.TenantRole == TenantRoleManager }

func (p Principal) SeesAllDivisions() bool { return p.IsAdmin() || p.IsManager() }

func (p Principal) RoleIn(d uuid.UUID) (DivisionRole, bool) {
	if d == uuid.Nil() {
		return "", false
	}
	for _, m := range p.Memberships {
		if m.DivisionID == d {
			return m.Role, true
		}
	}
	return "", false
}

func (p Principal) MemberOf(d uuid.UUID) bool {
	_, ok := p.RoleIn(d)
	return ok
}

func (p Principal) Supervises(d uuid.UUID) bool {
	r, ok := p.RoleIn(d)
	return ok && r == DivisionRoleSupervisor
}

func (p Principal) SupervisedDivisions() []uuid.UUID {
	out := make([]uuid.UUID, 0, len(p.Memberships))
	for _, m := range p.Memberships {
		if m.Role == DivisionRoleSupervisor {
			out = append(out, m.DivisionID)
		}
	}
	return out
}

func (p Principal) SupervisesAny() bool {
	return slices.ContainsFunc(p.Memberships, func(m Membership) bool { return m.Role == DivisionRoleSupervisor })
}

func (p Principal) CanReadDivision(d uuid.UUID) bool {
	if d == uuid.Nil() {
		return false
	}
	return p.SeesAllDivisions() || p.MemberOf(d)
}

type Resource struct {
	DivisionID       uuid.UUID
	UserID           uuid.UUID
	IsCreator        bool
	IsAssignee       bool
	WasAssignee      bool
	IsPIC            bool
	IsReviewer       bool
	IsSubmitter      bool
	IsDecider        bool
	IsTeamMember     bool
	IsShared         bool
	PastYear         bool
	PrivateDraft     bool
	SupervisorChange bool
	TaskClosed       bool
	SupervisedPerson bool
	OnlyScoreSetter  bool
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
	CodeOwnScoreForbidden     = "own_score_forbidden"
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

func isSelf(p Principal, r Resource) bool { return r.UserID != uuid.Nil() && r.UserID == p.UserID }

func refuseOwnScore(p Principal, r Resource, mayDecideForOthers bool) Decision {
	if mayDecideForOthers && isSelf(p, r) {
		return Decision{Effect: Deny, Code: CodeOwnScoreForbidden}
	}
	return decideIf(mayDecideForOthers && r.UserID != uuid.Nil())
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
	if !p.TenantRole.Valid() || p.UserID == uuid.Nil() || p.TenantID == uuid.Nil() {
		return deny
	}
	admin := p.IsAdmin()
	manager := p.IsManager()

	switch a {
	case ActionSessionSelf, ActionMeRead, ActionMeUpdate, ActionMyReviews,
		ActionTenantRead, ActionPeopleList, ActionDivisionList, ActionTeamList,
		ActionObjectiveList, ActionProjectList, ActionTaskList,
		ActionTelemetry:
		return allow

	case ActionTimeSelf, ActionKnowledgeList, ActionShareTargetList, ActionSearch:
		return allow
	case ActionPublic:
		return allow
	case ActionDashboardOverview:
		return decideIf(admin || manager || p.SupervisesAny())
	case ActionPersonalScoreRead:
		if admin || manager || r.SupervisedPerson || isSelf(p, r) {
			return allow
		}
		return hide
	case ActionPersonalScoreSet:
		if (admin || manager) && r.OnlyScoreSetter && isSelf(p, r) {
			return allow
		}
		return refuseOwnScore(p, r, admin || manager)
	case ActionPlatformRead, ActionPlatformWrite:
		if !p.PlatformAdmin {
			return Decision{Effect: Deny, Code: CodePlatformAdminRequired}
		}
		return allow
	case ActionTenantUpdate, ActionUserList, ActionUserCreate, ActionUserUpdate,
		ActionUserRevokeSessions, ActionDivisionCreate, ActionAuditList:
		return decideIf(admin)
	case ActionUserRead:
		return decideIf(admin || isSelf(p, r))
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
	case ActionKnowledgeRead, ActionKnowledgeWrite, ActionKnowledgeComment:
		if r.PrivateDraft && !r.IsCreator {
			return hide
		}
		ownDraft := r.PrivateDraft && r.IsCreator
		if !p.CanReadDivision(r.DivisionID) && !ownDraft && !r.IsShared {
			return hide
		}
		if a != ActionKnowledgeWrite {
			return allow
		}
		return decideIf(admin || manager || sup || r.IsCreator)
	case ActionKnowledgeCreate:
		if !p.CanReadDivision(r.DivisionID) {
			return hide
		}
		return decideIf(admin || manager || sup || member)
	}

	if !p.CanReadDivision(r.DivisionID) {
		return hide
	}

	switch a {
	case ActionDivisionRead, ActionTeamRead, ActionObjectiveRead, ActionKpiRead,
		ActionProjectRead, ActionTaskRead:
		return allow

	case ActionDashboardDivision:
		return decideIf(admin || manager || sup)
	case ActionPersonalScoreCheck:
		return refuseOwnScore(p, r, sup)

	case ActionDivisionMemberManage:
		switch {
		case admin:
			return allow
		case sup && !r.SupervisorChange:
			return allow
		}
		return deny

	case ActionDivisionRename, ActionDivisionSetTaskPrefix, ActionTeamCreate,
		ActionTeamUpdate, ActionTeamSetMembers, ActionDivisionArchive:
		return decideIf(admin)

	case ActionDivisionUpdateProfile:
		return decideIf(admin || manager || sup)

	case ActionObjectiveWrite, ActionKpiWrite:
		if !admin && !manager && !sup {
			return deny
		}
		return refusePastYearUnlessAdmin(admin, r)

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
		return decideIf(manager || member)
	case ActionTaskCreate:
		return decideIf(admin || manager || sup || member)
	case ActionProjectWrite:
		return decideIf(admin || manager || sup || r.IsCreator)
	case ActionProjectSetPeople:
		return decideIf(admin || manager || sup)
	case ActionProjectReopen:
		return decideIf(admin || manager)
	case ActionTaskUpdate, ActionTaskSetReviewers:
		return decideIf(admin || manager || member)
	case ActionTaskLinkKpi:
		if !admin && !manager && !member {
			return deny
		}
		return refusePastYearUnlessAdmin(admin, r)
	case ActionTaskDelete:
		if !admin && !manager && !sup && !r.IsCreator {
			return deny
		}
		return refusePastYearUnlessAdmin(admin, r)
	case ActionTaskManage:
		return decideIf(admin || manager || sup || r.IsCreator)
	case ActionTaskTurnOffReview, ActionSeriesSetReviewers:
		return decideIf(!r.IsAssignee && (admin || manager || sup || r.IsCreator && !r.WasAssignee))
	case ActionTaskMove, ActionTaskSubmit:
		return decideIf(admin || manager || sup || r.IsCreator || r.IsAssignee || r.IsTeamMember || member && !r.TaskClosed)
	case ActionTaskSetLabels, ActionTaskArchive:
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
