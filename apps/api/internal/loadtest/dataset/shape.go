package dataset

import "time"

type DivisionShape struct {
	Supervisors int
	Staff       int
	Tasks       int
}

type Shape struct {
	Name     string
	Admins   int
	Managers int

	Divisions []DivisionShape

	SecondDivisionPercent int
	Years                 int

	MissionsPerDivision int
	TeamsPerDivision    int
	LabelsPerDivision   int
	SeriesPerDivision   int
	ObjectivesPerYear   int
	KpisPerObjective    int
	ProjectsPerDivision int

	OpenShare       float64
	EvenStatuses    bool
	SubtaskPercent  int
	ReviewPercent   int
	HotProjectTasks int

	Comments      int
	Notifications int
	AuditEvents   int

	KnowledgeItems  int
	StoredDocuments int
	LargeDocuments  int

	Hot              int
	HotComments      int
	HotNotifications int
}

type Spec struct {
	Seed  string
	Now   time.Time
	Shape Shape
}

func Target() Shape {
	return Shape{
		Name: "target", Admins: 2, Managers: 8,
		Divisions: []DivisionShape{
			{3, 57, 15000}, {1, 44, 9500}, {1, 35, 7500}, {1, 29, 6200}, {1, 25, 5200}, {1, 21, 4500},
			{1, 17, 3600}, {1, 14, 3000}, {1, 11, 2200}, {1, 9, 1500}, {1, 7, 1000}, {1, 7, 800},
		},
		SecondDivisionPercent: 10, Years: 3,
		MissionsPerDivision: 4, TeamsPerDivision: 4, LabelsPerDivision: 12, SeriesPerDivision: 10,
		ObjectivesPerYear: 8, KpisPerObjective: 5, ProjectsPerDivision: 40,
		OpenShare: 0.10, SubtaskPercent: 15, ReviewPercent: 25, HotProjectTasks: 2000,
		Comments: 150_000, Notifications: 200_000, AuditEvents: 1_000_000,
		KnowledgeItems: 5000, StoredDocuments: 200, LargeDocuments: 50,
		Hot: 50, HotComments: 500, HotNotifications: 5000,
	}
}

func Rows(n int) Shape {
	divisions := make([]DivisionShape, n+3)
	for i := range divisions {
		divisions[i] = DivisionShape{Supervisors: 1, Staff: 1, Tasks: 4}
	}
	divisions[0] = DivisionShape{Supervisors: 2, Staff: n, Tasks: 14*n + spareTasks}
	return Shape{
		Name: "rows", Admins: 2, Managers: 2, Divisions: divisions, SecondDivisionPercent: 100, Years: 2,
		MissionsPerDivision: 3, TeamsPerDivision: n, LabelsPerDivision: min(n, 29), SeriesPerDivision: n,
		ObjectivesPerYear: n, KpisPerObjective: 2, ProjectsPerDivision: n,
		OpenShare: 1, EvenStatuses: true, SubtaskPercent: 0, ReviewPercent: 30, HotProjectTasks: n,
		Comments: n, Notifications: 4*n + 12, AuditEvents: 10 * n,
		KnowledgeItems: 3*n + 10, StoredDocuments: 1,
		Hot: n, HotComments: n, HotNotifications: 2*n + 6,
	}
}

func Neighbour() Shape {
	s := Rows(5)
	s.Name = "neighbour"
	return s
}
