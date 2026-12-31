package dataset

import (
	"fmt"
	"uuid"
)

type Refs struct {
	Division     uuid.UUID
	Mission      uuid.UUID
	Team         uuid.UUID
	Label        uuid.UUID
	Series       uuid.UUID
	Objective    uuid.UUID
	KPI          uuid.UUID
	OpenKPI      uuid.UUID
	OpenGoal     uuid.UUID
	Checkin      uuid.UUID
	EvidenceFile uuid.UUID
	Project      uuid.UUID
	Task         uuid.UUID
	TaskKey      string
	Comment      uuid.UUID
	Attachment   uuid.UUID
	Review       uuid.UUID
	Knowledge    uuid.UUID
	Version      uuid.UUID
	MediaName    string
	AuditEvent   uuid.UUID
	ClosedTask   uuid.UUID

	CommentAuthor int
	CommentETag   string

	KnowledgeETag string
	Passage       string
	SpareTasks    []uuid.UUID
	OpenGoalKPIs  []uuid.UUID
}

func (d *Data) Refs() Refs {
	div := d.Divisions[hotDivision]
	r := Refs{
		Division: div.ID, Mission: div.Missions[0], Team: div.Teams[0].ID, Label: div.Labels[0], Series: div.Series[0],
		Objective: d.Objectives[d.KPIs[d.HotKPI].Objective].ID, KPI: d.KPIs[d.HotKPI].ID,
		OpenKPI: d.KPIs[d.OpenKPI].ID, OpenGoal: d.Objectives[d.KPIs[d.OpenKPI].Objective].ID, Checkin: d.hotCheckin(), EvidenceFile: d.evidenceID(0),
		Project: d.Projects[div.Projects[hotProjectOfFirst]].ID, Task: d.Tasks[d.HotTask].ID,
		TaskKey:    fmt.Sprintf("%s-%d", div.Prefix, d.Tasks[d.HotTask].Number),
		Attachment: d.fileID("task_attachment", 0), Knowledge: d.Documents[0].ID, Version: d.Documents[0].Versions[0], MediaName: pictureName,
		AuditEvent: d.auditID(0), KnowledgeETag: `"1"`, Passage: d.passage(),
	}
	for _, k := range d.KPIs {
		if k.Objective == d.KPIs[d.OpenKPI].Objective {
			r.OpenGoalKPIs = append(r.OpenGoalKPIs, k.ID)
		}
	}
	for _, c := range d.comments() {
		r.Comment, r.CommentAuthor, r.CommentETag = c.id, c.author, `"1"`
		break
	}
	for n := len(div.Tasks) - 1; n >= 0; n-- {
		i := div.Tasks[n]
		t := d.Tasks[i]
		switch {
		case r.Review == uuid.Nil() && t.Status == statusReview && t.Assignee != div.Supervisors[0]:
			r.Review = d.reviewID(i)
		case r.ClosedTask == uuid.Nil() && t.Status == statusDone && !t.Review && t.Project == none && t.KPI == none && t.Completed.Before(d.Spec.Now.AddDate(0, 0, -1)):
			r.ClosedTask = t.ID
		case t.Plain:
			r.SpareTasks = append(r.SpareTasks, t.ID)
		}
	}
	return r
}
