package authz

import "uuid"

// Display-only permission flags (openapi.yaml *Permissions, MePermissions).
// Every flag is Decide on the same action and Resource the mutation uses, so
// the UI never offers an action the server would refuse for authorization
// reasons. State rules that are not authorization (task status, KPI
// actual_source, review status) are passed in by the caller and ANDed here,
// so handlers do not re-implement them. Pure: no database access; callers
// pass facts already loaded with the resource (no extra query per row).

// Can reports whether Decide allows action a on r for p.
func Can(p Principal, a Action, r Resource) bool { return Decide(p, a, r).Allowed() }

// ProjectPermissions mirrors openapi ProjectPermissions.
type ProjectPermissions struct {
	CanEdit, CanDelete, CanManagePeople, CanCreateTasks, CanComplete, CanReopen bool
	// CanLinkKnowledge: add/removeProjectKnowledgeLink (= CanEdit, any status).
	CanLinkKnowledge bool
}

// ProjectState is the non-authorization state the project flags depend on.
type ProjectState struct {
	Status string // ProjectStatus value
	// CompletionBlocked: a live task is open (not done/rejected) or has a
	// pending review (409 project_has_open_tasks / project_has_pending_reviews).
	CompletionBlocked bool
}

// ProjectFlags computes the flags; r = Resource{DivisionID, IsCreator} (same as updateProject).
// CanComplete: PATCH status completed from an active project would succeed now.
// CanReopen: PATCH status active on a completed project (admin, manager: ActionProjectReopen).
// CanDelete: deleting a completed project also needs ActionProjectReopen (admin, manager).
func ProjectFlags(p Principal, r Resource, st ProjectState) ProjectPermissions {
	w := Can(p, ActionProjectWrite, r)
	div := Resource{DivisionID: r.DivisionID}
	return ProjectPermissions{
		CanEdit:          w,
		CanDelete:        w && (st.Status != "completed" || Can(p, ActionProjectReopen, div)),
		CanManagePeople:  Can(p, ActionProjectSetPeople, div),
		CanCreateTasks:   Can(p, ActionTaskCreate, div),
		CanComplete:      w && st.Status == "active" && !st.CompletionBlocked,
		CanReopen:        st.Status == "completed" && w && Can(p, ActionProjectReopen, div),
		CanLinkKnowledge: w,
	}
}

// ObjectivePermissions mirrors openapi ObjectivePermissions.
type ObjectivePermissions struct {
	CanEdit, CanDelete, CanManagePeople, CanManageKpis, CanManageWeights bool
	// CanLinkKnowledge: add/removeObjectiveKnowledgeLink (= CanEdit).
	CanLinkKnowledge bool
}

// ObjectiveFlags computes the flags; r = Resource{DivisionID, PastYear} (same as updateObjective).
func ObjectiveFlags(p Principal, r Resource) ObjectivePermissions {
	w := Can(p, ActionObjectiveWrite, r)
	k := Can(p, ActionKpiWrite, r)
	return ObjectivePermissions{CanEdit: w, CanDelete: w, CanManagePeople: w, CanManageKpis: k, CanManageWeights: k,
		CanLinkKnowledge: w}
}

// KpiPermissions mirrors openapi KpiPermissions.
type KpiPermissions struct {
	CanEdit, CanUpdateActual, CanDelete bool
	// CanLinkKnowledge: add/removeKpiKnowledgeLink (= CanEdit, or the KPI's PIC).
	CanLinkKnowledge bool
	// CanCheckin: upsert/update/deleteKpiCheckin (the update-actual right,
	// only for KPIs whose actual comes from check-ins).
	CanCheckin bool
}

// KpiFlags computes the flags; r = Resource{DivisionID, PastYear, IsPIC} (same as updateKpi);
// manualActual is actual_source == "manual" (only manual actuals are editable).
func KpiFlags(p Principal, r Resource, manualActual bool) KpiPermissions {
	return KpiFlagsSource(p, r, manualActual, false)
}

// KpiFlagsSource is KpiFlags with checkins = actual_source "checkins"
// (package 5: CanCheckin = the update-actual right on such a KPI).
func KpiFlagsSource(p Principal, r Resource, manualActual, checkins bool) KpiPermissions {
	w := Can(p, ActionKpiWrite, r)
	upd := (manualActual || checkins) && Can(p, ActionKpiUpdateActual, r)
	return KpiPermissions{
		CanEdit:          w,
		CanUpdateActual:  manualActual && upd,
		CanDelete:        w,
		CanLinkKnowledge: Can(p, ActionKpiLinkKnowledge, r),
		CanCheckin:       checkins && upd,
	}
}

// TaskPermissions mirrors openapi TaskPermissions.
type TaskPermissions struct {
	CanEdit, CanChangeStatus, CanSubmit, CanDelete, CanManageChecklist, CanTrackTime bool
	// CanLinkKnowledge: add/removeTaskKnowledgeLink (editors and the
	// assignee; every task status).
	CanLinkKnowledge bool
}

// TaskState is the non-authorization state the task flags depend on.
type TaskState struct {
	Status        string // TaskStatus value
	HasAssignee   bool
	ProjectClosed bool // parent project completed/cancelled (409 project_closed)
	// Kpi is the parent KPI's Resource{DivisionID, IsPIC, PastYear} (nil
	// without a live KPI): deleteTask also requires ActionKpiUpdateActual on it.
	Kpi *Resource
}

// TaskStatusClosed reports a terminal task status (done/rejected): no timer
// may start (startTimer 409 task_closed) and the task flags are off.
func TaskStatusClosed(status string) bool { return status == "done" || status == "rejected" }

// ProjectStatusClosed reports a completed/cancelled parent project (409
// project_closed for task mutations, submit and startTimer).
func ProjectStatusClosed(status string) bool { return status == "completed" || status == "cancelled" }

// timeTrackable mirrors timetracking.Start's state checks: not done/rejected
// (a task under review may still be tracked) and the project not closed.
func (s TaskState) timeTrackable() bool { return !s.ProjectClosed && !TaskStatusClosed(s.Status) }

// open: the work may still change (not under review, not done/rejected,
// project not closed), mirroring tasks.Update/checklist/submit conflicts.
func (s TaskState) open() bool {
	return !s.ProjectClosed && (s.Status == "todo" || s.Status == "in_progress" || s.Status == "revision")
}

// TaskFlags computes the flags; r = Resource{DivisionID, IsCreator, IsAssignee} (same as
// updateTask/submitTask/startTimer/deleteTask).
func TaskFlags(p Principal, r Resource, st TaskState) TaskPermissions {
	upd := Can(p, ActionTaskUpdate, r) && st.open()
	return TaskPermissions{
		CanEdit:         st.open() && Can(p, ActionTaskManage, r),
		CanChangeStatus: upd,
		CanSubmit:       st.HasAssignee && st.open() && Can(p, ActionTaskSubmit, r),
		CanDelete: !st.ProjectClosed && st.Status != "review" && Can(p, ActionTaskDelete, r) &&
			(st.Kpi == nil || Can(p, ActionKpiUpdateActual, *st.Kpi)),
		CanManageChecklist: upd,
		CanTrackTime:       st.timeTrackable() && Can(p, ActionTimeStart, r),
		CanLinkKnowledge:   Can(p, ActionTaskLinkKnowledge, r),
	}
}

// KnowledgePermissions mirrors openapi KnowledgePermissions.
type KnowledgePermissions struct{ CanEdit, CanDelete bool }

// KnowledgeFlags computes the flags; r = Resource{DivisionID, IsCreator, IsShared}.
func KnowledgeFlags(p Principal, r Resource) KnowledgePermissions {
	w := Can(p, ActionKnowledgeWrite, r)
	return KnowledgePermissions{CanEdit: w, CanDelete: w}
}

// ReviewPermissions mirrors openapi ReviewPermissions.
type ReviewPermissions struct{ CanDecide, CanApprove bool }

// ReviewFlags computes the flags; r = Resource{DivisionID, IsAssignee, IsSubmitter, IsDecider,
// IsReviewer (current eligibility, as decideReview computes it)}. kpiYearClosed: the task's
// KPI objective is a past year — approving is then admin-only (403 objective_year_closed).
func ReviewFlags(p Principal, r Resource, pending, kpiYearClosed bool) ReviewPermissions {
	decide := pending && Can(p, ActionReviewDecide, r)
	return ReviewPermissions{CanDecide: decide, CanApprove: decide && (!kpiYearClosed || p.Role == RoleAdmin)}
}

// GlobalPermissions mirrors openapi MePermissions.
type GlobalPermissions struct {
	ManageOrganization, ManageUsers, ManageObjectives, CreateProjects, ReviewTasks,
	ViewAllDivisions, ViewAudit, ManageTemplates, ManageTenant, CreateTasks, CreateKnowledge bool
	// Wave 5: dashboard nav (admin, manager, supervisor) and platform nav
	// (users.platform_admin).
	ViewDashboard, ManagePlatform bool
	// SuggestProjectTypes: listProjectTypes is allowed.
	SuggestProjectTypes bool
}

// Global derives the /me flags from the principal only (role and division
// assignments already loaded), via Decide.
func Global(p Principal) GlobalPermissions {
	can := func(a Action) bool { return Can(p, a, Resource{}) }
	anyDivision := func(a Action) bool {
		if p.SeesAllDivisions() {
			// Any non-nil division: admin/manager rules do not depend on which.
			return Can(p, a, Resource{DivisionID: p.TenantID})
		}
		for _, d := range ReadableDivisions(p).IDs {
			if Can(p, a, Resource{DivisionID: d}) {
				return true
			}
		}
		return false
	}
	return GlobalPermissions{
		ManageOrganization:  can(ActionDivisionCreate),
		ManageUsers:         can(ActionUserList),
		ManageObjectives:    anyDivision(ActionObjectiveWrite),
		CreateProjects:      anyDivision(ActionProjectCreate),
		ReviewTasks:         p.Role != RoleStaff && (p.SeesAllDivisions() || len(p.SupervisedDivisionIDs) > 0),
		ViewAllDivisions:    p.SeesAllDivisions(),
		ViewAudit:           can(ActionAuditList),
		ManageTemplates:     can(ActionTemplateWrite),
		ManageTenant:        can(ActionTenantUpdate),
		CreateTasks:         anyDivision(ActionTaskCreate),
		CreateKnowledge:     anyDivision(ActionKnowledgeCreate),
		ViewDashboard:       can(ActionDashboardView),
		ManagePlatform:      can(ActionPlatformRead),
		SuggestProjectTypes: can(ActionProjectTypeList),
	}
}

// DivisionPermissions mirrors openapi DivisionPermissions.
type DivisionPermissions struct {
	CanEdit, CanCreateObjective, CanManageSupervisors   bool
	CanCreateProject, CanCreateTask, CanCreateKnowledge bool
	CanViewDashboard                                    bool
	// CanManageTeams: createTeam in d, updateTeam/deleteTeam/setTeamMembers
	// on its teams (the same decisions the team routes use).
	CanManageTeams bool
	// CanArchive: archiveDivision and unarchiveDivision (admin).
	CanArchive bool
}

// DivisionFlags computes the flags of division d for p (same actions as
// updateDivision vision/mission, createObjective, setDivisionSupervisors,
// createProject, createTask, createKnowledge in division d; CanViewDashboard
// = getDashboardDivision / getDashboardWorkload for d).
// Pure: the principal already carries the supervision/membership sets, so a
// page of divisions needs no extra query.
func DivisionFlags(p Principal, d uuid.UUID) DivisionPermissions {
	r := Resource{DivisionID: d}
	return DivisionPermissions{
		CanEdit:              Can(p, ActionDivisionUpdateProfile, r),
		CanCreateObjective:   Can(p, ActionObjectiveWrite, r),
		CanManageSupervisors: Can(p, ActionDivisionSetSupervisors, r),
		CanCreateProject:     Can(p, ActionProjectCreate, r),
		CanCreateTask:        Can(p, ActionTaskCreate, r),
		CanCreateKnowledge:   Can(p, ActionKnowledgeCreate, r),
		// Same decision as getDashboardDivision / getDashboardWorkload.
		CanViewDashboard: Can(p, ActionDashboardDivision, r),
		CanManageTeams: Can(p, ActionTeamCreate, r) && Can(p, ActionTeamUpdate, r) &&
			Can(p, ActionTeamSetMembers, r),
		CanArchive: Can(p, ActionDivisionArchive, r),
	}
}
