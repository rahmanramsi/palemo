package drive

import (
	"math/rand/v2"
	"slices"
	"strconv"
	"time"
	"uuid"

	"github.com/palemo/palemo/api/internal/loadtest/calls"
	"github.com/palemo/palemo/api/internal/loadtest/dataset"
)

const (
	listFresh  = 30 * time.Second
	frameFresh = time.Minute
	dateFormat = "2006-01-02"
)

var searchWords = []string{"lap", "lapor", "laporan", "ang", "anggar", "anggaran", "jad", "jadwal"}

type request struct {
	calls.Call
	fresh time.Duration
	lane  *lane
}

type view struct {
	data     *dataset.Data
	rng      *rand.Rand
	user     int
	role     string
	division int
	work     dataset.Work
}

func newView(data *dataset.Data, rng *rand.Rand, user int) *view {
	u := data.Users[user]
	return &view{data: data, rng: rng, user: user, role: u.Role, division: max(u.Division, 0), work: data.WorkOf(user)}
}

func (v *view) divisionID() string { return v.data.Divisions[v.division].ID.String() }

func (v *view) get(fresh time.Duration, operation string, values map[string]string, query ...string) request {
	c := calls.To(operation, values, query...)
	c.User = v.user
	return request{Call: c, fresh: fresh}
}

func pick[T any](rng *rand.Rand, list []T) (T, bool) {
	if len(list) == 0 {
		var none T
		return none, false
	}
	return list[rng.IntN(len(list))], true
}

var workSpace = map[string]bool{"board": true, "board_search": true, "my_tasks": true, "task": true, "project": true, "review": true}

func (v *view) frame(step string) []request {
	out := []request{v.get(frameFresh, "getMe", nil), v.get(frameFresh, "listDivisions", nil, "limit", "100")}
	if v.role == dataset.RoleAdmin {
		return out
	}
	id := v.divisionID()
	if step == "knowledge" {
		out = append(out, v.get(frameFresh, "listRecentKnowledge", nil))
	}
	if workSpace[step] {
		out = append(out, v.get(frameFresh, "listProjects", nil, "division_id", id, "fields", "compact", "status", "active", "sort", "name", "limit", "50"))
	}
	return append(out,
		v.get(frameFresh, "getMyActualsToFillCount", nil, "division_id", id),
		v.get(frameFresh, "getMyUnreadNotificationCount", nil, "division_id", id),
		v.get(listFresh, "listMyPins", nil, "division_id", id))
}

func (v *view) lanes(search string) []request {
	id := v.divisionID()
	var out []request
	for _, status := range []string{"backlog", "todo", "in_progress", "blocked", "review", "done"} {
		common := []string{"division_id", id}
		if search != "" {
			common = append(common, "q", search)
		}
		out = append(out, v.lane(status, common...))
	}
	return append(out, v.get(frameFresh, "listDivisionLabels", map[string]string{"division_id": id}),
		v.get(frameFresh, "listPeople", nil, "division_id", id, "limit", "100"))
}

func (v *view) task(id uuid.UUID) []request {
	values := map[string]string{"task_id": id.String()}
	return []request{
		v.get(listFresh, "getTask", values), v.get(listFresh, "listTaskAttachments", values), v.get(listFresh, "getTaskFollow", values),
		v.get(listFresh, "listTaskFollowers", values), v.get(listFresh, "listTaskFeed", values, "kind", "comment", "limit", "50"),
	}
}

func (v *view) someTask() []request {
	list := v.work.Own
	if len(list) == 0 || v.rng.IntN(3) == 0 {
		list = v.work.Division
	}
	i, ok := pick(v.rng, list)
	if !ok {
		return v.lanes("")
	}
	return v.task(v.data.Tasks[i].ID)
}

func (v *view) page(step string) []request {
	if v.role == dataset.RoleManager && v.rng.IntN(2) == 0 {
		v.division = v.rng.IntN(len(v.data.Divisions))
		v.work.Division = v.data.OpenTasks(v.division)
	}
	return append(v.frame(step), v.content(step)...)
}

func (v *view) content(step string) []request {
	division, year, me := v.divisionID(), strconv.Itoa(v.data.ScoreYear), v.data.Users[v.user].ID.String()
	inDivision := map[string]string{"division_id": division}
	switch step {
	case "board":
		return v.lanes("")
	case "board_search":
		word, _ := pick(v.rng, searchWords)
		return v.lanes(word)
	case "my_tasks":
		return []request{v.get(listFresh, "listMyAssignedTasks", nil, "division_id", division, "limit", "50")}
	case "task":
		return v.someTask()
	case "my_kpis":
		return []request{
			v.get(listFresh, "getDivision", inDivision),
			v.get(listFresh, "listKpis", nil, "division_id", division, "year", year, "pic_id", "me", "limit", "50"),
			v.get(frameFresh, "getPersonalScore", map[string]string{"user_id": me}, "year", year),
		}
	case "inbox":
		return []request{v.get(listFresh, "listMyNotifications", nil, "division_id", division, "limit", "30")}
	case "project":
		p, ok := pick(v.rng, v.data.Divisions[v.division].Projects)
		if !ok {
			return nil
		}
		project := v.data.Projects[p].ID.String()
		return []request{
			v.get(listFresh, "listProjects", nil, "division_id", division, "limit", "25"),
			v.get(listFresh, "getProject", map[string]string{"project_id": project}),
			v.get(listFresh, "listTasks", nil, "division_id", division, "project_id", project, "limit", "10"),
		}
	case "knowledge":
		return v.knowledge()
	case "search":
		word, _ := pick(v.rng, searchWords[2:])
		return []request{v.get(listFresh, "search", nil, "q", word)}
	case "review":
		out := []request{v.get(listFresh, "listMyReviews", nil, "division_id", division, "limit", "50")}
		if id, ok := pick(v.rng, v.work.Reviews); ok {
			out = append(out, v.get(listFresh, "getReview", map[string]string{"review_id": id.String()}))
		}
		return out
	case "division", "goals":
		query := []string{"year", year}
		if step == "division" {
			query = append(query, "division_id", division)
		}
		return []request{v.get(listFresh, "getGoalTree", nil, query...)}
	case "workload":
		return []request{v.get(frameFresh, "getDashboardWorkload", nil, "division_id", division), v.get(listFresh, "listPeople", nil, "division_id", division, "limit", "100")}
	case "performance":
		return []request{v.get(frameFresh, "getDashboardOverview", nil, "year", year)}
	case "users":
		return []request{v.get(listFresh, "listUsers", nil, "limit", "50")}
	case "audit":
		return []request{v.get(listFresh, "listAuditEvents", nil, "limit", "50")}
	case "divisions":
		return []request{v.get(listFresh, "listDivisions", nil, "limit", "25")}
	}
	panic("drive: unknown step " + step)
}

func (v *view) knowledge() []request {
	out := []request{v.get(listFresh, "listKnowledge", nil, "division_id", v.divisionID(), "limit", "50")}
	for i, d := range v.data.Documents {
		if d.Stored && !d.Large && !d.Draft && d.Division == v.division && v.rng.IntN(4) == 0 {
			id := map[string]string{"knowledge_id": v.data.Documents[i].ID.String()}
			return append(out, v.get(listFresh, "getKnowledge", id), v.get(listFresh, "getKnowledgeDocument", id),
				v.get(listFresh, "getKnowledgeDocumentContent", id))
		}
	}
	return out
}

func Steps() []string {
	return []string{"board", "board_search", "my_tasks", "task", "my_kpis", "inbox", "project", "knowledge", "search", "review", "division",
		"goals", "workload", "performance", "users", "audit", "divisions"}
}

func (v *view) ownTask() (uuid.UUID, bool) {
	list := v.work.Own
	if v.role != dataset.RoleStaff && len(list) == 0 {
		list = v.work.Division
	}
	i, ok := pick(v.rng, list)
	if !ok {
		return uuid.Nil(), false
	}
	return v.data.Tasks[i].ID, true
}

func (v *view) reviewable() (uuid.UUID, bool) {
	i := slices.IndexFunc(v.work.Own, func(i int) bool { return v.data.Tasks[i].Review })
	if i < 0 {
		return uuid.Nil(), false
	}
	id := v.data.Tasks[v.work.Own[i]].ID
	v.work.Own = slices.Delete(slices.Clone(v.work.Own), i, i+1)
	return id, true
}
