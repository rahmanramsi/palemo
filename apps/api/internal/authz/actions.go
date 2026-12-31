package authz

type Action string

const (
	ActionSessionSelf     Action = "session.self"
	ActionMeRead          Action = "me.read"
	ActionMeUpdate        Action = "me.update"
	ActionMyReviews       Action = "me.reviews"
	ActionTenantRead      Action = "tenant.read"
	ActionPeopleList      Action = "people.list"
	ActionDivisionList    Action = "division.list"
	ActionTeamList        Action = "team.list"
	ActionObjectiveList   Action = "objective.list"
	ActionProjectList     Action = "project.list"
	ActionTaskList        Action = "task.list"
	ActionTimeSelf        Action = "time.self"
	ActionKnowledgeList   Action = "knowledge.list"
	ActionShareTargetList Action = "share_target.list"
	ActionSearch          Action = "search.read"
	ActionTelemetry       Action = "telemetry.write"

	ActionPublic Action = "public"

	ActionDashboardOverview Action = "dashboard.overview"

	ActionPersonalScoreRead Action = "personal_score.read"
	ActionPersonalScoreSet  Action = "personal_score.set"

	ActionPlatformRead  Action = "platform.read"
	ActionPlatformWrite Action = "platform.write"

	ActionTenantUpdate       Action = "tenant.update"
	ActionAuditList          Action = "audit.list"
	ActionUserList           Action = "user.list"
	ActionUserCreate         Action = "user.create"
	ActionUserUpdate         Action = "user.update"
	ActionUserRevokeSessions Action = "user.revoke_sessions"
	ActionDivisionCreate     Action = "division.create"
	ActionUserRead           Action = "user.read"

	ActionDivisionRead          Action = "division.read"
	ActionDivisionRename        Action = "division.rename"
	ActionDivisionUpdateProfile Action = "division.update_profile"
	ActionDivisionMemberManage  Action = "division.member_manage"
	ActionDivisionArchive       Action = "division.archive"
	ActionDivisionSetTaskPrefix Action = "division.set_task_prefix"
	ActionTeamRead              Action = "team.read"
	ActionTeamCreate            Action = "team.create"
	ActionTeamUpdate            Action = "team.update"
	ActionTeamSetMembers        Action = "team.set_members"
	ActionObjectiveRead         Action = "objective.read"
	ActionObjectiveWrite        Action = "objective.write"
	ActionKpiRead               Action = "kpi.read"
	ActionKpiWrite              Action = "kpi.write"
	ActionKpiUpdateActual       Action = "kpi.update_actual"
	ActionProjectRead           Action = "project.read"
	ActionProjectCreate         Action = "project.create"
	ActionProjectWrite          Action = "project.write"
	ActionProjectSetPeople      Action = "project.set_people"
	ActionProjectReopen         Action = "project.reopen"
	ActionTaskRead              Action = "task.read"
	ActionTaskCreate            Action = "task.create"
	ActionTaskUpdate            Action = "task.update"
	ActionTaskDelete            Action = "task.delete"
	ActionTaskManage            Action = "task.manage"
	ActionTaskSubmit            Action = "task.submit"
	ActionTaskSetReviewers      Action = "task.set_reviewers"
	ActionTaskMove              Action = "task.move"
	ActionTaskTurnOffReview     Action = "task.turn_off_review"
	ActionTaskSetLabels         Action = "task.set_labels"
	ActionTaskArchive           Action = "task.archive"
	ActionTaskLinkKpi           Action = "task.link_kpi"
	ActionSeriesSetReviewers    Action = "recurring_series.set_reviewers"
	ActionTaskComment           Action = "task.comment"
	ActionTaskAttach            Action = "task.attach"
	ActionTaskFollowers         Action = "task.followers"
	ActionKpiFeedback           Action = "kpi.feedback"
	ActionLabelWrite            Action = "label.write"
	ActionReviewRead            Action = "review.read"
	ActionReviewDecide          Action = "review.decide"
	ActionTimeStart             Action = "time.start"
	ActionKnowledgeRead         Action = "knowledge.read"
	ActionKnowledgeCreate       Action = "knowledge.create"
	ActionKnowledgeWrite        Action = "knowledge.write"
	ActionKnowledgeComment      Action = "knowledge.comment"
	ActionDashboardDivision     Action = "dashboard.division"
	ActionPersonalScoreCheck    Action = "personal_score.check"
)

func divisionScoped(a Action) bool {
	switch a {
	case ActionDivisionRead, ActionDivisionRename, ActionDivisionUpdateProfile,
		ActionDivisionMemberManage, ActionDivisionArchive, ActionDivisionSetTaskPrefix, ActionTeamRead, ActionTeamCreate, ActionTeamUpdate,
		ActionTeamSetMembers, ActionObjectiveRead, ActionObjectiveWrite, ActionKpiRead,
		ActionKpiWrite, ActionKpiUpdateActual, ActionProjectRead, ActionProjectCreate,
		ActionProjectWrite, ActionProjectSetPeople, ActionProjectReopen, ActionTaskRead, ActionTaskCreate, ActionTaskUpdate,
		ActionTaskDelete, ActionTaskManage, ActionTaskSubmit, ActionTaskSetReviewers, ActionTaskMove,
		ActionTaskTurnOffReview, ActionTaskSetLabels, ActionTaskArchive, ActionTaskLinkKpi, ActionSeriesSetReviewers, ActionTaskComment, ActionTaskAttach, ActionTaskFollowers, ActionKpiFeedback, ActionLabelWrite, ActionReviewRead, ActionReviewDecide,
		ActionTimeStart, ActionKnowledgeRead, ActionKnowledgeCreate, ActionKnowledgeWrite, ActionKnowledgeComment,
		ActionDashboardDivision, ActionPersonalScoreCheck:
		return true
	}
	return false
}

func archiveGuardedWrite(a Action) bool {
	switch a {
	case ActionDivisionRead, ActionTeamRead, ActionObjectiveRead, ActionKpiRead, ActionProjectRead,
		ActionTaskRead, ActionReviewRead, ActionKnowledgeRead, ActionDashboardDivision,
		ActionDivisionArchive:
		return false
	}
	return divisionScoped(a)
}

func autoScoped(a Action) bool {
	return a != ActionKnowledgeRead && a != ActionKnowledgeComment && divisionScoped(a)
}
