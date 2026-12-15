package authz

import "uuid"

func Can(p Principal, a Action, r Resource) bool { return Decide(p, a, r).Allowed() }

type ProjectPermissions struct {
	CanEdit, CanDelete, CanManagePeople, CanCreateTasks, CanComplete, CanReopen bool
	CanLinkKnowledge                                                            bool
}

type ProjectState struct {
	Status            string
	CompletionBlocked bool
}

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

type ObjectivePermissions struct {
	CanEdit, CanDelete, CanManagePeople, CanManageKpis, CanManageWeights bool
	CanLinkKnowledge                                                     bool
}

func ObjectiveFlags(p Principal, r Resource) ObjectivePermissions {
	w := Can(p, ActionObjectiveWrite, r)
	k := Can(p, ActionKpiWrite, r)
	return ObjectivePermissions{CanEdit: w, CanDelete: w, CanManagePeople: w, CanManageKpis: k, CanManageWeights: k,
		CanLinkKnowledge: w}
}

type KpiPermissions struct {
	CanEdit, CanUpdateActual, CanDelete bool
	CanLinkKnowledge                    bool
	CanCheckin                          bool
}

func KpiFlags(p Principal, r Resource, manualActual bool) KpiPermissions {
	return KpiFlagsSource(p, r, manualActual, false)
}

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

type TaskPermissions struct {
	CanEdit, CanChangeStatus, CanSubmit, CanDelete, CanManageChecklist, CanTrackTime bool
	CanLinkKnowledge, CanSetReviewers                                                bool
}

type TaskState struct {
	Status        string
	HasAssignee   bool
	ProjectClosed bool
	Kpi           *Resource
}

func TaskStatusClosed(status string) bool { return status == "done" || status == "rejected" }

func ProjectStatusClosed(status string) bool { return status == "completed" || status == "cancelled" }

func (s TaskState) timeTrackable() bool { return !s.ProjectClosed && !TaskStatusClosed(s.Status) }

func (s TaskState) workStillChangeable() bool {
	return !s.ProjectClosed && (s.Status == "todo" || s.Status == "in_progress" || s.Status == "revision")
}

func TaskFlags(p Principal, r Resource, st TaskState) TaskPermissions {
	upd := Can(p, ActionTaskUpdate, r) && st.workStillChangeable()
	return TaskPermissions{
		CanEdit:         st.workStillChangeable() && Can(p, ActionTaskManage, r),
		CanChangeStatus: upd,
		CanSubmit:       st.HasAssignee && st.workStillChangeable() && Can(p, ActionTaskSubmit, r),
		CanDelete: !st.ProjectClosed && st.Status != "review" && Can(p, ActionTaskDelete, r) &&
			(st.Kpi == nil || Can(p, ActionKpiUpdateActual, *st.Kpi)),
		CanManageChecklist: upd,
		CanTrackTime:       st.timeTrackable() && Can(p, ActionTimeStart, r),
		CanLinkKnowledge:   Can(p, ActionTaskLinkKnowledge, r),
		CanSetReviewers:    !st.ProjectClosed && !TaskStatusClosed(st.Status) && Can(p, ActionTaskSetReviewers, r),
	}
}

type KnowledgePermissions struct{ CanEdit, CanDelete bool }

func KnowledgeFlags(p Principal, r Resource) KnowledgePermissions {
	w := Can(p, ActionKnowledgeWrite, r)
	return KnowledgePermissions{CanEdit: w, CanDelete: w}
}

type ReviewPermissions struct{ CanDecide, CanApprove bool }

func ReviewFlags(p Principal, r Resource, pending, kpiYearClosed bool) ReviewPermissions {
	decide := pending && Can(p, ActionReviewDecide, r)
	return ReviewPermissions{CanDecide: decide, CanApprove: decide && (!kpiYearClosed || p.Role == RoleAdmin)}
}

type GlobalPermissions struct {
	ManageOrganization, ManageUsers, ManageObjectives, CreateProjects, ReviewTasks,
	ViewAllDivisions, ViewAudit, ManageTemplates, ManageTenant, CreateTasks, CreateKnowledge bool
	ViewDashboard, ManagePlatform bool
	SuggestProjectTypes           bool
}

func Global(p Principal) GlobalPermissions {
	can := func(a Action) bool { return Can(p, a, Resource{}) }
	anyDivision := func(a Action) bool {
		if p.SeesAllDivisions() {
			anyDivisionServesAdminAndManager := p.TenantID
			return Can(p, a, Resource{DivisionID: anyDivisionServesAdminAndManager})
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

type DivisionPermissions struct {
	CanEdit, CanCreateObjective, CanManageSupervisors   bool
	CanCreateProject, CanCreateTask, CanCreateKnowledge bool
	CanViewDashboard                                    bool
	CanManageTeams                                      bool
	CanArchive                                          bool
}

func DivisionFlags(p Principal, d uuid.UUID) DivisionPermissions {
	r := Resource{DivisionID: d}
	return DivisionPermissions{
		CanEdit:              Can(p, ActionDivisionUpdateProfile, r),
		CanCreateObjective:   Can(p, ActionObjectiveWrite, r),
		CanManageSupervisors: Can(p, ActionDivisionSetSupervisors, r),
		CanCreateProject:     Can(p, ActionProjectCreate, r),
		CanCreateTask:        Can(p, ActionTaskCreate, r),
		CanCreateKnowledge:   Can(p, ActionKnowledgeCreate, r),
		CanViewDashboard:     Can(p, ActionDashboardDivision, r),
		CanManageTeams: Can(p, ActionTeamCreate, r) && Can(p, ActionTeamUpdate, r) &&
			Can(p, ActionTeamSetMembers, r),
		CanArchive: Can(p, ActionDivisionArchive, r),
	}
}
