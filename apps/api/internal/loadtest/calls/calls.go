package calls

import (
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"uuid"

	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/loadtest/dataset"
	"github.com/palemo/palemo/api/internal/platform/cookies"
)

const (
	BasePath  = "/api/v1"
	firstEdit = `"1"`
)

type Call struct {
	Operation string
	Variant   string
	User      int
	Path      string
	Body      string
	IfMatch   string
	RepeatKey string
	Grows     bool
}

func (c Call) Key() string {
	if c.Variant == "" {
		return c.Operation
	}
	return c.Operation + ":" + c.Variant
}

func (c Call) Method() string {
	method, _, _ := strings.Cut(authz.Policies[c.Operation].Pattern, " ")
	return method
}

func Cookie(token string) string { return cookies.SessionName + "=" + token }

func (c Call) Request(base, token string) (*http.Request, error) {
	var body io.Reader
	if c.Body != "" {
		body = strings.NewReader(c.Body)
	}
	r, err := http.NewRequest(c.Method(), base+BasePath+c.Path, body) //nolint:noctx
	if err != nil {
		return nil, err
	}
	if c.Body != "" {
		r.Header.Set("Content-Type", "application/json")
	}
	r.Header.Set("Sec-Fetch-Site", "same-origin")
	r.Header.Set("Cookie", Cookie(token))
	if c.IfMatch != "" {
		r.Header.Set("If-Match", c.IfMatch)
	}
	if c.Method() == http.MethodPost || c.IfMatch == "" && c.Method() != http.MethodGet {
		key := c.RepeatKey
		if key == "" {
			key = uuid.NewV7().String()
		}
		r.Header.Set("Idempotency-Key", key)
	}
	return r, nil
}

type builder struct {
	values map[string]string
	out    []Call
}

func (b *builder) add(user int, grows bool, key string, query ...string) {
	operation, variant, _ := strings.Cut(key, ":")
	c := To(operation, b.values, query...)
	c.Variant, c.User, c.Grows = variant, user, grows
	b.out = append(b.out, c)
}

func pathValues(d *dataset.Data) map[string]string {
	r := d.Refs()
	return map[string]string{
		"division_id": r.Division.String(), "team_id": r.Team.String(), "user_id": d.Users[d.HotStaff].ID.String(), "objective_id": r.Objective.String(),
		"kpi_id": r.KPI.String(), "checkin_id": r.Checkin.String(), "evidence_id": r.EvidenceFile.String(), "project_id": r.Project.String(),
		"task_id": r.Task.String(), "comment_id": r.Comment.String(), "attachment_id": r.Attachment.String(), "review_id": r.Review.String(),
		"knowledge_id": r.Knowledge.String(), "version_id": r.Version.String(), "name": r.MediaName, "event_id": r.AuditEvent.String(),
		"series_id": r.Series.String(), "label_id": r.Label.String(), "pin_id": uuid.Nil().String(),
	}
}

func Reads(d *dataset.Data) []Call {
	r := d.Refs()
	b := &builder{values: pathValues(d)}
	division, year := r.Division.String(), strconv.Itoa(d.ScoreYear)
	staff, supervisor, manager, admin := d.HotStaff, d.Divisions[0].Supervisors[0], d.UsersWith(dataset.RoleManager)[0], d.UsersWith(dataset.RoleAdmin)[0]
	const same, grows = false, true

	b.add(staff, same, "getMe")
	b.add(manager, same, "getMe:manager")
	b.add(supervisor, grows, "listMyReviews", "division_id", division, "limit", "100")
	b.add(supervisor, grows, "listMyReviews:decided", "division_id", division, "status", "decided", "limit", "100")
	b.add(staff, grows, "listMyTimeEntries", "limit", "100")
	b.add(staff, same, "getMyActiveTimeEntry")
	b.add(admin, same, "getTenant")
	b.add(manager, grows, "listDivisions", "limit", "100")
	b.add(staff, same, "getDivision")
	b.add(staff, grows, "listDivisionActivity", "limit", "50")
	b.add(staff, same, "getDivisionMissionSummary", "year", year)
	b.add(supervisor, same, "getObjectiveImportTemplate")
	b.add(supervisor, grows, "exportObjectives", "year", year)
	b.add(staff, grows, "listDivisionMembers", "limit", "100")
	b.add(staff, grows, "listTeams", "division_id", division, "limit", "100")
	b.add(staff, grows, "getTeam")
	b.add(admin, grows, "listUsers", "limit", "100")
	b.add(staff, grows, "listPeople", "division_id", division, "limit", "100")
	b.add(admin, same, "getUser")
	b.add(staff, grows, "listDivisionLabels")
	b.add(staff, grows, "listObjectives", "division_id", division, "year", year, "limit", "100")
	b.add(staff, same, "getObjective")
	b.add(staff, grows, "listObjectiveActivity", "limit", "50")
	b.add(staff, same, "listObjectiveKpis", "limit", "100")
	b.add(manager, grows, "getGoalTree:organization", "year", year)
	b.add(staff, grows, "getGoalTree:division", "year", year, "division_id", division)
	b.add(staff, grows, "listKpis", "division_id", division, "year", year, "limit", "100")
	b.add(staff, grows, "listKpis:mine", "division_id", division, "year", year, "pic_id", "me", "limit", "100")
	b.add(staff, same, "getKpi")
	b.add(staff, grows, "listKpiActivity", "limit", "50")
	b.add(staff, same, "listKpiCheckins")
	b.add(staff, grows, "listKpiCheckinFeedback")
	b.add(staff, grows, "listKpiCheckinEvidence")
	b.add(staff, same, "getKpiCheckinEvidenceFile")
	b.add(staff, grows, "listProjects", "division_id", division, "limit", "100")
	b.add(staff, grows, "listProjects:compact", "division_id", division, "fields", "compact", "status", "active", "sort", "name", "limit", "100")
	b.add(staff, same, "getProject")
	b.add(staff, grows, "listProjectActivity", "limit", "50")
	from, to := d.Spec.Now.AddDate(0, 0, -45), d.Spec.Now.AddDate(0, 0, 45)
	b.add(staff, grows, "getProjectTimeline", "from", from.Format("2006-01-02"), "to", to.Format("2006-01-02"), "limit", "100")
	b.add(staff, grows, "listBoardColumns")
	open := []string{"backlog", "todo", "in_progress", "review", "blocked", "done"}
	b.add(staff, grows, "getTaskBoard", Lanes(open, "division_id", division, "open", "true")...)
	b.add(staff, grows, "getTaskBoard:search", Lanes(open, "division_id", division, "open", "true", "q", "lap")...)
	b.add(staff, grows, "getTaskBoard:project", Lanes(open, "division_id", division, "project_id", r.Project.String())...)
	b.add(staff, grows, "listTasks:lane", "division_id", division, "status", "todo", "open", "true", "sort", "board", "limit", "50")
	b.add(staff, grows, "listTasks:done", "division_id", division, "status", "done", "archived", "false", "sort", "board", "limit", "50")
	b.add(staff, grows, "listTasks:due", "division_id", division, "sort", "due", "limit", "100")
	b.add(staff, grows, "listTasks:updated", "division_id", division, "sort", "updated", "limit", "100")
	b.add(staff, grows, "listTasks:title", "division_id", division, "sort", "title", "limit", "100")
	b.add(staff, grows, "listTasks:priority", "division_id", division, "sort", "priority", "limit", "100")
	b.add(staff, grows, "listTasks:search", "division_id", division, "q", "lap", "limit", "50")
	b.add(staff, grows, "listTasks:assignee", "division_id", division, "assignee_id", d.Users[d.HotStaff].ID.String(), "limit", "100")
	b.add(staff, grows, "listTasks:project", "division_id", division, "project_id", r.Project.String(), "limit", "100")
	b.add(staff, grows, "listTasks:children", "division_id", division, "parent_id", r.Task.String(), "limit", "100")
	b.add(staff, grows, "listTasks:calendar", "division_id", division, "range_from", d.Spec.Now.AddDate(0, 0, -15).Format("2006-01-02"),
		"range_to", d.Spec.Now.AddDate(0, 0, 26).Format("2006-01-02"), "limit", "100")
	b.add(staff, same, "getTaskByKey", "division_id", division, "key", r.TaskKey)
	b.add(staff, same, "getTask")
	b.add(staff, grows, "listTaskActivity", "limit", "50")
	b.add(staff, grows, "listTaskFeed", "limit", "50")
	b.add(staff, grows, "listTaskFeed:comments", "kind", "comment", "limit", "50")
	b.add(staff, grows, "listTaskComments", "limit", "100")
	b.add(staff, grows, "listTaskCommentRevisions")
	b.add(staff, grows, "listTaskAttachments")
	b.add(staff, same, "getTaskAttachmentFile")
	b.add(staff, same, "getTaskFollow")
	b.add(staff, grows, "listTaskFollowers")
	b.add(staff, same, "listMentionCandidates", "q", "pema", "limit", "10")
	b.add(staff, grows, "listMyNotifications", "division_id", division, "state", "active", "filter", "all", "limit", "100")
	b.add(staff, same, "getMyUnreadNotificationCount", "division_id", division)
	b.add(staff, same, "getMyActualsToFillCount", "division_id", division)
	b.add(staff, grows, "listMyPins", "division_id", division)
	b.add(staff, grows, "listMyAssignedTasks", "division_id", division, "limit", "100")
	b.add(staff, grows, "listMySnoozes", "division_id", division, "limit", "100")
	b.add(staff, same, "getMySnooze", "division_id", division)
	b.add(supervisor, same, "getReview")
	b.add(staff, grows, "listKnowledge", "division_id", division, "limit", "100")
	b.add(staff, grows, "listKnowledge:search", "division_id", division, "q", "dokumen", "limit", "100")
	b.add(staff, same, "getKnowledge")
	b.add(staff, same, "getKnowledgeDocument")
	b.add(staff, same, "getKnowledgeDocumentContent")
	b.add(staff, same, "getKnowledgeDocumentMedia")
	b.add(staff, grows, "listKnowledgeComments", "limit", "100")
	b.add(staff, grows, "listKnowledgeDocumentVersions", "limit", "100")
	b.add(staff, same, "getKnowledgeDocumentVersion")
	b.add(staff, same, "getKnowledgeDocumentVersionFile")
	b.add(staff, same, "getKnowledgeDocumentVersionOriginal")
	b.add(staff, same, "getKnowledgeDocumentVersionContent")
	b.add(staff, same, "getKnowledgeDocumentVersionMedia")
	b.add(staff, grows, "listKnowledgeActivity", "limit", "50")
	b.add(staff, same, "search", "q", "laporan")
	b.add(manager, same, "search:manager", "q", "pema")
	b.add(staff, same, "listSharedKnowledge", "limit", "100")
	b.add(staff, same, "listRecentKnowledge")
	b.add(admin, grows, "listAuditEvents", "limit", "100")
	b.add(admin, grows, "listAuditEvents:entity", "entity_type", "task", "entity_id", r.Task.String(), "limit", "100")
	b.add(admin, same, "getAuditEvent")
	b.add(staff, grows, "listShareTargets", "limit", "100")
	b.add(admin, same, "getAuthConfig")
	b.add(manager, grows, "getDashboardOverview", "year", year)
	b.add(manager, same, "getDashboardDivision", "year", year)
	b.add(supervisor, grows, "listDivisionPersonalScores", "year", year)
	b.add(staff, same, "getPersonalScore", "year", year)
	b.add(staff, same, "getPersonalScore:locked", "year", strconv.Itoa(d.ScoreYear-1))
	b.add(supervisor, grows, "getDashboardWorkload", "division_id", division)
	b.add(admin, same, "getEcopaIntegration")
	b.add(admin, same, "listEcopaReconcileRuns", "limit", "100")
	b.add(staff, grows, "listRecurringSeries", "division_id", division)
	b.add(staff, same, "getRecurringSeries")
	return b.out
}

func quoted(ids []uuid.UUID) string {
	parts := make([]string, len(ids))
	for i, id := range ids {
		parts[i] = strconv.Quote(id.String())
	}
	return "[" + strings.Join(parts, ",") + "]"
}

func Writes(d *dataset.Data) []Call {
	r := d.Refs()
	b := &builder{values: pathValues(d)}
	division := r.Division.String()
	staff, supervisor, admin := d.HotStaff, d.Divisions[0].Supervisors[0], d.UsersWith(dataset.RoleAdmin)[0]
	var members []uuid.UUID
	for _, u := range d.Divisions[0].Members {
		members = append(members, d.Users[u].ID)
	}
	people := make([]string, len(members))
	for i, m := range members {
		people[i] = fmt.Sprintf(`{"user_id":%q,"role":"member","is_pic":%t}`, m, i == 0)
	}
	spare := 0
	freshTask := func() string {
		spare++
		return r.SpareTasks[spare-1].String()
	}
	send := func(user int, key, body, ifMatch string, query ...string) {
		b.add(user, false, key, query...)
		last := &b.out[len(b.out)-1]
		last.Body, last.IfMatch = body, ifMatch
	}
	onTask := func(task string) { b.values["task_id"] = task }
	today := d.Spec.Now.Format("2006-01-02")

	send(staff, "createTask", fmt.Sprintf(`{"division_id":%q,"title":"Tugas baru","assignee_ids":%s}`, division, quoted(members[:min(3, len(members))])), "")
	onTask(freshTask())
	send(staff, "updateTask", `{"priority":"urgent"}`, firstEdit)
	onTask(freshTask())
	send(staff, "updateTask:people", fmt.Sprintf(`{"assignee_ids":%s}`, quoted(members[1:min(10, len(members))])), firstEdit)
	onTask(freshTask())
	send(staff, "moveTask", `{"status":"blocked"}`, "")
	onTask(freshTask())
	send(staff, "submitTask", `{}`, "")
	onTask(freshTask())
	send(supervisor, "deleteTask", "", firstEdit)
	onTask(freshTask())
	send(staff, "setTaskLabels", fmt.Sprintf(`{"label_ids":%s}`, quoted(d.Divisions[0].Labels[:min(10, len(d.Divisions[0].Labels))])), "")
	onTask(r.Task.String())
	send(staff, "createTaskComment", `{"body":"Komentar"}`, "")
	send(staff, "moveTask:hot", `{"status":"blocked"}`, "")
	send(staff, "stopTimer", "", "")
	send(staff, "startTimer", fmt.Sprintf(`{"task_id":%q}`, r.Task), "")
	send(supervisor, "decideReview", `{"decision":"approve"}`, "")
	b.values["kpi_id"], b.values["objective_id"] = r.OpenKPI.String(), r.OpenGoal.String()
	weights := make([]string, len(r.OpenGoalKPIs))
	for i, k := range r.OpenGoalKPIs {
		weights[i] = fmt.Sprintf(`{"kpi_id":%q,"weight":%d}`, k, 100/len(weights))
	}
	send(supervisor, "updateKpi", fmt.Sprintf(`{"pic_ids":%s}`, quoted(members[:min(10, len(members))])), firstEdit)
	send(supervisor, "setObjectivePeople", `{"people":[`+strings.ReplaceAll(strings.Join(people, ","), `"is_pic":true`, `"is_pic":false`)+`]}`, firstEdit)
	send(supervisor, "setObjectiveKpiWeights", `{"weights":[`+strings.Join(weights, ",")+`]}`, `"2"`)
	send(supervisor, "updateObjective", `{"name":"Sasaran diubah"}`, `"3"`)
	send(staff, "upsertKpiCheckin", fmt.Sprintf(`{"period_start":%q,"value":7}`, d.Today().Format("2006-01")+"-01"), "")
	send(staff, "markMyNotificationsRead", fmt.Sprintf(`{"subject_ids":%s}`, quoted(r.SpareTasks[:3])), "")
	send(staff, "archiveMyNotifications", fmt.Sprintf(`{"subject_ids":%s}`, quoted(r.SpareTasks[:3])), "", "division_id", division)
	send(staff, "createMyPin", fmt.Sprintf(`{"item_type":"knowledge","item_id":%q}`, r.Knowledge), "", "division_id", division)
	send(staff, "recordKnowledgeOpen", "", "")
	send(staff, "createKnowledge", fmt.Sprintf(`{"division_id":%q,"title":"Dokumen baru"}`, division), "")
	send(supervisor, "createKnowledgeComment", fmt.Sprintf(`{"group_id":"baru","anchor_text":%[1]q,"text":"Komentar","passage":{"prefix":"","exact":%[1]q,"suffix":"","nth":0}}`, r.Passage), "")
	send(staff, "putKnowledgeDocumentContent", `{"schema":1,"doc":{"type":"doc","content":[{"type":"paragraph"}]}}`, r.KnowledgeETag, "autosave", "true")
	send(supervisor, "createProject", fmt.Sprintf(`{"division_id":%q,"name":"Proyek baru","start_date":%q,"finish_date":%q}`, division, today, today), "")
	send(supervisor, "updateProject", `{"description":"Uraian"}`, firstEdit)
	send(supervisor, "setProjectPeople", `{"people":[`+strings.Join(people, ",")+`]}`, `"2"`)
	send(admin, "setTeamMembers", fmt.Sprintf(`{"user_ids":%s}`, quoted(members[1:])), firstEdit)
	send(supervisor, "createObjective", fmt.Sprintf(`{"division_id":%q,"name":"Sasaran baru","year":%d,"mission_id":%q}`, division, d.OpenYear(), r.Mission), "")
	send(supervisor, "createKpi", `{"name":"Indikator baru","unit":"%","actual_source":"checkins","direction":"higher_is_better","target":10}`, "")
	send(staff, "updateMe", `{"theme":"dark"}`, "")
	send(admin, "putDivisionMember", `{"role":"staff"}`, "")
	b.out = append(b.out, listWrites(d, b, members, people)...)
	return b.out
}

func listWrites(d *dataset.Data, shared *builder, members []uuid.UUID, people []string) []Call {
	r := d.Refs()
	b := &builder{values: shared.values}
	division := r.Division.String()
	staff, supervisor, admin := d.HotStaff, d.Divisions[0].Supervisors[0], d.UsersWith(dataset.RoleAdmin)[0]
	send := func(user int, key, body, ifMatch string, query ...string) {
		b.add(user, false, key, query...)
		last := &b.out[len(b.out)-1]
		last.Body, last.IfMatch = body, ifMatch
	}
	b.values["task_id"] = r.SpareTasks[6].String()
	send(staff, "snoozeMyTask", `{"preset":"one_day"}`, "", "division_id", division)
	send(staff, "returnMySnooze", "", "", "division_id", division)
	send(staff, "addTaskFollower", "", "")
	b.values["task_id"] = r.ClosedTask.String()
	send(staff, "archiveTask", "", "")
	send(staff, "unarchiveTask", "", "")
	b.values["task_id"] = r.Task.String()
	send(r.CommentAuthor, "updateTaskComment", `{"body":"Komentar diubah"}`, r.CommentETag)
	send(staff, "markMyNotificationsUnread", fmt.Sprintf(`{"subject_ids":%s}`, quoted([]uuid.UUID{r.Task})), "", "division_id", division)
	send(staff, "bulkMyNotifications", `{"action":"read"}`, "", "division_id", division)
	send(supervisor, "createRecurringSeries", fmt.Sprintf(`{"division_id":%q,"title":"Tugas berulang","frequency":"daily","start_date":%q,"assignee_ids":%s}`, division,
		d.Today().Format("2006-01-02"), quoted(members[:min(10, len(members))])), "")
	send(supervisor, "updateRecurringSeries", `{"title":"Berulang diubah"}`, firstEdit)
	send(supervisor, "updateKnowledge", fmt.Sprintf(`{"shares":[{"type":"division","id":%q}]}`, d.Divisions[1].ID), `"2"`)
	send(supervisor, "createLabel", `{"name":"Label baru","color":"blue"}`, "")
	send(admin, "createTeam", fmt.Sprintf(`{"division_id":%q,"name":"Tim baru"}`, division), "")
	send(admin, "createUser", fmt.Sprintf(`{"email":"baru@load.test","name":"Pemakai baru","memberships":[{"division_id":%q,"role":"staff"}]}`, division), "")
	send(admin, "createDivision", `{"name":"Divisi baru"}`, "")
	send(supervisor, "createKnowledgeDocumentVersion", `{}`, `"3"`)
	send(supervisor, "replaceBoardColumns", `{"columns":[{"name":"Antre","category":"todo"},{"name":"Jalan","category":"in_progress"},{"name":"Tinjau","category":"review"},{"name":"Selesai","category":"done"}]}`, "")
	return b.out
}
