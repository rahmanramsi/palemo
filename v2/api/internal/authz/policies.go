package authz

import (
	"strings"
	"unicode"
	"unicode/utf8"
)

type Auth uint8

const (
	AuthRequired Auth = iota
	AuthOptional
	AuthNone
)

type ResourceFrom uint8

const (
	ResNone ResourceFrom = iota
	ResDivisionPath
	ResUserPath
	ResHandler
)

type Policy struct {
	Pattern  string
	Auth     Auth
	Action   Action
	Resource ResourceFrom
}

var Policies = map[string]Policy{
	"devLogin":  {Pattern: "POST /auth/dev-login", Auth: AuthNone, Action: ActionSessionSelf},
	"logout":    {Pattern: "POST /auth/logout", Action: ActionSessionSelf},
	"logoutAll": {Pattern: "POST /auth/logout-all", Action: ActionSessionSelf},

	"getMe":         {Pattern: "GET /me", Action: ActionMeRead},
	"updateMe":      {Pattern: "PATCH /me", Action: ActionMeUpdate},
	"listMyReviews": {Pattern: "GET /me/reviews", Action: ActionMyReviews},

	"getWorkspaceTabs":     {Pattern: "GET /me/workspace-tabs", Action: ActionMeRead},
	"replaceWorkspaceTabs": {Pattern: "PUT /me/workspace-tabs", Action: ActionMeUpdate},

	"listMyTimeEntries":    {Pattern: "GET /me/time-entries", Action: ActionTimeSelf},
	"getMyActiveTimeEntry": {Pattern: "GET /me/time-entries/active", Action: ActionTimeSelf},
	"startTimer":           {Pattern: "POST /time-entries/start", Action: ActionTimeStart, Resource: ResHandler},
	"stopTimer":            {Pattern: "POST /time-entries/stop", Action: ActionTimeSelf},

	"listKnowledge":                    {Pattern: "GET /knowledge", Action: ActionKnowledgeList},
	"createKnowledge":                  {Pattern: "POST /knowledge", Action: ActionKnowledgeCreate, Resource: ResHandler},
	"getKnowledge":                     {Pattern: "GET /knowledge/{knowledge_id}", Action: ActionKnowledgeRead, Resource: ResHandler},
	"updateKnowledge":                  {Pattern: "PATCH /knowledge/{knowledge_id}", Action: ActionKnowledgeWrite, Resource: ResHandler},
	"deleteKnowledge":                  {Pattern: "DELETE /knowledge/{knowledge_id}", Action: ActionKnowledgeWrite, Resource: ResHandler},
	"getKnowledgeDocument":             {Pattern: "GET /knowledge/{knowledge_id}/document", Action: ActionKnowledgeRead, Resource: ResHandler},
	"putKnowledgeDocument":             {Pattern: "PUT /knowledge/{knowledge_id}/document", Action: ActionKnowledgeWrite, Resource: ResHandler},
	"getKnowledgeDocumentMedia":        {Pattern: "GET /knowledge/{knowledge_id}/document/media/{name}", Action: ActionKnowledgeRead, Resource: ResHandler},
	"listKnowledgeDocumentVersions":    {Pattern: "GET /knowledge/{knowledge_id}/document/versions", Action: ActionKnowledgeRead, Resource: ResHandler},
	"getKnowledgeDocumentVersion":      {Pattern: "GET /knowledge/{knowledge_id}/document/versions/{version_id}", Action: ActionKnowledgeRead, Resource: ResHandler},
	"getKnowledgeDocumentVersionFile":  {Pattern: "GET /knowledge/{knowledge_id}/document/versions/{version_id}/file", Action: ActionKnowledgeRead, Resource: ResHandler},
	"getKnowledgeDocumentVersionMedia": {Pattern: "GET /knowledge/{knowledge_id}/document/versions/{version_id}/media/{name}", Action: ActionKnowledgeRead, Resource: ResHandler},
	"restoreKnowledgeDocumentVersion":  {Pattern: "POST /knowledge/{knowledge_id}/document/versions/{version_id}/restore", Action: ActionKnowledgeWrite, Resource: ResHandler},
	"createKnowledgeDocumentVersion":   {Pattern: "POST /knowledge/{knowledge_id}/document/versions", Action: ActionKnowledgeWrite, Resource: ResHandler},
	"closeKnowledgeEditor":             {Pattern: "POST /knowledge/{knowledge_id}/close", Action: ActionKnowledgeWrite, Resource: ResHandler},
	"listKnowledgeActivity":            {Pattern: "GET /knowledge/{knowledge_id}/activity", Action: ActionKnowledgeRead, Resource: ResHandler},
	"listKnowledgeComments":            {Pattern: "GET /knowledge/{knowledge_id}/comments", Action: ActionKnowledgeRead, Resource: ResHandler},
	"listRecentKnowledge":              {Pattern: "GET /me/recent-knowledge", Action: ActionKnowledgeList},
	"recordKnowledgeOpen":              {Pattern: "PUT /me/recent-knowledge/{knowledge_id}", Action: ActionKnowledgeRead, Resource: ResHandler},
	"addObjectiveKnowledgeLink":        {Pattern: "POST /objectives/{objective_id}/knowledge-links", Action: ActionObjectiveWrite, Resource: ResHandler},
	"removeObjectiveKnowledgeLink":     {Pattern: "DELETE /objectives/{objective_id}/knowledge-links/{knowledge_id}", Action: ActionObjectiveWrite, Resource: ResHandler},
	"addKpiKnowledgeLink":              {Pattern: "POST /kpis/{kpi_id}/knowledge-links", Action: ActionKpiLinkKnowledge, Resource: ResHandler},
	"removeKpiKnowledgeLink":           {Pattern: "DELETE /kpis/{kpi_id}/knowledge-links/{knowledge_id}", Action: ActionKpiLinkKnowledge, Resource: ResHandler},
	"addProjectKnowledgeLink":          {Pattern: "POST /projects/{project_id}/knowledge-links", Action: ActionProjectWrite, Resource: ResHandler},
	"removeProjectKnowledgeLink":       {Pattern: "DELETE /projects/{project_id}/knowledge-links/{knowledge_id}", Action: ActionProjectWrite, Resource: ResHandler},
	"addTaskKnowledgeLink":             {Pattern: "POST /tasks/{task_id}/knowledge-links", Action: ActionTaskLinkKnowledge, Resource: ResHandler},
	"removeTaskKnowledgeLink":          {Pattern: "DELETE /tasks/{task_id}/knowledge-links/{knowledge_id}", Action: ActionTaskLinkKnowledge, Resource: ResHandler},
	"listShareTargets":                 {Pattern: "GET /share-targets", Action: ActionShareTargetList},

	"listAuditEvents": {Pattern: "GET /audit", Action: ActionAuditList},
	"getAuditEvent":   {Pattern: "GET /audit/{event_id}", Action: ActionAuditList},

	"listRecurringSeries":   {Pattern: "GET /recurring-series", Action: ActionTaskList},
	"createRecurringSeries": {Pattern: "POST /recurring-series", Action: ActionTaskCreate, Resource: ResHandler},
	"getRecurringSeries":    {Pattern: "GET /recurring-series/{series_id}", Action: ActionTaskRead, Resource: ResHandler},
	"updateRecurringSeries": {Pattern: "PATCH /recurring-series/{series_id}", Action: ActionTaskManage, Resource: ResHandler},
	"endRecurringSeries":    {Pattern: "POST /recurring-series/{series_id}/end", Action: ActionTaskManage, Resource: ResHandler},

	"listTaskActivity":         {Pattern: "GET /tasks/{task_id}/activity", Action: ActionTaskRead, Resource: ResHandler},
	"listTaskComments":         {Pattern: "GET /tasks/{task_id}/comments", Action: ActionTaskRead, Resource: ResHandler},
	"listTaskAttachments":      {Pattern: "GET /tasks/{task_id}/attachments", Action: ActionTaskRead, Resource: ResHandler},
	"createTaskAttachment":     {Pattern: "POST /tasks/{task_id}/attachments", Action: ActionTaskAttach, Resource: ResHandler},
	"deleteTaskAttachment":     {Pattern: "DELETE /tasks/{task_id}/attachments/{attachment_id}", Action: ActionTaskRead, Resource: ResHandler},
	"getTaskAttachmentFile":    {Pattern: "GET /tasks/{task_id}/attachments/{attachment_id}/file", Action: ActionTaskRead, Resource: ResHandler},
	"createTaskComment":        {Pattern: "POST /tasks/{task_id}/comments", Action: ActionTaskComment, Resource: ResHandler},
	"updateTaskComment":        {Pattern: "PATCH /tasks/{task_id}/comments/{comment_id}", Action: ActionTaskComment, Resource: ResHandler},
	"deleteTaskComment":        {Pattern: "DELETE /tasks/{task_id}/comments/{comment_id}", Action: ActionTaskRead, Resource: ResHandler},
	"listTaskCommentRevisions": {Pattern: "GET /tasks/{task_id}/comments/{comment_id}/revisions", Action: ActionTaskRead, Resource: ResHandler},
	"getTaskFollow":            {Pattern: "GET /tasks/{task_id}/follow", Action: ActionTaskRead, Resource: ResHandler},
	"followTask":               {Pattern: "PUT /tasks/{task_id}/follow", Action: ActionTaskRead, Resource: ResHandler},
	"unfollowTask":             {Pattern: "DELETE /tasks/{task_id}/follow", Action: ActionTaskRead, Resource: ResHandler},
	"listTaskFollowers":        {Pattern: "GET /tasks/{task_id}/followers", Action: ActionTaskRead, Resource: ResHandler},
	"addTaskFollower":          {Pattern: "PUT /tasks/{task_id}/followers/{user_id}", Action: ActionTaskFollowers, Resource: ResHandler},
	"removeTaskFollower":       {Pattern: "DELETE /tasks/{task_id}/followers/{user_id}", Action: ActionTaskFollowers, Resource: ResHandler},
	"listMentionCandidates":    {Pattern: "GET /tasks/{task_id}/mention-candidates", Action: ActionTaskRead, Resource: ResHandler},

	"listMyNotifications":          {Pattern: "GET /me/notifications", Action: ActionMeRead},
	"getMyUnreadNotificationCount": {Pattern: "GET /me/notifications/unread-count", Action: ActionMeRead},
	"markMyNotificationsRead":      {Pattern: "POST /me/notifications/read", Action: ActionMeUpdate},
	"markAllMyNotificationsRead":   {Pattern: "POST /me/notifications/read-all", Action: ActionMeUpdate},
	"openEventStream":              {Pattern: "GET /stream", Action: ActionMeRead},
	"listProjectActivity":          {Pattern: "GET /projects/{project_id}/activity", Action: ActionProjectRead, Resource: ResHandler},
	"listObjectiveActivity":        {Pattern: "GET /objectives/{objective_id}/activity", Action: ActionObjectiveRead, Resource: ResHandler},
	"listDivisionActivity":         {Pattern: "GET /divisions/{division_id}/activity", Action: ActionDivisionRead, Resource: ResDivisionPath},
	"listDivisionLabels":           {Pattern: "GET /divisions/{division_id}/labels", Action: ActionDivisionRead, Resource: ResDivisionPath},
	"createLabel":                  {Pattern: "POST /divisions/{division_id}/labels", Action: ActionLabelWrite, Resource: ResDivisionPath},
	"updateLabel":                  {Pattern: "PATCH /labels/{label_id}", Action: ActionLabelWrite, Resource: ResHandler},
	"deleteLabel":                  {Pattern: "DELETE /labels/{label_id}", Action: ActionLabelWrite, Resource: ResHandler},

	"getTenant":    {Pattern: "GET /tenant", Action: ActionTenantRead},
	"updateTenant": {Pattern: "PATCH /tenant", Action: ActionTenantUpdate},

	"listDivisions":             {Pattern: "GET /divisions", Action: ActionDivisionList},
	"createDivision":            {Pattern: "POST /divisions", Action: ActionDivisionCreate},
	"getDivision":               {Pattern: "GET /divisions/{division_id}", Action: ActionDivisionRead, Resource: ResDivisionPath},
	"updateDivision":            {Pattern: "PATCH /divisions/{division_id}", Action: ActionDivisionUpdateProfile, Resource: ResHandler},
	"setDivisionSupervisors":    {Pattern: "PUT /divisions/{division_id}/supervisors", Action: ActionDivisionSetSupervisors, Resource: ResDivisionPath},
	"archiveDivision":           {Pattern: "POST /divisions/{division_id}/archive", Action: ActionDivisionArchive, Resource: ResDivisionPath},
	"unarchiveDivision":         {Pattern: "POST /divisions/{division_id}/unarchive", Action: ActionDivisionArchive, Resource: ResDivisionPath},
	"getDivisionMissionSummary": {Pattern: "GET /divisions/{division_id}/mission-summary", Action: ActionDivisionRead, Resource: ResDivisionPath},
	"listTeams":                 {Pattern: "GET /teams", Action: ActionTeamList},
	"createTeam":                {Pattern: "POST /teams", Action: ActionTeamCreate, Resource: ResHandler},
	"getTeam":                   {Pattern: "GET /teams/{team_id}", Action: ActionTeamRead, Resource: ResHandler},
	"updateTeam":                {Pattern: "PATCH /teams/{team_id}", Action: ActionTeamUpdate, Resource: ResHandler},
	"setTeamMembers":            {Pattern: "PUT /teams/{team_id}/members", Action: ActionTeamSetMembers, Resource: ResHandler},

	"listUsers":          {Pattern: "GET /users", Action: ActionUserList},
	"createUser":         {Pattern: "POST /users", Action: ActionUserCreate},
	"listPeople":         {Pattern: "GET /people", Action: ActionPeopleList},
	"getUser":            {Pattern: "GET /users/{user_id}", Action: ActionUserRead, Resource: ResUserPath},
	"updateUser":         {Pattern: "PATCH /users/{user_id}", Action: ActionUserUpdate, Resource: ResUserPath},
	"revokeUserSessions": {Pattern: "DELETE /users/{user_id}/sessions", Action: ActionUserRevokeSessions, Resource: ResUserPath},

	"listObjectives":               {Pattern: "GET /objectives", Action: ActionObjectiveList},
	"createObjective":              {Pattern: "POST /objectives", Action: ActionObjectiveWrite, Resource: ResHandler},
	"getObjective":                 {Pattern: "GET /objectives/{objective_id}", Action: ActionObjectiveRead, Resource: ResHandler},
	"updateObjective":              {Pattern: "PATCH /objectives/{objective_id}", Action: ActionObjectiveWrite, Resource: ResHandler},
	"deleteObjective":              {Pattern: "DELETE /objectives/{objective_id}", Action: ActionObjectiveWrite, Resource: ResHandler},
	"setObjectivePeople":           {Pattern: "PUT /objectives/{objective_id}/people", Action: ActionObjectiveWrite, Resource: ResHandler},
	"setObjectiveKpiWeights":       {Pattern: "PUT /objectives/{objective_id}/kpi-weights", Action: ActionKpiWrite, Resource: ResHandler},
	"listObjectiveKpis":            {Pattern: "GET /objectives/{objective_id}/kpis", Action: ActionKpiRead, Resource: ResHandler},
	"createKpi":                    {Pattern: "POST /objectives/{objective_id}/kpis", Action: ActionKpiWrite, Resource: ResHandler},
	"getKpi":                       {Pattern: "GET /kpis/{kpi_id}", Action: ActionKpiRead, Resource: ResHandler},
	"listKpis":                     {Pattern: "GET /kpis", Action: ActionObjectiveList},
	"updateKpi":                    {Pattern: "PATCH /kpis/{kpi_id}", Action: ActionKpiWrite, Resource: ResHandler},
	"deleteKpi":                    {Pattern: "DELETE /kpis/{kpi_id}", Action: ActionKpiWrite, Resource: ResHandler},
	"listKpiActivity":              {Pattern: "GET /kpis/{kpi_id}/activity", Action: ActionKpiRead, Resource: ResHandler},
	"listKpiCheckins":              {Pattern: "GET /kpis/{kpi_id}/checkins", Action: ActionKpiRead, Resource: ResHandler},
	"listKpiCheckinEvidence":       {Pattern: "GET /kpis/{kpi_id}/checkins/{checkin_id}/evidence", Action: ActionKpiRead, Resource: ResHandler},
	"createKpiCheckinEvidenceLink": {Pattern: "POST /kpis/{kpi_id}/checkins/{checkin_id}/evidence", Action: ActionKpiUpdateActual, Resource: ResHandler},
	"createKpiCheckinEvidenceFile": {Pattern: "POST /kpis/{kpi_id}/checkins/{checkin_id}/evidence/files", Action: ActionKpiUpdateActual, Resource: ResHandler},
	"deleteKpiCheckinEvidence":     {Pattern: "DELETE /kpis/{kpi_id}/checkins/{checkin_id}/evidence/{evidence_id}", Action: ActionKpiUpdateActual, Resource: ResHandler},
	"getKpiCheckinEvidenceFile":    {Pattern: "GET /kpis/{kpi_id}/checkins/{checkin_id}/evidence/{evidence_id}/file", Action: ActionKpiRead, Resource: ResHandler},
	"createKpiEvidenceUpload":      {Pattern: "POST /kpis/{kpi_id}/evidence-uploads", Action: ActionKpiUpdateActual, Resource: ResHandler},
	"listKpiCheckinFeedback":       {Pattern: "GET /kpis/{kpi_id}/checkins/{checkin_id}/feedback", Action: ActionKpiRead, Resource: ResHandler},
	"createKpiCheckinFeedback":     {Pattern: "POST /kpis/{kpi_id}/checkins/{checkin_id}/feedback", Action: ActionKpiFeedback, Resource: ResHandler},
	"upsertKpiCheckin":             {Pattern: "POST /kpis/{kpi_id}/checkins", Action: ActionKpiUpdateActual, Resource: ResHandler},
	"updateKpiCheckin":             {Pattern: "PATCH /kpis/{kpi_id}/checkins/{checkin_id}", Action: ActionKpiUpdateActual, Resource: ResHandler},
	"deleteKpiCheckin":             {Pattern: "DELETE /kpis/{kpi_id}/checkins/{checkin_id}", Action: ActionKpiUpdateActual, Resource: ResHandler},
	"getObjectiveImportTemplate":   {Pattern: "GET /divisions/{division_id}/imports/objectives/template", Action: ActionDivisionRead, Resource: ResDivisionPath},
	"previewObjectiveImport":       {Pattern: "POST /divisions/{division_id}/imports/objectives/preview", Action: ActionObjectiveWrite, Resource: ResHandler},
	"commitObjectiveImport":        {Pattern: "POST /divisions/{division_id}/imports/objectives", Action: ActionObjectiveWrite, Resource: ResHandler},
	"exportObjectives":             {Pattern: "GET /divisions/{division_id}/exports/objectives", Action: ActionObjectiveRead, Resource: ResDivisionPath},

	"listProjectTemplates":  {Pattern: "GET /project-templates", Action: ActionTemplateRead},
	"getProjectTemplate":    {Pattern: "GET /project-templates/{template_id}", Action: ActionTemplateRead},
	"createProjectTemplate": {Pattern: "POST /project-templates", Action: ActionTemplateWrite},
	"updateProjectTemplate": {Pattern: "PATCH /project-templates/{template_id}", Action: ActionTemplateWrite},
	"deleteProjectTemplate": {Pattern: "DELETE /project-templates/{template_id}", Action: ActionTemplateWrite},
	"listProjects":          {Pattern: "GET /projects", Action: ActionProjectList},
	"createProject":         {Pattern: "POST /projects", Action: ActionProjectCreate, Resource: ResHandler},
	"getProject":            {Pattern: "GET /projects/{project_id}", Action: ActionProjectRead, Resource: ResHandler},
	"updateProject":         {Pattern: "PATCH /projects/{project_id}", Action: ActionProjectWrite, Resource: ResHandler},
	"listBoardColumns":      {Pattern: "GET /projects/{project_id}/board-columns", Action: ActionProjectRead, Resource: ResHandler},
	"replaceBoardColumns":   {Pattern: "POST /projects/{project_id}/board-columns", Action: ActionProjectWrite, Resource: ResHandler},
	"deleteProject":         {Pattern: "DELETE /projects/{project_id}", Action: ActionProjectWrite, Resource: ResHandler},
	"setProjectPeople":      {Pattern: "PUT /projects/{project_id}/people", Action: ActionProjectSetPeople, Resource: ResHandler},

	"listTasks":           {Pattern: "GET /tasks", Action: ActionTaskList},
	"createTask":          {Pattern: "POST /tasks", Action: ActionTaskCreate, Resource: ResHandler},
	"getTask":             {Pattern: "GET /tasks/{task_id}", Action: ActionTaskRead, Resource: ResHandler},
	"updateTask":          {Pattern: "PATCH /tasks/{task_id}", Action: ActionTaskUpdate, Resource: ResHandler},
	"deleteTask":          {Pattern: "DELETE /tasks/{task_id}", Action: ActionTaskDelete, Resource: ResHandler},
	"submitTask":          {Pattern: "POST /tasks/{task_id}/submit", Action: ActionTaskSubmit, Resource: ResHandler},
	"moveTask":            {Pattern: "POST /tasks/{task_id}/move", Action: ActionTaskMove, Resource: ResHandler},
	"setTaskLabels":       {Pattern: "POST /tasks/{task_id}/labels", Action: ActionTaskMove, Resource: ResHandler},
	"archiveTask":         {Pattern: "POST /tasks/{task_id}/archive", Action: ActionTaskMove, Resource: ResHandler},
	"unarchiveTask":       {Pattern: "POST /tasks/{task_id}/unarchive", Action: ActionTaskMove, Resource: ResHandler},
	"createChecklistItem": {Pattern: "POST /tasks/{task_id}/checklist", Action: ActionTaskUpdate, Resource: ResHandler},
	"updateChecklistItem": {Pattern: "PATCH /tasks/{task_id}/checklist/{item_id}", Action: ActionTaskUpdate, Resource: ResHandler},
	"deleteChecklistItem": {Pattern: "DELETE /tasks/{task_id}/checklist/{item_id}", Action: ActionTaskUpdate, Resource: ResHandler},

	"getReview":         {Pattern: "GET /reviews/{review_id}", Action: ActionReviewRead, Resource: ResHandler},
	"decideReview":      {Pattern: "POST /reviews/{review_id}/decision", Action: ActionReviewDecide, Resource: ResHandler},
	"updateReviewNotes": {Pattern: "POST /reviews/{review_id}/notes", Action: ActionReviewRead, Resource: ResHandler},

	"getAuthConfig":        {Pattern: "GET /auth/config", Auth: AuthNone, Action: ActionPublic},
	"getEcopaOnboarding":   {Pattern: "GET /auth/ecopa/onboarding", Auth: AuthNone, Action: ActionPublic},
	"createEcopaWorkspace": {Pattern: "POST /auth/ecopa/onboarding/workspace", Auth: AuthNone, Action: ActionPublic},

	"getEcopaIntegration":    {Pattern: "GET /platform/ecopa", Action: ActionPlatformRead},
	"putEcopaApiToken":       {Pattern: "PUT /platform/ecopa/api-token", Action: ActionPlatformWrite},
	"deleteEcopaApiToken":    {Pattern: "DELETE /platform/ecopa/api-token", Action: ActionPlatformWrite},
	"runEcopaReconcile":      {Pattern: "POST /platform/ecopa/reconcile", Action: ActionPlatformWrite},
	"listEcopaReconcileRuns": {Pattern: "GET /platform/ecopa/reconcile/runs", Action: ActionPlatformRead},

	"getDashboardOverview":  {Pattern: "GET /dashboard/overview", Action: ActionDashboardView},
	"getDashboardDurations": {Pattern: "GET /dashboard/durations", Action: ActionDashboardView},
	"getDashboardDivision":  {Pattern: "GET /dashboard/divisions/{division_id}", Action: ActionDashboardDivision, Resource: ResDivisionPath},
	"getDashboardWorkload":  {Pattern: "GET /dashboard/workload", Action: ActionDashboardDivision, Resource: ResHandler},
	"listProjectTypes":      {Pattern: "GET /project-types", Action: ActionProjectTypeList},

	"reportClientError": {Pattern: "POST /client-errors", Auth: AuthOptional, Action: ActionTelemetry},
	"recordEvent":       {Pattern: "POST /events", Action: ActionTelemetry},
}

type PolicyIndex struct {
	byPattern map[string]PolicyEntry
}

type PolicyEntry struct {
	OperationID string
	Policy
}

func NewPolicyIndex(basePath string) *PolicyIndex {
	ix := &PolicyIndex{byPattern: make(map[string]PolicyEntry, len(Policies))}
	for id, p := range Policies {
		method, path, _ := strings.Cut(p.Pattern, " ")
		ix.byPattern[method+" "+basePath+path] = PolicyEntry{OperationID: id, Policy: p}
	}
	return ix
}

func (ix *PolicyIndex) Lookup(pattern string) (PolicyEntry, bool) {
	e, ok := ix.byPattern[pattern]
	return e, ok
}

func ByStrictName(name string) (string, Policy, bool) {
	id := LowerFirst(name)
	p, ok := Policies[id]
	return id, p, ok
}

func LowerFirst(s string) string {
	r, n := utf8.DecodeRuneInString(s)
	if n == 0 {
		return s
	}
	return string(unicode.ToLower(r)) + s[n:]
}
