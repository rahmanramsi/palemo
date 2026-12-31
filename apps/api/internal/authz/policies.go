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
	ResDivisionQuery
)

type Scope uint8

const (
	ScopeUnset Scope = iota
	ScopeDivision
	ScopeTenant
	ScopeCrossDivision
)

type Policy struct {
	Pattern  string
	Auth     Auth
	Action   Action
	Resource ResourceFrom
	Scope    Scope
}

var Policies = map[string]Policy{
	"devLogin":  {Pattern: "POST /auth/dev-login", Auth: AuthNone, Action: ActionSessionSelf, Scope: ScopeTenant},
	"logout":    {Pattern: "POST /auth/logout", Action: ActionSessionSelf, Scope: ScopeTenant},
	"logoutAll": {Pattern: "POST /auth/logout-all", Action: ActionSessionSelf, Scope: ScopeTenant},

	"getMe":         {Pattern: "GET /me", Action: ActionMeRead, Scope: ScopeCrossDivision},
	"updateMe":      {Pattern: "PATCH /me", Action: ActionMeUpdate, Scope: ScopeCrossDivision},
	"listMyReviews": {Pattern: "GET /me/reviews", Action: ActionMyReviews, Resource: ResDivisionQuery, Scope: ScopeDivision},

	"listMyTimeEntries":    {Pattern: "GET /me/time-entries", Action: ActionTimeSelf, Scope: ScopeTenant},
	"getMyActiveTimeEntry": {Pattern: "GET /me/time-entries/active", Action: ActionTimeSelf, Scope: ScopeTenant},
	"startTimer":           {Pattern: "POST /time-entries/start", Action: ActionTimeStart, Resource: ResHandler, Scope: ScopeDivision},
	"stopTimer":            {Pattern: "POST /time-entries/stop", Action: ActionTimeSelf, Scope: ScopeTenant},

	"listKnowledge":                       {Pattern: "GET /knowledge", Action: ActionKnowledgeList, Resource: ResDivisionQuery, Scope: ScopeDivision},
	"createKnowledge":                     {Pattern: "POST /knowledge", Action: ActionKnowledgeCreate, Resource: ResHandler, Scope: ScopeDivision},
	"importKnowledge":                     {Pattern: "POST /knowledge/import", Action: ActionKnowledgeCreate, Resource: ResHandler, Scope: ScopeDivision},
	"getKnowledge":                        {Pattern: "GET /knowledge/{knowledge_id}", Action: ActionKnowledgeRead, Resource: ResHandler, Scope: ScopeCrossDivision},
	"updateKnowledge":                     {Pattern: "PATCH /knowledge/{knowledge_id}", Action: ActionKnowledgeWrite, Resource: ResHandler, Scope: ScopeDivision},
	"deleteKnowledge":                     {Pattern: "DELETE /knowledge/{knowledge_id}", Action: ActionKnowledgeWrite, Resource: ResHandler, Scope: ScopeDivision},
	"getKnowledgeDocument":                {Pattern: "GET /knowledge/{knowledge_id}/document", Action: ActionKnowledgeRead, Resource: ResHandler, Scope: ScopeCrossDivision},
	"putKnowledgeDocument":                {Pattern: "PUT /knowledge/{knowledge_id}/document", Action: ActionKnowledgeWrite, Resource: ResHandler, Scope: ScopeDivision},
	"getKnowledgeDocumentMedia":           {Pattern: "GET /knowledge/{knowledge_id}/document/media/{name}", Action: ActionKnowledgeRead, Resource: ResHandler, Scope: ScopeCrossDivision},
	"listKnowledgeDocumentVersions":       {Pattern: "GET /knowledge/{knowledge_id}/document/versions", Action: ActionKnowledgeRead, Resource: ResHandler, Scope: ScopeCrossDivision},
	"getKnowledgeDocumentVersion":         {Pattern: "GET /knowledge/{knowledge_id}/document/versions/{version_id}", Action: ActionKnowledgeRead, Resource: ResHandler, Scope: ScopeCrossDivision},
	"getKnowledgeDocumentVersionFile":     {Pattern: "GET /knowledge/{knowledge_id}/document/versions/{version_id}/file", Action: ActionKnowledgeRead, Resource: ResHandler, Scope: ScopeCrossDivision},
	"getKnowledgeDocumentVersionOriginal": {Pattern: "GET /knowledge/{knowledge_id}/document/versions/{version_id}/original", Action: ActionKnowledgeRead, Resource: ResHandler, Scope: ScopeCrossDivision},
	"getKnowledgeDocumentVersionMedia":    {Pattern: "GET /knowledge/{knowledge_id}/document/versions/{version_id}/media/{name}", Action: ActionKnowledgeRead, Resource: ResHandler, Scope: ScopeCrossDivision},
	"restoreKnowledgeDocumentVersion":     {Pattern: "POST /knowledge/{knowledge_id}/document/versions/{version_id}/restore", Action: ActionKnowledgeWrite, Resource: ResHandler, Scope: ScopeDivision},
	"createKnowledgeDocumentVersion":      {Pattern: "POST /knowledge/{knowledge_id}/document/versions", Action: ActionKnowledgeWrite, Resource: ResHandler, Scope: ScopeDivision},
	"closeKnowledgeEditor":                {Pattern: "POST /knowledge/{knowledge_id}/close", Action: ActionKnowledgeWrite, Resource: ResHandler, Scope: ScopeDivision},
	"listKnowledgeActivity":               {Pattern: "GET /knowledge/{knowledge_id}/activity", Action: ActionKnowledgeRead, Resource: ResHandler, Scope: ScopeCrossDivision},
	"getKnowledgeDocumentContent":         {Pattern: "GET /knowledge/{knowledge_id}/document/content", Action: ActionKnowledgeRead, Resource: ResHandler, Scope: ScopeCrossDivision},
	"putKnowledgeDocumentContent":         {Pattern: "PUT /knowledge/{knowledge_id}/document/content", Action: ActionKnowledgeWrite, Resource: ResHandler, Scope: ScopeDivision},
	"getKnowledgeDocumentVersionContent":  {Pattern: "GET /knowledge/{knowledge_id}/document/versions/{version_id}/content", Action: ActionKnowledgeRead, Resource: ResHandler, Scope: ScopeCrossDivision},
	"addKnowledgeDocumentMedia":           {Pattern: "POST /knowledge/{knowledge_id}/document/media", Action: ActionKnowledgeWrite, Resource: ResHandler, Scope: ScopeDivision},
	"createKnowledgeComment":              {Pattern: "POST /knowledge/{knowledge_id}/comments", Action: ActionKnowledgeComment, Resource: ResHandler, Scope: ScopeCrossDivision},
	"updateKnowledgeComment":              {Pattern: "PATCH /knowledge/{knowledge_id}/comments/{comment_id}", Action: ActionKnowledgeComment, Resource: ResHandler, Scope: ScopeCrossDivision},
	"deleteKnowledgeComment":              {Pattern: "DELETE /knowledge/{knowledge_id}/comments/{comment_id}", Action: ActionKnowledgeComment, Resource: ResHandler, Scope: ScopeCrossDivision},
	"createKnowledgeCommentReply":         {Pattern: "POST /knowledge/{knowledge_id}/comments/{comment_id}/replies", Action: ActionKnowledgeComment, Resource: ResHandler, Scope: ScopeCrossDivision},
	"resolveKnowledgeComment":             {Pattern: "POST /knowledge/{knowledge_id}/comments/{comment_id}/resolve", Action: ActionKnowledgeComment, Resource: ResHandler, Scope: ScopeCrossDivision},
	"reopenKnowledgeComment":              {Pattern: "POST /knowledge/{knowledge_id}/comments/{comment_id}/reopen", Action: ActionKnowledgeComment, Resource: ResHandler, Scope: ScopeCrossDivision},
	"listKnowledgeComments":               {Pattern: "GET /knowledge/{knowledge_id}/comments", Action: ActionKnowledgeRead, Resource: ResHandler, Scope: ScopeCrossDivision},
	"listRecentKnowledge":                 {Pattern: "GET /me/recent-knowledge", Action: ActionKnowledgeList, Scope: ScopeTenant},
	"recordKnowledgeOpen":                 {Pattern: "PUT /me/recent-knowledge/{knowledge_id}", Action: ActionKnowledgeRead, Resource: ResHandler, Scope: ScopeCrossDivision},
	"listShareTargets":                    {Pattern: "GET /share-targets", Action: ActionShareTargetList, Scope: ScopeCrossDivision},
	"listSharedKnowledge":                 {Pattern: "GET /me/shared-knowledge", Action: ActionKnowledgeList, Scope: ScopeCrossDivision},

	"listAuditEvents": {Pattern: "GET /audit", Action: ActionAuditList, Scope: ScopeTenant},
	"getAuditEvent":   {Pattern: "GET /audit/{event_id}", Action: ActionAuditList, Scope: ScopeTenant},

	"listRecurringSeries":   {Pattern: "GET /recurring-series", Action: ActionTaskList, Resource: ResDivisionQuery, Scope: ScopeDivision},
	"createRecurringSeries": {Pattern: "POST /recurring-series", Action: ActionTaskCreate, Resource: ResHandler, Scope: ScopeDivision},
	"getRecurringSeries":    {Pattern: "GET /recurring-series/{series_id}", Action: ActionTaskRead, Resource: ResHandler, Scope: ScopeDivision},
	"updateRecurringSeries": {Pattern: "PATCH /recurring-series/{series_id}", Action: ActionTaskManage, Resource: ResHandler, Scope: ScopeDivision},
	"endRecurringSeries":    {Pattern: "POST /recurring-series/{series_id}/end", Action: ActionTaskManage, Resource: ResHandler, Scope: ScopeDivision},

	"listTaskActivity":         {Pattern: "GET /tasks/{task_id}/activity", Action: ActionTaskRead, Resource: ResHandler, Scope: ScopeDivision},
	"listTaskFeed":             {Pattern: "GET /tasks/{task_id}/feed", Action: ActionTaskRead, Resource: ResHandler, Scope: ScopeDivision},
	"listTaskComments":         {Pattern: "GET /tasks/{task_id}/comments", Action: ActionTaskRead, Resource: ResHandler, Scope: ScopeDivision},
	"listTaskAttachments":      {Pattern: "GET /tasks/{task_id}/attachments", Action: ActionTaskRead, Resource: ResHandler, Scope: ScopeDivision},
	"createTaskAttachment":     {Pattern: "POST /tasks/{task_id}/attachments", Action: ActionTaskAttach, Resource: ResHandler, Scope: ScopeDivision},
	"deleteTaskAttachment":     {Pattern: "DELETE /tasks/{task_id}/attachments/{attachment_id}", Action: ActionTaskRead, Resource: ResHandler, Scope: ScopeDivision},
	"getTaskAttachmentFile":    {Pattern: "GET /tasks/{task_id}/attachments/{attachment_id}/file", Action: ActionTaskRead, Resource: ResHandler, Scope: ScopeDivision},
	"createTaskComment":        {Pattern: "POST /tasks/{task_id}/comments", Action: ActionTaskComment, Resource: ResHandler, Scope: ScopeDivision},
	"updateTaskComment":        {Pattern: "PATCH /tasks/{task_id}/comments/{comment_id}", Action: ActionTaskComment, Resource: ResHandler, Scope: ScopeDivision},
	"deleteTaskComment":        {Pattern: "DELETE /tasks/{task_id}/comments/{comment_id}", Action: ActionTaskRead, Resource: ResHandler, Scope: ScopeDivision},
	"listTaskCommentRevisions": {Pattern: "GET /tasks/{task_id}/comments/{comment_id}/revisions", Action: ActionTaskRead, Resource: ResHandler, Scope: ScopeDivision},
	"getTaskFollow":            {Pattern: "GET /tasks/{task_id}/follow", Action: ActionTaskRead, Resource: ResHandler, Scope: ScopeDivision},
	"followTask":               {Pattern: "PUT /tasks/{task_id}/follow", Action: ActionTaskRead, Resource: ResHandler, Scope: ScopeDivision},
	"unfollowTask":             {Pattern: "DELETE /tasks/{task_id}/follow", Action: ActionTaskRead, Resource: ResHandler, Scope: ScopeDivision},
	"listTaskFollowers":        {Pattern: "GET /tasks/{task_id}/followers", Action: ActionTaskRead, Resource: ResHandler, Scope: ScopeDivision},
	"addTaskFollower":          {Pattern: "PUT /tasks/{task_id}/followers/{user_id}", Action: ActionTaskFollowers, Resource: ResHandler, Scope: ScopeDivision},
	"removeTaskFollower":       {Pattern: "DELETE /tasks/{task_id}/followers/{user_id}", Action: ActionTaskFollowers, Resource: ResHandler, Scope: ScopeDivision},
	"listMentionCandidates":    {Pattern: "GET /tasks/{task_id}/mention-candidates", Action: ActionTaskRead, Resource: ResHandler, Scope: ScopeDivision},

	"listMyNotifications":            {Pattern: "GET /me/notifications", Action: ActionMeRead, Resource: ResDivisionQuery, Scope: ScopeDivision},
	"getMyActualsToFillCount":        {Pattern: "GET /me/kpis/actuals-to-fill-count", Action: ActionObjectiveList, Resource: ResDivisionQuery, Scope: ScopeDivision},
	"getMyUnreadNotificationCount":   {Pattern: "GET /me/notifications/unread-count", Action: ActionMeRead, Resource: ResDivisionQuery, Scope: ScopeDivision},
	"markMyNotificationsRead":        {Pattern: "POST /me/notifications/read", Action: ActionMeUpdate, Scope: ScopeTenant},
	"markMyNotificationsUnread":      {Pattern: "POST /me/notifications/unread", Action: ActionMeUpdate, Resource: ResDivisionQuery, Scope: ScopeDivision},
	"archiveMyNotifications":         {Pattern: "POST /me/notifications/archive", Action: ActionMeUpdate, Resource: ResDivisionQuery, Scope: ScopeDivision},
	"unarchiveMyNotifications":       {Pattern: "POST /me/notifications/unarchive", Action: ActionMeUpdate, Resource: ResDivisionQuery, Scope: ScopeDivision},
	"bulkMyNotifications":            {Pattern: "POST /me/notifications/bulk", Action: ActionMeUpdate, Resource: ResDivisionQuery, Scope: ScopeDivision},
	"unfollowArchiveMyNotifications": {Pattern: "POST /me/notifications/unfollow-archive", Action: ActionMeUpdate, Resource: ResDivisionQuery, Scope: ScopeDivision},
	"undoMyNotifications":            {Pattern: "POST /me/notifications/undo", Action: ActionMeUpdate, Resource: ResDivisionQuery, Scope: ScopeDivision},
	"listMySnoozes":                  {Pattern: "GET /me/snoozes", Action: ActionMeRead, Resource: ResDivisionQuery, Scope: ScopeDivision},
	"getMySnooze":                    {Pattern: "GET /me/snoozes/{task_id}", Action: ActionMeRead, Resource: ResDivisionQuery, Scope: ScopeDivision},
	"snoozeMyTask":                   {Pattern: "PUT /me/snoozes/{task_id}", Action: ActionMeUpdate, Resource: ResDivisionQuery, Scope: ScopeDivision},
	"deleteMySnooze":                 {Pattern: "DELETE /me/snoozes/{task_id}", Action: ActionMeUpdate, Resource: ResDivisionQuery, Scope: ScopeDivision},
	"returnMySnooze":                 {Pattern: "POST /me/snoozes/{task_id}/return", Action: ActionMeUpdate, Resource: ResDivisionQuery, Scope: ScopeDivision},
	"listMyPins":                     {Pattern: "GET /me/pins", Action: ActionMeRead, Resource: ResDivisionQuery, Scope: ScopeDivision},
	"createMyPin":                    {Pattern: "POST /me/pins", Action: ActionMeUpdate, Resource: ResDivisionQuery, Scope: ScopeDivision},
	"moveMyPin":                      {Pattern: "PUT /me/pins/order", Action: ActionMeUpdate, Resource: ResDivisionQuery, Scope: ScopeDivision},
	"deleteMyPin":                    {Pattern: "DELETE /me/pins/{pin_id}", Action: ActionMeUpdate, Resource: ResDivisionQuery, Scope: ScopeDivision},
	"listMyAssignedTasks":            {Pattern: "GET /me/assigned-tasks", Action: ActionTaskList, Resource: ResDivisionQuery, Scope: ScopeDivision},
	"moveMyAssignedTask":             {Pattern: "PUT /me/assigned-tasks/{task_id}/place", Action: ActionMeUpdate, Resource: ResDivisionQuery, Scope: ScopeDivision},
	"undoMyAssignedTaskMove":         {Pattern: "POST /me/assigned-tasks/{task_id}/place/undo", Action: ActionMeUpdate, Resource: ResDivisionQuery, Scope: ScopeDivision},
	"openEventStream":                {Pattern: "GET /stream", Action: ActionMeRead, Scope: ScopeTenant},
	"listProjectActivity":            {Pattern: "GET /projects/{project_id}/activity", Action: ActionProjectRead, Resource: ResHandler, Scope: ScopeDivision},
	"listObjectiveActivity":          {Pattern: "GET /objectives/{objective_id}/activity", Action: ActionObjectiveRead, Resource: ResHandler, Scope: ScopeDivision},
	"listDivisionActivity":           {Pattern: "GET /divisions/{division_id}/activity", Action: ActionDivisionRead, Resource: ResDivisionPath, Scope: ScopeDivision},
	"listDivisionLabels":             {Pattern: "GET /divisions/{division_id}/labels", Action: ActionDivisionRead, Resource: ResDivisionPath, Scope: ScopeDivision},
	"createLabel":                    {Pattern: "POST /divisions/{division_id}/labels", Action: ActionLabelWrite, Resource: ResDivisionPath, Scope: ScopeDivision},
	"updateLabel":                    {Pattern: "PATCH /labels/{label_id}", Action: ActionLabelWrite, Resource: ResHandler, Scope: ScopeDivision},
	"deleteLabel":                    {Pattern: "DELETE /labels/{label_id}", Action: ActionLabelWrite, Resource: ResHandler, Scope: ScopeDivision},

	"getTenant":    {Pattern: "GET /tenant", Action: ActionTenantRead, Scope: ScopeTenant},
	"updateTenant": {Pattern: "PATCH /tenant", Action: ActionTenantUpdate, Scope: ScopeTenant},

	"listDivisions":             {Pattern: "GET /divisions", Action: ActionDivisionList, Scope: ScopeTenant},
	"createDivision":            {Pattern: "POST /divisions", Action: ActionDivisionCreate, Scope: ScopeTenant},
	"getDivision":               {Pattern: "GET /divisions/{division_id}", Action: ActionDivisionRead, Resource: ResDivisionPath, Scope: ScopeDivision},
	"updateDivision":            {Pattern: "PATCH /divisions/{division_id}", Action: ActionDivisionUpdateProfile, Resource: ResHandler, Scope: ScopeTenant},
	"listDivisionMembers":       {Pattern: "GET /divisions/{division_id}/members", Action: ActionDivisionRead, Resource: ResDivisionPath, Scope: ScopeDivision},
	"putDivisionMember":         {Pattern: "PUT /divisions/{division_id}/members/{user_id}", Action: ActionDivisionMemberManage, Resource: ResHandler, Scope: ScopeTenant},
	"deleteDivisionMember":      {Pattern: "DELETE /divisions/{division_id}/members/{user_id}", Action: ActionDivisionMemberManage, Resource: ResHandler, Scope: ScopeTenant},
	"archiveDivision":           {Pattern: "POST /divisions/{division_id}/archive", Action: ActionDivisionArchive, Resource: ResHandler, Scope: ScopeTenant},
	"unarchiveDivision":         {Pattern: "POST /divisions/{division_id}/unarchive", Action: ActionDivisionArchive, Resource: ResHandler, Scope: ScopeTenant},
	"getDivisionMissionSummary": {Pattern: "GET /divisions/{division_id}/mission-summary", Action: ActionDivisionRead, Resource: ResDivisionPath, Scope: ScopeDivision},
	"listTeams":                 {Pattern: "GET /teams", Action: ActionTeamList, Scope: ScopeTenant},
	"createTeam":                {Pattern: "POST /teams", Action: ActionTeamCreate, Resource: ResHandler, Scope: ScopeTenant},
	"getTeam":                   {Pattern: "GET /teams/{team_id}", Action: ActionTeamRead, Resource: ResHandler, Scope: ScopeTenant},
	"updateTeam":                {Pattern: "PATCH /teams/{team_id}", Action: ActionTeamUpdate, Resource: ResHandler, Scope: ScopeTenant},
	"setTeamMembers":            {Pattern: "PUT /teams/{team_id}/members", Action: ActionTeamSetMembers, Resource: ResHandler, Scope: ScopeTenant},

	"listUsers":          {Pattern: "GET /users", Action: ActionUserList, Scope: ScopeTenant},
	"createUser":         {Pattern: "POST /users", Action: ActionUserCreate, Scope: ScopeTenant},
	"listPeople":         {Pattern: "GET /people", Action: ActionPeopleList, Scope: ScopeTenant},
	"getUser":            {Pattern: "GET /users/{user_id}", Action: ActionUserRead, Resource: ResUserPath, Scope: ScopeTenant},
	"updateUser":         {Pattern: "PATCH /users/{user_id}", Action: ActionUserUpdate, Resource: ResUserPath, Scope: ScopeTenant},
	"revokeUserSessions": {Pattern: "DELETE /users/{user_id}/sessions", Action: ActionUserRevokeSessions, Resource: ResUserPath, Scope: ScopeTenant},

	"listObjectives":               {Pattern: "GET /objectives", Action: ActionObjectiveList, Resource: ResDivisionQuery, Scope: ScopeDivision},
	"getGoalTree":                  {Pattern: "GET /goals/tree", Action: ActionObjectiveList, Resource: ResHandler, Scope: ScopeCrossDivision},
	"createObjective":              {Pattern: "POST /objectives", Action: ActionObjectiveWrite, Resource: ResHandler, Scope: ScopeDivision},
	"getObjective":                 {Pattern: "GET /objectives/{objective_id}", Action: ActionObjectiveRead, Resource: ResHandler, Scope: ScopeDivision},
	"updateObjective":              {Pattern: "PATCH /objectives/{objective_id}", Action: ActionObjectiveWrite, Resource: ResHandler, Scope: ScopeDivision},
	"deleteObjective":              {Pattern: "DELETE /objectives/{objective_id}", Action: ActionObjectiveWrite, Resource: ResHandler, Scope: ScopeDivision},
	"setObjectivePeople":           {Pattern: "PUT /objectives/{objective_id}/people", Action: ActionObjectiveWrite, Resource: ResHandler, Scope: ScopeDivision},
	"setObjectiveKpiWeights":       {Pattern: "PUT /objectives/{objective_id}/kpi-weights", Action: ActionKpiWrite, Resource: ResHandler, Scope: ScopeDivision},
	"listObjectiveKpis":            {Pattern: "GET /objectives/{objective_id}/kpis", Action: ActionKpiRead, Resource: ResHandler, Scope: ScopeDivision},
	"createKpi":                    {Pattern: "POST /objectives/{objective_id}/kpis", Action: ActionKpiWrite, Resource: ResHandler, Scope: ScopeDivision},
	"getKpi":                       {Pattern: "GET /kpis/{kpi_id}", Action: ActionKpiRead, Resource: ResHandler, Scope: ScopeDivision},
	"listKpis":                     {Pattern: "GET /kpis", Action: ActionObjectiveList, Resource: ResDivisionQuery, Scope: ScopeDivision},
	"updateKpi":                    {Pattern: "PATCH /kpis/{kpi_id}", Action: ActionKpiWrite, Resource: ResHandler, Scope: ScopeDivision},
	"deleteKpi":                    {Pattern: "DELETE /kpis/{kpi_id}", Action: ActionKpiWrite, Resource: ResHandler, Scope: ScopeDivision},
	"listKpiActivity":              {Pattern: "GET /kpis/{kpi_id}/activity", Action: ActionKpiRead, Resource: ResHandler, Scope: ScopeDivision},
	"listKpiCheckins":              {Pattern: "GET /kpis/{kpi_id}/checkins", Action: ActionKpiRead, Resource: ResHandler, Scope: ScopeDivision},
	"listKpiCheckinEvidence":       {Pattern: "GET /kpis/{kpi_id}/checkins/{checkin_id}/evidence", Action: ActionKpiRead, Resource: ResHandler, Scope: ScopeDivision},
	"createKpiCheckinEvidenceLink": {Pattern: "POST /kpis/{kpi_id}/checkins/{checkin_id}/evidence", Action: ActionKpiUpdateActual, Resource: ResHandler, Scope: ScopeDivision},
	"createKpiCheckinEvidenceFile": {Pattern: "POST /kpis/{kpi_id}/checkins/{checkin_id}/evidence/files", Action: ActionKpiUpdateActual, Resource: ResHandler, Scope: ScopeDivision},
	"deleteKpiCheckinEvidence":     {Pattern: "DELETE /kpis/{kpi_id}/checkins/{checkin_id}/evidence/{evidence_id}", Action: ActionKpiUpdateActual, Resource: ResHandler, Scope: ScopeDivision},
	"getKpiCheckinEvidenceFile":    {Pattern: "GET /kpis/{kpi_id}/checkins/{checkin_id}/evidence/{evidence_id}/file", Action: ActionKpiRead, Resource: ResHandler, Scope: ScopeDivision},
	"createKpiEvidenceUpload":      {Pattern: "POST /kpis/{kpi_id}/evidence-uploads", Action: ActionKpiUpdateActual, Resource: ResHandler, Scope: ScopeDivision},
	"listKpiCheckinFeedback":       {Pattern: "GET /kpis/{kpi_id}/checkins/{checkin_id}/feedback", Action: ActionKpiRead, Resource: ResHandler, Scope: ScopeDivision},
	"createKpiCheckinFeedback":     {Pattern: "POST /kpis/{kpi_id}/checkins/{checkin_id}/feedback", Action: ActionKpiFeedback, Resource: ResHandler, Scope: ScopeDivision},
	"upsertKpiCheckin":             {Pattern: "POST /kpis/{kpi_id}/checkins", Action: ActionKpiUpdateActual, Resource: ResHandler, Scope: ScopeDivision},
	"updateKpiCheckin":             {Pattern: "PATCH /kpis/{kpi_id}/checkins/{checkin_id}", Action: ActionKpiUpdateActual, Resource: ResHandler, Scope: ScopeDivision},
	"deleteKpiCheckin":             {Pattern: "DELETE /kpis/{kpi_id}/checkins/{checkin_id}", Action: ActionKpiUpdateActual, Resource: ResHandler, Scope: ScopeDivision},
	"getObjectiveImportTemplate":   {Pattern: "GET /divisions/{division_id}/imports/objectives/template", Action: ActionDivisionRead, Resource: ResDivisionPath, Scope: ScopeDivision},
	"previewObjectiveImport":       {Pattern: "POST /divisions/{division_id}/imports/objectives/preview", Action: ActionObjectiveWrite, Resource: ResHandler, Scope: ScopeDivision},
	"commitObjectiveImport":        {Pattern: "POST /divisions/{division_id}/imports/objectives", Action: ActionObjectiveWrite, Resource: ResHandler, Scope: ScopeDivision},
	"exportObjectives":             {Pattern: "GET /divisions/{division_id}/exports/objectives", Action: ActionObjectiveRead, Resource: ResDivisionPath, Scope: ScopeDivision},

	"listProjects":        {Pattern: "GET /projects", Action: ActionProjectList, Resource: ResDivisionQuery, Scope: ScopeDivision},
	"createProject":       {Pattern: "POST /projects", Action: ActionProjectCreate, Resource: ResHandler, Scope: ScopeDivision},
	"getProject":          {Pattern: "GET /projects/{project_id}", Action: ActionProjectRead, Resource: ResHandler, Scope: ScopeDivision},
	"updateProject":       {Pattern: "PATCH /projects/{project_id}", Action: ActionProjectWrite, Resource: ResHandler, Scope: ScopeDivision},
	"getProjectTimeline":  {Pattern: "GET /projects/{project_id}/timeline", Action: ActionProjectRead, Resource: ResHandler, Scope: ScopeDivision},
	"listBoardColumns":    {Pattern: "GET /projects/{project_id}/board-columns", Action: ActionProjectRead, Resource: ResHandler, Scope: ScopeDivision},
	"replaceBoardColumns": {Pattern: "POST /projects/{project_id}/board-columns", Action: ActionProjectWrite, Resource: ResHandler, Scope: ScopeDivision},
	"deleteProject":       {Pattern: "DELETE /projects/{project_id}", Action: ActionProjectWrite, Resource: ResHandler, Scope: ScopeDivision},
	"setProjectPeople":    {Pattern: "PUT /projects/{project_id}/people", Action: ActionProjectSetPeople, Resource: ResHandler, Scope: ScopeDivision},

	"listTasks":     {Pattern: "GET /tasks", Action: ActionTaskList, Resource: ResDivisionQuery, Scope: ScopeDivision},
	"getTaskBoard":  {Pattern: "GET /tasks/board", Action: ActionTaskList, Resource: ResDivisionQuery, Scope: ScopeDivision},
	"createTask":    {Pattern: "POST /tasks", Action: ActionTaskCreate, Resource: ResHandler, Scope: ScopeDivision},
	"getTask":       {Pattern: "GET /tasks/{task_id}", Action: ActionTaskRead, Resource: ResHandler, Scope: ScopeDivision},
	"getTaskByKey":  {Pattern: "GET /tasks/by-key", Action: ActionTaskRead, Resource: ResDivisionQuery, Scope: ScopeDivision},
	"updateTask":    {Pattern: "PATCH /tasks/{task_id}", Action: ActionTaskUpdate, Resource: ResHandler, Scope: ScopeDivision},
	"restoreTask":   {Pattern: "POST /tasks/{task_id}/restore", Action: ActionTaskDelete, Resource: ResHandler, Scope: ScopeDivision},
	"deleteTask":    {Pattern: "DELETE /tasks/{task_id}", Action: ActionTaskDelete, Resource: ResHandler, Scope: ScopeDivision},
	"submitTask":    {Pattern: "POST /tasks/{task_id}/submit", Action: ActionTaskSubmit, Resource: ResHandler, Scope: ScopeDivision},
	"moveTask":      {Pattern: "POST /tasks/{task_id}/move", Action: ActionTaskMove, Resource: ResHandler, Scope: ScopeDivision},
	"setTaskLabels": {Pattern: "POST /tasks/{task_id}/labels", Action: ActionTaskSetLabels, Resource: ResHandler, Scope: ScopeDivision},
	"archiveTask":   {Pattern: "POST /tasks/{task_id}/archive", Action: ActionTaskArchive, Resource: ResHandler, Scope: ScopeDivision},
	"unarchiveTask": {Pattern: "POST /tasks/{task_id}/unarchive", Action: ActionTaskArchive, Resource: ResHandler, Scope: ScopeDivision},

	"getReview":          {Pattern: "GET /reviews/{review_id}", Action: ActionReviewRead, Resource: ResHandler, Scope: ScopeDivision},
	"decideReview":       {Pattern: "POST /reviews/{review_id}/decision", Action: ActionReviewDecide, Resource: ResHandler, Scope: ScopeDivision},
	"undoReviewDecision": {Pattern: "POST /reviews/{review_id}/decision/undo", Action: ActionReviewDecide, Resource: ResHandler, Scope: ScopeDivision},
	"updateReviewNotes":  {Pattern: "POST /reviews/{review_id}/notes", Action: ActionReviewRead, Resource: ResHandler, Scope: ScopeDivision},

	"getAuthConfig":        {Pattern: "GET /auth/config", Auth: AuthNone, Action: ActionPublic, Scope: ScopeTenant},
	"getEcopaOnboarding":   {Pattern: "GET /auth/ecopa/onboarding", Auth: AuthNone, Action: ActionPublic, Scope: ScopeTenant},
	"createEcopaWorkspace": {Pattern: "POST /auth/ecopa/onboarding/workspace", Auth: AuthNone, Action: ActionPublic, Scope: ScopeTenant},

	"getEcopaIntegration":    {Pattern: "GET /platform/ecopa", Action: ActionPlatformRead, Scope: ScopeTenant},
	"putEcopaApiToken":       {Pattern: "PUT /platform/ecopa/api-token", Action: ActionPlatformWrite, Scope: ScopeTenant},
	"deleteEcopaApiToken":    {Pattern: "DELETE /platform/ecopa/api-token", Action: ActionPlatformWrite, Scope: ScopeTenant},
	"runEcopaReconcile":      {Pattern: "POST /platform/ecopa/reconcile", Action: ActionPlatformWrite, Scope: ScopeTenant},
	"listEcopaReconcileRuns": {Pattern: "GET /platform/ecopa/reconcile/runs", Action: ActionPlatformRead, Scope: ScopeTenant},

	"search":               {Pattern: "GET /search", Action: ActionSearch, Scope: ScopeCrossDivision},
	"getDashboardOverview": {Pattern: "GET /dashboard/overview", Action: ActionDashboardOverview, Scope: ScopeCrossDivision},
	"getDashboardDivision": {Pattern: "GET /dashboard/divisions/{division_id}", Action: ActionDashboardDivision, Resource: ResDivisionPath, Scope: ScopeDivision},
	"getDashboardWorkload": {Pattern: "GET /dashboard/workload", Action: ActionDashboardDivision, Resource: ResHandler, Scope: ScopeDivision},

	"listDivisionPersonalScores": {Pattern: "GET /dashboard/divisions/{division_id}/people", Action: ActionDashboardDivision, Resource: ResDivisionPath, Scope: ScopeDivision},
	"getPersonalScore":           {Pattern: "GET /people/{user_id}/score", Action: ActionPersonalScoreRead, Resource: ResHandler, Scope: ScopeCrossDivision},
	"checkPersonalScore":         {Pattern: "POST /people/{user_id}/score/check", Action: ActionPersonalScoreCheck, Resource: ResHandler, Scope: ScopeDivision},
	"setPersonalScore":           {Pattern: "POST /people/{user_id}/score/set", Action: ActionPersonalScoreSet, Resource: ResHandler, Scope: ScopeTenant},
	"unlockPersonalScore":        {Pattern: "POST /people/{user_id}/score/unlock", Action: ActionPersonalScoreSet, Resource: ResHandler, Scope: ScopeTenant},

	"reportClientError": {Pattern: "POST /client-errors", Auth: AuthOptional, Action: ActionTelemetry, Scope: ScopeTenant},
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
