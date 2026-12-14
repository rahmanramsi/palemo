package authz

// Action names a permission checked by Decide. Values are stable strings
// (used in logs only).
type Action string

const (
	// Any authenticated user.
	ActionSessionSelf   Action = "session.self" // logout, logout-all
	ActionMeRead        Action = "me.read"
	ActionMeUpdate      Action = "me.update"
	ActionMyTasks       Action = "me.tasks"
	ActionMyReviews     Action = "me.reviews"
	ActionTenantRead    Action = "tenant.read"
	ActionPeopleList    Action = "people.list"
	ActionDivisionList  Action = "division.list"
	ActionTeamList      Action = "team.list"
	ActionObjectiveList Action = "objective.list"
	ActionProjectList   Action = "project.list"
	ActionTaskList      Action = "task.list"
	ActionTemplateRead  Action = "template.read"
	// Own timer: active entry, own entries, stop (wave 4, J-S3).
	ActionTimeSelf Action = "time.self"
	// Knowledge list: filtered in SQL by the knowledge read predicate.
	ActionKnowledgeList Action = "knowledge.list"
	// Share-target picker (listShareTargets): tenant-wide division/team
	// names only, deliberately NOT limited by division visibility.
	ActionShareTargetList Action = "share_target.list"
	// Session optional (reportClientError) or any authenticated (recordEvent).
	ActionTelemetry Action = "telemetry.write"

	// Public (no session): login options (getAuthConfig) and the Ecopa
	// onboarding operations, which are authenticated by the single-use
	// onboarding cookie inside the handler, never by a session.
	ActionPublic Action = "public"

	// Dashboard (phase 5): admin, manager, supervisor (staff → 403). Lists
	// are narrowed in SQL by DashboardDivisions.
	ActionDashboardView Action = "dashboard.view"
	// Project type suggestions (listProjectTypes): the dashboard roles, or a
	// user who may create a project in at least one division (staff member).
	// Types are narrowed in SQL to readable projects.
	ActionProjectTypeList Action = "project_type.list"

	// Platform (instance) administration (phase 8): users.platform_admin,
	// read from the database on every request; never grants tenant data.
	ActionPlatformRead  Action = "platform.read"
	ActionPlatformWrite Action = "platform.write"

	// Admin only.
	ActionTenantUpdate Action = "tenant.update" // incl. timezone, audit retention
	// Audit view (J-A3).
	ActionAuditList          Action = "audit.list"
	ActionUserList           Action = "user.list"
	ActionUserCreate         Action = "user.create"
	ActionUserUpdate         Action = "user.update"
	ActionUserRevokeSessions Action = "user.revoke_sessions"
	ActionDivisionCreate     Action = "division.create"
	// Admin or manager (tenant-wide project templates, J-M2).
	ActionTemplateWrite Action = "template.write"
	// Admin, or the user themself.
	ActionUserRead Action = "user.read"

	// Division-scoped (Resource.DivisionID required; unreadable → 404).
	ActionDivisionRead           Action = "division.read"
	ActionDivisionRename         Action = "division.rename"         // name: admin
	ActionDivisionUpdateProfile  Action = "division.update_profile" // vision/mission: admin, manager, supervisor
	ActionDivisionSetSupervisors Action = "division.set_supervisors"
	// Archive/unarchive a division (admin). Never refused for being archived:
	// it is the action that changes that state.
	ActionDivisionArchive  Action = "division.archive"
	ActionTeamRead         Action = "team.read"
	ActionTeamCreate       Action = "team.create"
	ActionTeamUpdate       Action = "team.update"
	ActionTeamSetMembers   Action = "team.set_members"
	ActionObjectiveRead    Action = "objective.read"
	ActionObjectiveWrite   Action = "objective.write" // create/update/delete/people/weights
	ActionKpiRead          Action = "kpi.read"
	ActionKpiWrite         Action = "kpi.write"
	ActionKpiUpdateActual  Action = "kpi.update_actual"
	ActionProjectRead      Action = "project.read"
	ActionProjectCreate    Action = "project.create"
	ActionProjectWrite     Action = "project.write"      // update/delete
	ActionProjectSetPeople Action = "project.set_people" // members and reviewers: not the creator
	ActionProjectReopen    Action = "project.reopen"     // leave completed (→ active|cancelled): admin, manager
	ActionTaskRead         Action = "task.read"
	ActionTaskCreate       Action = "task.create"
	ActionTaskUpdate       Action = "task.update" // incl. checklist
	ActionTaskDelete       Action = "task.delete"
	ActionTaskManage       Action = "task.manage" // reassign, reschedule, re-parent, rename: not the assignee alone
	ActionTaskSubmit       Action = "task.submit"
	// Link/unlink knowledge on a task (owner decision 4a): division supervisor,
	// manager, admin, creator or the assignee (any task status).
	ActionTaskLinkKnowledge Action = "task.link_knowledge"
	// Link/unlink knowledge on a KPI (api-gaps-3 #2, as 4a for tasks): the
	// KPI's editors (ActionKpiWrite incl. the past-year rule) or its PIC
	// (own KPI only; any year in which the PIC may read it).
	ActionKpiLinkKnowledge Action = "kpi.link_knowledge"
	ActionReviewRead       Action = "review.read"
	ActionReviewDecide     Action = "review.decide"
	// Timer on a task: the assignee only (403 timer_not_assignee).
	ActionTimeStart Action = "time.start"
	// Knowledge (phase 6). Readability is the knowledge predicate (author,
	// owning division, shares, manager, admin), not plain division visibility.
	ActionKnowledgeRead   Action = "knowledge.read"
	ActionKnowledgeCreate Action = "knowledge.create"
	ActionKnowledgeWrite  Action = "knowledge.write" // update/delete
	// Dashboard of one division (J-V3 workload, J-V4): admin, manager, or a
	// supervisor of that division. Unreadable division → 404; readable but
	// not allowed (staff member) → 403.
	ActionDashboardDivision Action = "dashboard.division"
)

func scoped(a Action) bool {
	switch a {
	case ActionDivisionRead, ActionDivisionRename, ActionDivisionUpdateProfile,
		ActionDivisionSetSupervisors, ActionDivisionArchive, ActionTeamRead, ActionTeamCreate, ActionTeamUpdate,
		ActionTeamSetMembers, ActionObjectiveRead, ActionObjectiveWrite, ActionKpiRead,
		ActionKpiWrite, ActionKpiUpdateActual, ActionProjectRead, ActionProjectCreate,
		ActionProjectWrite, ActionProjectSetPeople, ActionProjectReopen, ActionTaskRead, ActionTaskCreate, ActionTaskUpdate,
		ActionTaskDelete, ActionTaskManage, ActionTaskSubmit, ActionTaskLinkKnowledge, ActionKpiLinkKnowledge, ActionReviewRead, ActionReviewDecide,
		ActionTimeStart, ActionKnowledgeRead, ActionKnowledgeCreate, ActionKnowledgeWrite,
		ActionDashboardDivision:
		return true
	}
	return false
}

// divisionWrite reports whether a is a division-scoped action that changes
// the division or a record inside it: refused with 409 division_archived on
// an archived division (Decide) and re-checked inside the mutation
// transaction (Require records the division; handlers.Deps.InTx checks it).
// Reads, the division dashboard and archive/unarchive itself are not writes.
func divisionWrite(a Action) bool {
	switch a {
	case ActionDivisionRead, ActionTeamRead, ActionObjectiveRead, ActionKpiRead, ActionProjectRead,
		ActionTaskRead, ActionReviewRead, ActionKnowledgeRead, ActionDashboardDivision,
		ActionDivisionArchive:
		return false
	}
	return scoped(a)
}
