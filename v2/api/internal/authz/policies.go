package authz

import (
	"strings"
	"unicode"
	"unicode/utf8"
)

// Auth says whether an operation needs a session.
type Auth uint8

const (
	// AuthRequired: no valid session → 401 unauthenticated (default).
	AuthRequired Auth = iota
	// AuthOptional: a valid session is used when present (contract
	// `security: [sessionCookie, {}]`), otherwise the request is anonymous.
	AuthOptional
	// AuthNone: the session is not resolved (contract `security: []`).
	AuthNone
)

// ResourceFrom says where the Resource for Decide comes from.
type ResourceFrom uint8

const (
	// ResNone: the action has no resource; decided by the server before the
	// handler runs (role-only rules, e.g. admin-only operations).
	ResNone ResourceFrom = iota
	// ResDivisionPath: Resource{DivisionID: path {division_id}}; decided by
	// the server before the handler runs.
	ResDivisionPath
	// ResUserPath: Resource{UserID: path {user_id}}; decided before the handler.
	ResUserPath
	// ResHandler: the handler loads the resource (e.g. a task's division,
	// assignee) and MUST call authz.Require before mutating or returning
	// data. The server fails the request with 500 if a successful handler
	// never called Require (fail closed).
	ResHandler
)

// Policy is the authorization declaration of one operation.
type Policy struct {
	// Pattern is "METHOD /path" relative to the API base path, exactly as in
	// openapi.yaml (checked by internal/server tests).
	Pattern  string
	Auth     Auth
	Action   Action
	Resource ResourceFrom
}

// Policies maps every operationId in openapi.yaml (except the root probes)
// to its policy. The server refuses to start if a registered route has no
// policy, and a test fails if any spec operation is missing here.
var Policies = map[string]Policy{
	// Session
	"devLogin":  {Pattern: "POST /auth/dev-login", Auth: AuthNone, Action: ActionSessionSelf},
	"logout":    {Pattern: "POST /auth/logout", Action: ActionSessionSelf},
	"logoutAll": {Pattern: "POST /auth/logout-all", Action: ActionSessionSelf},

	// Me
	"getMe":         {Pattern: "GET /me", Action: ActionMeRead},
	"updateMe":      {Pattern: "PATCH /me", Action: ActionMeUpdate},
	"listMyTasks":   {Pattern: "GET /me/tasks", Action: ActionMyTasks},
	"listMyReviews": {Pattern: "GET /me/reviews", Action: ActionMyReviews},

	// Workspace tabs (WT-6): the subject is always the session's user; no resource.
	"getWorkspaceTabs":     {Pattern: "GET /me/workspace-tabs", Action: ActionMeRead},
	"replaceWorkspaceTabs": {Pattern: "PUT /me/workspace-tabs", Action: ActionMeUpdate},

	// Time tracking (phase 4). startTimer: handler loads the task and calls
	// Require(ActionTimeStart, Resource{DivisionID, IsAssignee}).
	"listMyTimeEntries":    {Pattern: "GET /me/time-entries", Action: ActionTimeSelf},
	"getMyActiveTimeEntry": {Pattern: "GET /me/time-entries/active", Action: ActionTimeSelf},
	"startTimer":           {Pattern: "POST /time-entries/start", Action: ActionTimeStart, Resource: ResHandler},
	"stopTimer":            {Pattern: "POST /time-entries/stop", Action: ActionTimeSelf},

	// Knowledge (phase 6): handlers load the item (division, author, shared
	// with the caller) and call Require with Resource{DivisionID, IsCreator, IsShared}.
	"listKnowledge":   {Pattern: "GET /knowledge", Action: ActionKnowledgeList},
	"createKnowledge": {Pattern: "POST /knowledge", Action: ActionKnowledgeCreate, Resource: ResHandler},
	"getKnowledge":    {Pattern: "GET /knowledge/{knowledge_id}", Action: ActionKnowledgeRead, Resource: ResHandler},
	"updateKnowledge": {Pattern: "PATCH /knowledge/{knowledge_id}", Action: ActionKnowledgeWrite, Resource: ResHandler},
	"deleteKnowledge": {Pattern: "DELETE /knowledge/{knowledge_id}", Action: ActionKnowledgeWrite, Resource: ResHandler},
	// Knowledge document (.docx, owner decision 2026-12-13 #3).
	"getKnowledgeDocument": {Pattern: "GET /knowledge/{knowledge_id}/document", Action: ActionKnowledgeRead, Resource: ResHandler},
	"putKnowledgeDocument": {Pattern: "PUT /knowledge/{knowledge_id}/document", Action: ActionKnowledgeWrite, Resource: ResHandler},
	// Pictures of the document's reading view (api-gaps-3 item 8): read rule.
	"getKnowledgeDocumentMedia": {Pattern: "GET /knowledge/{knowledge_id}/document/media/{name}", Action: ActionKnowledgeRead, Resource: ResHandler},
	// Knowledge links (owner decision 2026-12-13 #4): the target's edit right;
	// tasks also allow the assignee. The handler also checks the knowledge item
	// is readable (422 knowledge_id not_found otherwise).
	"addObjectiveKnowledgeLink":    {Pattern: "POST /objectives/{objective_id}/knowledge-links", Action: ActionObjectiveWrite, Resource: ResHandler},
	"removeObjectiveKnowledgeLink": {Pattern: "DELETE /objectives/{objective_id}/knowledge-links/{knowledge_id}", Action: ActionObjectiveWrite, Resource: ResHandler},
	"addKpiKnowledgeLink":          {Pattern: "POST /kpis/{kpi_id}/knowledge-links", Action: ActionKpiLinkKnowledge, Resource: ResHandler},
	"removeKpiKnowledgeLink":       {Pattern: "DELETE /kpis/{kpi_id}/knowledge-links/{knowledge_id}", Action: ActionKpiLinkKnowledge, Resource: ResHandler},
	"addProjectKnowledgeLink":      {Pattern: "POST /projects/{project_id}/knowledge-links", Action: ActionProjectWrite, Resource: ResHandler},
	"removeProjectKnowledgeLink":   {Pattern: "DELETE /projects/{project_id}/knowledge-links/{knowledge_id}", Action: ActionProjectWrite, Resource: ResHandler},
	"addTaskKnowledgeLink":         {Pattern: "POST /tasks/{task_id}/knowledge-links", Action: ActionTaskLinkKnowledge, Resource: ResHandler},
	"removeTaskKnowledgeLink":      {Pattern: "DELETE /tasks/{task_id}/knowledge-links/{knowledge_id}", Action: ActionTaskLinkKnowledge, Resource: ResHandler},
	// Share-target picker: any authenticated member, tenant-wide names only.
	"listShareTargets": {Pattern: "GET /share-targets", Action: ActionShareTargetList},

	// Audit view (phase 7): admin only, decided before the handler.
	"listAuditEvents": {Pattern: "GET /audit", Action: ActionAuditList},
	"getAuditEvent":   {Pattern: "GET /audit/{event_id}", Action: ActionAuditList},

	// Record activity (F-before-032): the record's read rule; the service
	// loads the record (division, assignee) and calls Require (404 when not
	// readable). Division: path division decided before the handler too.
	"listTaskActivity":      {Pattern: "GET /tasks/{task_id}/activity", Action: ActionTaskRead, Resource: ResHandler},
	"listProjectActivity":   {Pattern: "GET /projects/{project_id}/activity", Action: ActionProjectRead, Resource: ResHandler},
	"listObjectiveActivity": {Pattern: "GET /objectives/{objective_id}/activity", Action: ActionObjectiveRead, Resource: ResHandler},
	"listDivisionActivity":  {Pattern: "GET /divisions/{division_id}/activity", Action: ActionDivisionRead, Resource: ResDivisionPath},

	// Tenant
	"getTenant":    {Pattern: "GET /tenant", Action: ActionTenantRead},
	"updateTenant": {Pattern: "PATCH /tenant", Action: ActionTenantUpdate},

	// Organization
	"listDivisions":  {Pattern: "GET /divisions", Action: ActionDivisionList},
	"createDivision": {Pattern: "POST /divisions", Action: ActionDivisionCreate},
	"getDivision":    {Pattern: "GET /divisions/{division_id}", Action: ActionDivisionRead, Resource: ResDivisionPath},
	// Handler: Require(ActionDivisionUpdateProfile) for vision/mission and
	// Require(ActionDivisionRename) when name is present.
	"updateDivision":         {Pattern: "PATCH /divisions/{division_id}", Action: ActionDivisionUpdateProfile, Resource: ResHandler},
	"setDivisionSupervisors": {Pattern: "PUT /divisions/{division_id}/supervisors", Action: ActionDivisionSetSupervisors, Resource: ResDivisionPath},
	// Archive state (admin; migration 000034). The service re-checks under the row lock.
	"archiveDivision":   {Pattern: "POST /divisions/{division_id}/archive", Action: ActionDivisionArchive, Resource: ResDivisionPath},
	"unarchiveDivision": {Pattern: "POST /divisions/{division_id}/unarchive", Action: ActionDivisionArchive, Resource: ResDivisionPath},
	// Mission list summary (PLAN §2b): same visibility as getDivision; the service re-checks.
	"getDivisionMissionSummary": {Pattern: "GET /divisions/{division_id}/mission-summary", Action: ActionDivisionRead, Resource: ResDivisionPath},
	"listTeams":                 {Pattern: "GET /teams", Action: ActionTeamList},
	"createTeam":                {Pattern: "POST /teams", Action: ActionTeamCreate, Resource: ResHandler},
	"getTeam":                   {Pattern: "GET /teams/{team_id}", Action: ActionTeamRead, Resource: ResHandler},
	"updateTeam":                {Pattern: "PATCH /teams/{team_id}", Action: ActionTeamUpdate, Resource: ResHandler},
	"setTeamMembers":            {Pattern: "PUT /teams/{team_id}/members", Action: ActionTeamSetMembers, Resource: ResHandler},

	// Users
	"listUsers":          {Pattern: "GET /users", Action: ActionUserList},
	"createUser":         {Pattern: "POST /users", Action: ActionUserCreate},
	"listPeople":         {Pattern: "GET /people", Action: ActionPeopleList},
	"getUser":            {Pattern: "GET /users/{user_id}", Action: ActionUserRead, Resource: ResUserPath},
	"updateUser":         {Pattern: "PATCH /users/{user_id}", Action: ActionUserUpdate, Resource: ResUserPath},
	"revokeUserSessions": {Pattern: "DELETE /users/{user_id}/sessions", Action: ActionUserRevokeSessions, Resource: ResUserPath},

	// Objectives and KPIs
	"listObjectives": {Pattern: "GET /objectives", Action: ActionObjectiveList},
	// Objectives/KPIs (Q5, G3): handlers load the objective (division, year)
	// and call Require with Resource{DivisionID, PastYear, IsPIC}.
	"createObjective":        {Pattern: "POST /objectives", Action: ActionObjectiveWrite, Resource: ResHandler},
	"getObjective":           {Pattern: "GET /objectives/{objective_id}", Action: ActionObjectiveRead, Resource: ResHandler},
	"updateObjective":        {Pattern: "PATCH /objectives/{objective_id}", Action: ActionObjectiveWrite, Resource: ResHandler},
	"deleteObjective":        {Pattern: "DELETE /objectives/{objective_id}", Action: ActionObjectiveWrite, Resource: ResHandler},
	"setObjectivePeople":     {Pattern: "PUT /objectives/{objective_id}/people", Action: ActionObjectiveWrite, Resource: ResHandler},
	"setObjectiveKpiWeights": {Pattern: "PUT /objectives/{objective_id}/kpi-weights", Action: ActionKpiWrite, Resource: ResHandler},
	"listObjectiveKpis":      {Pattern: "GET /objectives/{objective_id}/kpis", Action: ActionKpiRead, Resource: ResHandler},
	"createKpi":              {Pattern: "POST /objectives/{objective_id}/kpis", Action: ActionKpiWrite, Resource: ResHandler},
	"getKpi":                 {Pattern: "GET /kpis/{kpi_id}", Action: ActionKpiRead, Resource: ResHandler},
	// Same visibility as listObjectives (ReadableDivisions, filtered in SQL).
	"listKpis": {Pattern: "GET /kpis", Action: ActionObjectiveList},
	// Handler: Require(ActionKpiWrite) for any field but actual,
	// Require(ActionKpiUpdateActual) for actual only (PIC, Q10).
	"updateKpi": {Pattern: "PATCH /kpis/{kpi_id}", Action: ActionKpiWrite, Resource: ResHandler},
	"deleteKpi": {Pattern: "DELETE /kpis/{kpi_id}", Action: ActionKpiWrite, Resource: ResHandler},
	// KPI check-ins (owner decision 2026-12-13, package 5 R4): read = the
	// KPI's read rule; write = the actual-update rule (PIC, division
	// supervisor, manager, admin; past year admin only). Handlers load the
	// KPI (division, PIC, year) and call Require.
	// KPI activity (api-gaps-3 item 4): the KPI's read rule (getKpi).
	"listKpiActivity":  {Pattern: "GET /kpis/{kpi_id}/activity", Action: ActionKpiRead, Resource: ResHandler},
	"listKpiCheckins":  {Pattern: "GET /kpis/{kpi_id}/checkins", Action: ActionKpiRead, Resource: ResHandler},
	"upsertKpiCheckin": {Pattern: "POST /kpis/{kpi_id}/checkins", Action: ActionKpiUpdateActual, Resource: ResHandler},
	"updateKpiCheckin": {Pattern: "PATCH /kpis/{kpi_id}/checkins/{checkin_id}", Action: ActionKpiUpdateActual, Resource: ResHandler},
	"deleteKpiCheckin": {Pattern: "DELETE /kpis/{kpi_id}/checkins/{checkin_id}", Action: ActionKpiUpdateActual, Resource: ResHandler},
	// Excel import/export (package 5 R8/R9). Template: division read rule.
	// Preview/commit: the objective-create rule for the import year (handler
	// calls Require(ActionObjectiveWrite, Resource{DivisionID, PastYear})).
	// Export: the objective read rule of the path division.
	"getObjectiveImportTemplate": {Pattern: "GET /divisions/{division_id}/imports/objectives/template", Action: ActionDivisionRead, Resource: ResDivisionPath},
	"previewObjectiveImport":     {Pattern: "POST /divisions/{division_id}/imports/objectives/preview", Action: ActionObjectiveWrite, Resource: ResHandler},
	"commitObjectiveImport":      {Pattern: "POST /divisions/{division_id}/imports/objectives", Action: ActionObjectiveWrite, Resource: ResHandler},
	"exportObjectives":           {Pattern: "GET /divisions/{division_id}/exports/objectives", Action: ActionObjectiveRead, Resource: ResDivisionPath},

	// Projects
	"listProjectTemplates": {Pattern: "GET /project-templates", Action: ActionTemplateRead},
	"getProjectTemplate":   {Pattern: "GET /project-templates/{template_id}", Action: ActionTemplateRead},
	// Templates are tenant-wide: role-only rule, decided before the handler.
	"createProjectTemplate": {Pattern: "POST /project-templates", Action: ActionTemplateWrite},
	"updateProjectTemplate": {Pattern: "PATCH /project-templates/{template_id}", Action: ActionTemplateWrite},
	"deleteProjectTemplate": {Pattern: "DELETE /project-templates/{template_id}", Action: ActionTemplateWrite},
	"listProjects":          {Pattern: "GET /projects", Action: ActionProjectList},
	"createProject":         {Pattern: "POST /projects", Action: ActionProjectCreate, Resource: ResHandler},
	"getProject":            {Pattern: "GET /projects/{project_id}", Action: ActionProjectRead, Resource: ResHandler},
	"updateProject":         {Pattern: "PATCH /projects/{project_id}", Action: ActionProjectWrite, Resource: ResHandler},
	"deleteProject":         {Pattern: "DELETE /projects/{project_id}", Action: ActionProjectWrite, Resource: ResHandler},
	"setProjectPeople":      {Pattern: "PUT /projects/{project_id}/people", Action: ActionProjectSetPeople, Resource: ResHandler},

	// Tasks
	"listTasks":           {Pattern: "GET /tasks", Action: ActionTaskList},
	"createTask":          {Pattern: "POST /tasks", Action: ActionTaskCreate, Resource: ResHandler},
	"getTask":             {Pattern: "GET /tasks/{task_id}", Action: ActionTaskRead, Resource: ResHandler},
	"updateTask":          {Pattern: "PATCH /tasks/{task_id}", Action: ActionTaskUpdate, Resource: ResHandler},
	"deleteTask":          {Pattern: "DELETE /tasks/{task_id}", Action: ActionTaskDelete, Resource: ResHandler},
	"submitTask":          {Pattern: "POST /tasks/{task_id}/submit", Action: ActionTaskSubmit, Resource: ResHandler},
	"createChecklistItem": {Pattern: "POST /tasks/{task_id}/checklist", Action: ActionTaskUpdate, Resource: ResHandler},
	"updateChecklistItem": {Pattern: "PATCH /tasks/{task_id}/checklist/{item_id}", Action: ActionTaskUpdate, Resource: ResHandler},
	"deleteChecklistItem": {Pattern: "DELETE /tasks/{task_id}/checklist/{item_id}", Action: ActionTaskUpdate, Resource: ResHandler},

	// Reviews: handlers load the review + task and call Require with
	// Resource{DivisionID: task division, IsAssignee, IsSubmitter, IsDecider,
	// IsReviewer: currently eligible (re-checked at decision time, G4)}.
	"getReview":    {Pattern: "GET /reviews/{review_id}", Action: ActionReviewRead, Resource: ResHandler},
	"decideReview": {Pattern: "POST /reviews/{review_id}/decision", Action: ActionReviewDecide, Resource: ResHandler},

	// Ecopa SSO (phase 8). Root routes (/auth/ecopa/redirect, /auth/ecopa/callback,
	// /webhooks/ecopa, /oidc/backchannel-logout) are outside /api/v1 and have no
	// policy here (server.go registers them; HMAC/JWT/state checks in the handlers).
	// getAuthConfig is public; the onboarding operations are authenticated by the
	// single-use onboarding cookie in the handler (no session; the idempotency
	// middleware passes AuthNone operations without a principal through).
	"getAuthConfig":        {Pattern: "GET /auth/config", Auth: AuthNone, Action: ActionPublic},
	"getEcopaOnboarding":   {Pattern: "GET /auth/ecopa/onboarding", Auth: AuthNone, Action: ActionPublic},
	"createEcopaWorkspace": {Pattern: "POST /auth/ecopa/onboarding/workspace", Auth: AuthNone, Action: ActionPublic},

	// Platform (instance) administration: RequirePlatformAdmin = ActionPlatform*
	// decided before the handler from users.platform_admin (loaded per request).
	"getEcopaIntegration":    {Pattern: "GET /platform/ecopa", Action: ActionPlatformRead},
	"putEcopaApiToken":       {Pattern: "PUT /platform/ecopa/api-token", Action: ActionPlatformWrite},
	"deleteEcopaApiToken":    {Pattern: "DELETE /platform/ecopa/api-token", Action: ActionPlatformWrite},
	"runEcopaReconcile":      {Pattern: "POST /platform/ecopa/reconcile", Action: ActionPlatformWrite},
	"listEcopaReconcileRuns": {Pattern: "GET /platform/ecopa/reconcile/runs", Action: ActionPlatformRead},

	// Dashboard (phase 5, expensive rate-limit class). Overview/durations:
	// role rule before the handler (staff 403), divisions narrowed in SQL by
	// authz.DashboardDivisions. Division: path division decided before the
	// handler. Workload: division_id is a query parameter, so the handler
	// calls Require(ActionDashboardDivision, Resource{DivisionID}).
	"getDashboardOverview":  {Pattern: "GET /dashboard/overview", Action: ActionDashboardView},
	"getDashboardDurations": {Pattern: "GET /dashboard/durations", Action: ActionDashboardView},
	"getDashboardDivision":  {Pattern: "GET /dashboard/divisions/{division_id}", Action: ActionDashboardDivision, Resource: ResDivisionPath},
	"getDashboardWorkload":  {Pattern: "GET /dashboard/workload", Action: ActionDashboardDivision, Resource: ResHandler},
	// listProjectTypes: durations filter values and project type
	// suggestions: dashboard roles or anyone who may create a project
	// (F-r4-057); projects narrowed in SQL to the readable divisions.
	"listProjectTypes": {Pattern: "GET /project-types", Action: ActionProjectTypeList},

	// Telemetry
	"reportClientError": {Pattern: "POST /client-errors", Auth: AuthOptional, Action: ActionTelemetry},
	"recordEvent":       {Pattern: "POST /events", Action: ActionTelemetry},
}

// PolicyIndex resolves policies by mux pattern (with the base path), for
// middleware that runs before the generated handler knows its operationId.
type PolicyIndex struct {
	byPattern map[string]PolicyEntry
}

// PolicyEntry is a policy with its operationId.
type PolicyEntry struct {
	OperationID string
	Policy
}

// NewPolicyIndex indexes Policies under basePath (e.g. "/api/v1").
func NewPolicyIndex(basePath string) *PolicyIndex {
	ix := &PolicyIndex{byPattern: make(map[string]PolicyEntry, len(Policies))}
	for id, p := range Policies {
		method, path, _ := strings.Cut(p.Pattern, " ")
		ix.byPattern[method+" "+basePath+path] = PolicyEntry{OperationID: id, Policy: p}
	}
	return ix
}

// Lookup returns the policy for a full mux pattern.
func (ix *PolicyIndex) Lookup(pattern string) (PolicyEntry, bool) {
	e, ok := ix.byPattern[pattern]
	return e, ok
}

// ByStrictName returns the policy for the operation name that generated
// strict middleware receives (PascalCase, e.g. "CreateDivision").
func ByStrictName(name string) (string, Policy, bool) {
	id := LowerFirst(name)
	p, ok := Policies[id]
	return id, p, ok
}

// LowerFirst converts a generated Go operation name to its operationId.
func LowerFirst(s string) string {
	r, n := utf8.DecodeRuneInString(s)
	if n == 0 {
		return s
	}
	return string(unicode.ToLower(r)) + s[n:]
}
