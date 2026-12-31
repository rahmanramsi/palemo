package dataset

import (
	"fmt"
	"slices"
	"time"
	"uuid"
)

const (
	RoleAdmin      = "admin"
	RoleManager    = "manager"
	RoleSupervisor = "supervisor"
	RoleStaff      = "staff"

	none = -1

	scoreYearLag      = 60 * 24 * time.Hour
	maxBoardColumns   = 20
	maxTaskAssignees  = 10
	maxTaskReviewers  = 5
	maxKpiPics        = 10
	statusReview      = "review"
	statusDone        = "done"
	statusRejected    = "rejected"
	statusInProgress  = "in_progress"
	sourceTasksDone   = "tasks_done"
	sourceCheckins    = "checkins"
	secondsInDay      = 86400
	dayDuration       = 24 * time.Hour
	openTailEvery     = 60
	rejectedEvery     = 33
	hotDivision       = 0
	hotProjectOfFirst = 0
	spareTasks        = 8
)

var tenantZone = time.FixedZone("tenant", 7*60*60)
var laneStatuses = []string{"todo", statusInProgress, "backlog", statusReview, "blocked", statusDone, statusRejected}
var openStatuses = []string{"todo", statusInProgress, "todo", "backlog", statusReview, "blocked", statusInProgress, statusDone}
var priorities = []string{"normal", "high", "low", "urgent"}

type User struct {
	ID       uuid.UUID
	Role     string
	Division int
	Second   int
	Email    string
	Name     string
}

type Team struct {
	ID      uuid.UUID
	Members []int
}

type Division struct {
	ID          uuid.UUID
	Name        string
	Prefix      string
	Supervisors []int
	Members     []int
	Missions    []uuid.UUID
	Teams       []Team
	Labels      []uuid.UUID
	Series      []uuid.UUID
	Projects    []int
	Objectives  []int
	KPIs        []int
	Tasks       []int
}

type Objective struct {
	ID       uuid.UUID
	Division int
	Year     int
	N        int
	Created  time.Time
}

type KPI struct {
	ID        uuid.UUID
	Objective int
	Division  int
	Year      int
	N         int
	PIC       int
	Source    string
	Created   time.Time
}

type Project struct {
	ID       uuid.UUID
	Division int
	N        int
	Active   bool
	Start    time.Time
	Finish   time.Time
	PIC      int
	Columns  []uuid.UUID
}

type Task struct {
	ID        uuid.UUID
	Division  int
	Number    int
	Status    string
	Assignee  int
	Project   int
	KPI       int
	Parent    int
	Review    bool
	Plain     bool
	Created   time.Time
	Due       time.Time
	Completed time.Time
}

func (t Task) Open() bool { return t.Status != statusDone && t.Status != statusRejected }

type Document struct {
	ID       uuid.UUID
	Division int
	Author   int
	Draft    bool
	Stored   bool
	Large    bool
	Created  time.Time
	Versions []uuid.UUID
}

type Data struct {
	Spec       Spec
	Tenant     uuid.UUID
	Start      time.Time
	ScoreYear  int
	Users      []User
	Divisions  []Division
	Objectives []Objective
	KPIs       []KPI
	Projects   []Project
	Tasks      []Task
	Documents  []Document

	HotStaff int
	HotTask  int
	HotKPI   int
	OpenKPI  int

	src source
}

func Plan(spec Spec) *Data {
	spec.Now = spec.Now.UTC().Truncate(time.Second)
	d := &Data{Spec: spec, src: source{seed: spec.Seed + "\x00" + spec.Shape.Name}}
	d.Start = spec.Now.AddDate(-spec.Shape.Years, 0, 0)
	d.ScoreYear = spec.Now.Add(-scoreYearLag).Year()
	d.Tenant = d.src.id("tenant", 0, d.Start)
	d.planPeople()
	d.planGoals()
	d.planProjects()
	d.planTasks()
	d.planDocuments()
	return d
}

func (d *Data) Today() time.Time { return d.Spec.Now.In(tenantZone) }

func (d *Data) OpenYear() int { return d.Today().Year() }

func (d *Data) planPeople() {
	s := d.Spec.Shape
	add := func(role string, division int) int {
		n := len(d.Users)
		d.Users = append(d.Users, User{ID: d.src.id("user", n, d.Start), Role: role, Division: division, Second: none,
			Email: fmt.Sprintf("u%d@%s.load.test", n, s.Name), Name: fmt.Sprintf("Pemakai %03d", n)})
		return n
	}
	for i := range s.Divisions {
		d.Divisions = append(d.Divisions, Division{ID: d.src.id("division", i, d.Start), Name: fmt.Sprintf("Divisi %02d", i+1),
			Prefix: fmt.Sprintf("L%d", i+1)})
	}
	for range s.Admins {
		add(RoleAdmin, none)
	}
	for range s.Managers {
		add(RoleManager, none)
	}
	for i, shape := range s.Divisions {
		div := &d.Divisions[i]
		for range shape.Supervisors {
			u := add(RoleSupervisor, i)
			div.Supervisors = append(div.Supervisors, u)
			div.Members = append(div.Members, u)
		}
		for range shape.Staff {
			div.Members = append(div.Members, add(RoleStaff, i))
		}
	}
	d.HotStaff = d.Divisions[hotDivision].Members[len(d.Divisions[hotDivision].Supervisors)]
	r := d.src.rng("second division")
	for i := range d.Users {
		u := &d.Users[i]
		if u.Role != RoleStaff || len(d.Divisions) < 2 || r.IntN(100) >= s.SecondDivisionPercent {
			continue
		}
		u.Second = (u.Division + 1 + r.IntN(len(d.Divisions)-1)) % len(d.Divisions)
		d.Divisions[u.Second].Members = append(d.Divisions[u.Second].Members, i)
	}
	for i := range d.Divisions {
		d.planDivision(i)
	}
}

func (d *Data) planDivision(i int) {
	s, div := d.Spec.Shape, &d.Divisions[i]
	for n := range s.MissionsPerDivision {
		div.Missions = append(div.Missions, d.src.id("mission", i*1000+n, d.Start))
	}
	for n := range s.TeamsPerDivision {
		team := Team{ID: d.src.id("team", i*1000+n, d.Start)}
		for k, u := range div.Members {
			if n == 0 || k%s.TeamsPerDivision == n || u == d.HotStaff {
				team.Members = append(team.Members, u)
			}
		}
		div.Teams = append(div.Teams, team)
	}
	for n := range s.LabelsPerDivision {
		div.Labels = append(div.Labels, d.src.id("label", i*1000+n, d.Start))
	}
	series := s.SeriesPerDivision
	if s.EvenStatuses && i != hotDivision {
		series = 1
	}
	for n := range series {
		div.Series = append(div.Series, d.src.id("series", i*1000+n, d.Start))
	}
}

func (d *Data) planGoals() {
	s := d.Spec.Shape
	for i := range d.Divisions {
		div := &d.Divisions[i]
		for year := d.ScoreYear - s.Years + 1; year <= d.OpenYear(); year++ {
			created := time.Date(year, 1, 1, 2, 0, 0, 0, time.UTC)
			for n := range s.ObjectivesPerYear {
				o := len(d.Objectives)
				d.Objectives = append(d.Objectives, Objective{ID: d.src.id("objective", o, created), Division: i, Year: year, N: n, Created: created})
				div.Objectives = append(div.Objectives, o)
				for k := range s.KpisPerObjective {
					source := sourceCheckins
					if k > 0 && k == s.KpisPerObjective-1 {
						source = sourceTasksDone
					}
					pic := div.Members[(n*s.KpisPerObjective+k)%len(div.Members)]
					if i == hotDivision && k == 0 && n%2 == 0 {
						pic = d.HotStaff
					}
					id := len(d.KPIs)
					d.KPIs = append(d.KPIs, KPI{ID: d.src.id("kpi", id, created), Objective: o, Division: i, Year: year, N: k,
						PIC: pic, Source: source, Created: created})
					div.KPIs = append(div.KPIs, id)
					if i == hotDivision && year == d.ScoreYear && n == 0 && k == 0 {
						d.HotKPI = id
					}
					if i == hotDivision && year == d.OpenYear() && n == 0 && k == 0 {
						d.OpenKPI = id
					}
				}
			}
		}
	}
}

func (d *Data) planProjects() {
	s := d.Spec.Shape
	span := d.Spec.Now.Sub(d.Start)
	for i := range d.Divisions {
		div := &d.Divisions[i]
		for n := range s.ProjectsPerDivision {
			p := len(d.Projects)
			start := d.Start.Add(span * time.Duration(n) / time.Duration(s.ProjectsPerDivision)).Truncate(dayDuration)
			project := Project{ID: d.src.id("project", p, start), Division: i, N: n, Start: start, Finish: start.AddDate(0, 0, 90),
				Active: n%2 == 0, PIC: div.Members[n%len(div.Members)]}
			if project.Active {
				project.Finish = d.Spec.Now.AddDate(0, 0, n%120-10).Truncate(dayDuration)
				if project.Finish.Before(start) {
					project.Finish = start
				}
			} else if project.Finish.After(d.Spec.Now) {
				project.Finish = d.Spec.Now.Truncate(dayDuration)
			}
			if i == hotDivision && n == hotProjectOfFirst {
				for c := range min(s.Hot, maxBoardColumns) {
					project.Columns = append(project.Columns, d.src.id("column", c, start))
				}
			}
			d.Projects = append(d.Projects, project)
			div.Projects = append(div.Projects, p)
		}
	}
}

func (d *Data) planTasks() {
	r := d.src.rng("tasks")
	s := d.Spec.Shape
	for i := range d.Divisions {
		total := s.Divisions[i].Tasks
		if i == hotDivision {
			total -= s.Hot + 1 + spareTasks
		}
		var activeProjects []int
		for _, p := range d.Divisions[i].Projects {
			if d.Projects[p].Active {
				activeProjects = append(activeProjects, p)
			}
		}
		div := &d.Divisions[i]
		hotStride := max(1, total/max(1, s.HotProjectTasks))
		span := d.Spec.Now.Add(-time.Hour).Sub(d.Start)
		for n := range total {
			created := d.Start.Add(time.Duration(float64(span) * float64(n) / float64(total)))
			t := Task{Division: i, Number: n + 1, Created: created, Project: none, KPI: none, Parent: none,
				Assignee: div.Members[r.IntN(len(div.Members))], Review: r.IntN(100) < s.ReviewPercent}
			t.Status = d.statusOf(n, total)
			if s.EvenStatuses && i == hotDivision && n%2 == 0 {
				t.Assignee = d.HotStaff
			}
			if n > 20 && r.IntN(100) < s.SubtaskPercent {
				if parent := div.Tasks[len(div.Tasks)-1-r.IntN(20)]; d.Tasks[parent].Parent == none {
					t.Parent = parent
				}
			}
			switch place := r.IntN(10); {
			case t.Parent != none:
			case i == hotDivision && n%hotStride == 0 && n/hotStride < s.HotProjectTasks:
				t.Project = div.Projects[hotProjectOfFirst]
			case place < 6 && t.Open() && len(activeProjects) > 0:
				t.Project = activeProjects[r.IntN(len(activeProjects))]
			case place < 6 && !t.Open():
				t.Project = div.Projects[r.IntN(len(div.Projects))]
			case place < 8:
				t.KPI = d.tasksDoneKpi(i, created.Year(), r.IntN(1000))
			}
			if t.Status == statusReview {
				t.Review = true
			}
			d.schedule(&t, r.IntN(1000))
			d.addTask(t)
		}
		if i == hotDivision {
			d.addHotTask(total)
		}
	}
}

func (d *Data) statusOf(n, total int) string {
	s := d.Spec.Shape
	if s.EvenStatuses {
		return laneStatuses[n%len(laneStatuses)]
	}
	switch {
	case float64(n) >= float64(total)*(1-s.OpenShare):
		return openStatuses[n%len(openStatuses)]
	case n%openTailEvery == 0:
		return "todo"
	case n%rejectedEvery == 0:
		return statusRejected
	}
	return statusDone
}

func (d *Data) schedule(t *Task, spread int) {
	t.Due = t.Created.AddDate(0, 0, 3+spread%28).Truncate(dayDuration)
	if t.Open() && !t.Due.Before(d.Spec.Now.AddDate(0, -2, 0)) {
		t.Due = d.Spec.Now.AddDate(0, 0, spread%60-20).Truncate(dayDuration)
	}
	if t.Due.Before(t.Created.Truncate(dayDuration)) {
		t.Due = t.Created.Truncate(dayDuration)
	}
	if t.Status == statusDone {
		t.Completed = t.Created.Add(time.Duration(1+spread%20) * dayDuration)
		if t.Completed.After(d.Spec.Now) {
			t.Completed = d.Spec.Now
		}
	}
}

func (d *Data) tasksDoneKpi(division, year, pick int) int {
	var candidates []int
	for _, k := range d.Divisions[division].KPIs {
		if d.KPIs[k].Year == year && d.KPIs[k].Source == sourceTasksDone {
			candidates = append(candidates, k)
		}
	}
	if len(candidates) == 0 {
		return none
	}
	return candidates[pick%len(candidates)]
}

func (d *Data) addTask(t Task) int {
	n := len(d.Tasks)
	t.ID = d.src.id("task", n, t.Created)
	d.Tasks = append(d.Tasks, t)
	d.Divisions[t.Division].Tasks = append(d.Divisions[t.Division].Tasks, n)
	return n
}

func (d *Data) addHotTask(number int) {
	div := &d.Divisions[hotDivision]
	created := d.Spec.Now.Add(-30 * time.Minute)
	base := Task{Division: hotDivision, Created: created, Project: none, KPI: none, Parent: none, Assignee: d.HotStaff}
	hot := base
	hot.Number, hot.Status, hot.Project = number+1, statusInProgress, div.Projects[hotProjectOfFirst]
	d.schedule(&hot, 25)
	d.HotTask = d.addTask(hot)
	for n := range d.Spec.Shape.Hot {
		sub := base
		sub.Number, sub.Status, sub.Parent = number+2+n, laneStatuses[n%3], d.HotTask
		d.schedule(&sub, 25+n)
		d.addTask(sub)
	}
	for n := range spareTasks {
		spare := hot
		spare.Number, spare.Status, spare.Review, spare.Plain = number+2+d.Spec.Shape.Hot+n, laneStatuses[0], true, true
		d.addTask(spare)
	}
}

func (d *Data) planDocuments() {
	s := d.Spec.Shape
	span := d.Spec.Now.Sub(d.Start)
	for n := range s.KnowledgeItems {
		division := n % len(d.Divisions)
		if s.EvenStatuses && n%2 == 0 {
			division = hotDivision
		}
		created := d.Spec.Now.Add(-span * time.Duration(n+1) / time.Duration(s.KnowledgeItems+1)).Truncate(time.Second)
		members := d.Divisions[division].Members
		doc := Document{ID: d.src.id("knowledge", n, created), Division: division, Author: members[n/len(d.Divisions)%len(members)],
			Created: created, Draft: n%12 == 11, Stored: n < s.StoredDocuments, Large: n > 0 && n <= s.LargeDocuments}
		versions := 1 + n%3
		if n == 0 {
			doc.Author, versions = d.HotStaff, s.Hot
		}
		for v := range versions {
			doc.Versions = append(doc.Versions, d.src.id("version", n*1000+v, created.Add(time.Duration(v)*time.Minute)))
		}
		d.Documents = append(d.Documents, doc)
	}
}

func (d *Data) UsersWith(role string) []int {
	var out []int
	for i, u := range d.Users {
		if u.Role == role {
			out = append(out, i)
		}
	}
	return out
}

func (d *Data) otherThan(user int, division int) int {
	for _, u := range d.Divisions[division].Supervisors {
		if u != user {
			return u
		}
	}
	return slices.IndexFunc(d.Users, func(u User) bool { return u.Role == RoleManager })
}
