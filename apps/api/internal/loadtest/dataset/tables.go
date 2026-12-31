package dataset

import (
	"fmt"
	"iter"
	"slices"
	"strings"
	"time"
	"uuid"

	"github.com/palemo/palemo/api/internal/files"
	"github.com/palemo/palemo/api/internal/knowledge"
)

const (
	hotRowsBase       = 1_000_000_000
	largestListOfPins = 100
	recentOpensKept   = 20
	documentTextLimit = 200_000
	docxMedia         = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
	auditSpreadBatch  = 7
	notifiedDays      = 80
	auditedDays       = 340
)

type Table struct {
	Name    string
	Columns []string
	Rows    iter.Seq[[]any]
}

func table(name, columns string, fill func(emit func(...any))) Table {
	return Table{Name: name, Columns: strings.Fields(columns), Rows: func(yield func([]any) bool) {
		stopped := false
		fill(func(values ...any) {
			if !stopped && !yield(values) {
				stopped = true
			}
		})
	}}
}

func (d *Data) Tables() []Table {
	return []Table{
		d.tenantTable(), d.divisionTable(), d.userTable(), d.memberTable(), d.teamTable(), d.teamMemberTable(), d.missionTable(),
		d.objectiveTable(), d.objectivePeopleTable(), d.kpiTable(), d.kpiPicTable(), d.checkinTable(),
		d.projectTable(), d.columnTable(), d.projectPeopleTable(), d.labelTable(), d.seriesTable(),
		d.taskTable(), d.assigneeTable(), d.reviewerTable(), d.labelLinkTable(), d.reviewTable(),
		d.commentTable(), d.revisionTable(), d.mentionTable(), d.followerTable(),
		d.fileTable(), d.attachmentTable(), d.usageTable(), d.timeTable(), d.placeTable(), d.snoozeTable(),
		d.knowledgeTable(), d.versionTable(), d.documentTable(), d.workingTable(), d.mediaTable(), d.shareTable(),
		d.documentCommentTable(), d.recentTable(), d.pinTable(), d.evidenceTable(), d.feedbackTable(),
		d.scoreTable(), d.scoreKpiTable(), d.scoreProjectTable(), d.notificationTable(), d.auditTable(),
	}
}

func (d *Data) tenantTable() Table {
	return table("tenants", "id name created_at updated_at", func(emit func(...any)) {
		emit(d.Tenant, "Organisasi "+d.Spec.Shape.Name, d.Start, d.Start)
	})
}

func (d *Data) divisionTable() Table {
	return table("divisions", "id tenant_id name vision task_prefix task_counter created_at updated_at", func(emit func(...any)) {
		for _, v := range d.Divisions {
			emit(v.ID, d.Tenant, v.Name, "Visi sintetis", v.Prefix, int64(len(v.Tasks)), d.Start, d.Start)
		}
	})
}

func (d *Data) userTable() Table {
	return table("users", "id tenant_id email display_name tenant_role platform_admin active_division_id created_at updated_at",
		func(emit func(...any)) {
			for i, u := range d.Users {
				var role, division any
				if u.Role == RoleAdmin || u.Role == RoleManager {
					role = u.Role
				} else {
					division = d.Divisions[u.Division].ID
				}
				emit(u.ID, d.Tenant, u.Email, u.Name, role, i == 0, division, d.Start, d.Start)
			}
		})
}

func (d *Data) memberTable() Table {
	return table("division_members", "tenant_id division_id user_id role created_at", func(emit func(...any)) {
		for i, v := range d.Divisions {
			for _, u := range v.Members {
				role := RoleStaff
				if d.Users[u].Role == RoleSupervisor && d.Users[u].Division == i {
					role = RoleSupervisor
				}
				emit(d.Tenant, v.ID, d.Users[u].ID, role, d.Start)
			}
		}
	})
}

func (d *Data) teamTable() Table {
	return table("teams", "id tenant_id division_id name created_at updated_at", func(emit func(...any)) {
		for _, v := range d.Divisions {
			for n, team := range v.Teams {
				emit(team.ID, d.Tenant, v.ID, fmt.Sprintf("Tim %02d", n+1), d.Start, d.Start)
			}
		}
	})
}

func (d *Data) teamMemberTable() Table {
	return table("team_members", "tenant_id team_id user_id division_id created_at", func(emit func(...any)) {
		for _, v := range d.Divisions {
			for _, team := range v.Teams {
				for _, u := range team.Members {
					emit(d.Tenant, team.ID, d.Users[u].ID, v.ID, d.Start)
				}
			}
		}
	})
}

func (d *Data) missionTable() Table {
	return table("division_missions", "id tenant_id division_id position text created_at updated_at", func(emit func(...any)) {
		for _, v := range d.Divisions {
			for n, m := range v.Missions {
				emit(m, d.Tenant, v.ID, n+1, fmt.Sprintf("Misi %d", n+1), d.Start, d.Start)
			}
		}
	})
}

func (d *Data) objectiveTable() Table {
	return table("objectives", "id tenant_id division_id year name created_by mission_id created_at updated_at", func(emit func(...any)) {
		r := d.src.rng("objective names")
		for _, o := range d.Objectives {
			v := d.Divisions[o.Division]
			emit(o.ID, d.Tenant, v.ID, o.Year, fmt.Sprintf("Sasaran %d %s", o.N+1, words(r, 4)), d.Users[v.Supervisors[0]].ID,
				v.Missions[o.N%len(v.Missions)], o.Created, o.Created)
		}
	})
}

func (d *Data) objectivePeopleTable() Table {
	return table("objective_people", "tenant_id objective_id user_id role created_at", func(emit func(...any)) {
		for _, o := range d.Objectives {
			v := d.Divisions[o.Division]
			for n := range min(3, len(v.Members)) {
				emit(d.Tenant, o.ID, d.Users[v.Members[(o.N+n)%len(v.Members)]].ID, "member", o.Created)
			}
		}
		o := d.Objectives[d.KPIs[d.HotKPI].Objective]
		for n, u := range d.Divisions[hotDivision].Members {
			if n >= 3 && n < d.Spec.Shape.Hot {
				emit(d.Tenant, o.ID, d.Users[u].ID, "member", o.Created)
			}
		}
	})
}

func (d *Data) kpiTable() Table {
	return table("kpis", "id tenant_id division_id objective_id name unit baseline target weight pic_id created_by position actual_source created_at updated_at",
		func(emit func(...any)) {
			r := d.src.rng("kpi names")
			perObjective := d.Spec.Shape.KpisPerObjective
			for _, k := range d.KPIs {
				v := d.Divisions[k.Division]
				emit(k.ID, d.Tenant, v.ID, d.Objectives[k.Objective].ID, "Indikator "+words(r, 3), "%", int64(0), int64(100),
					max(1, 100/perObjective), d.Users[k.PIC].ID, d.Users[v.Supervisors[0]].ID, k.N, k.Source, k.Created, k.Created)
			}
		})
}

func (d *Data) kpiPicTable() Table {
	return table("kpi_pics", "tenant_id kpi_id user_id is_primary position created_at", func(emit func(...any)) {
		hot := d.KPIs[d.HotKPI]
		position := 1
		for _, u := range d.Divisions[hot.Division].Members {
			if u != hot.PIC && position < min(maxKpiPics, d.Spec.Shape.Hot) {
				emit(d.Tenant, hot.ID, d.Users[u].ID, false, position, hot.Created)
				position++
			}
		}
	})
}

func (d *Data) checkinID(kpi, month int) uuid.UUID {
	return d.src.id("checkin", kpi*100+month, time.Date(d.KPIs[kpi].Year, time.Month(month+1), 1, 3, 0, 0, 0, time.UTC))
}

func (d *Data) checkinTable() Table {
	return table("kpi_checkins", "id tenant_id kpi_id period_start value note created_by updated_by created_at updated_at", func(emit func(...any)) {
		for i, k := range d.KPIs {
			if k.Source != sourceCheckins {
				continue
			}
			for month := 1; month <= 12; month++ {
				ended := time.Date(k.Year, time.Month(month+1), 1, 3, 0, 0, 0, time.UTC)
				late := i != d.HotKPI && (i+month)%10 == 0
				if ended.After(d.Spec.Now) || late {
					continue
				}
				emit(d.checkinID(i, month), d.Tenant, k.ID, time.Date(k.Year, time.Month(month), 1, 0, 0, 0, 0, time.UTC),
					int64((i*7+month*5)%12), "Catatan realisasi", d.Users[k.PIC].ID, d.Users[k.PIC].ID, ended, ended)
			}
		}
	})
}

func (d *Data) projectTable() Table {
	return table("projects", "id tenant_id division_id name description status start_date finish_date completed_at created_by created_at updated_at finish_date_set_on",
		func(emit func(...any)) {
			r := d.src.rng("project names")
			for _, p := range d.Projects {
				status, completed := "active", any(nil)
				if !p.Active {
					status, completed = "completed", p.Finish
				}
				v := d.Divisions[p.Division]
				emit(p.ID, d.Tenant, v.ID, fmt.Sprintf("Proyek %02d %s", p.N+1, words(r, 3)), words(r, 30), status, p.Start, p.Finish, completed,
					d.Users[v.Supervisors[0]].ID, p.Start, p.Start, p.Start)
			}
		})
}

func (d *Data) columnTable() Table {
	return table("project_board_columns", "id tenant_id project_id name category position created_by created_at updated_at", func(emit func(...any)) {
		categories := []string{"todo", statusInProgress, statusReview, statusDone}
		for _, p := range d.Projects {
			for n, c := range p.Columns {
				emit(c, d.Tenant, p.ID, fmt.Sprintf("Kolom %d", n+1), categories[min(n*len(categories)/len(p.Columns), len(categories)-1)], n,
					d.Users[p.PIC].ID, p.Start, p.Start)
			}
		}
	})
}

func (d *Data) projectPeopleTable() Table {
	return table("project_people", "tenant_id project_id user_id role is_pic created_at", func(emit func(...any)) {
		for _, p := range d.Projects {
			members := d.Divisions[p.Division].Members
			for n, u := range members {
				hot := p.Division == hotDivision && p.N == hotProjectOfFirst
				if hot || u == p.PIC || (n+p.N)%3 == 0 {
					emit(d.Tenant, p.ID, d.Users[u].ID, "member", u == p.PIC, p.Start)
				}
			}
		}
	})
}

func (d *Data) labelTable() Table {
	colors := []string{"gray", "blue", "green", "yellow", "orange", "red"}
	return table("task_labels", "id tenant_id division_id name color created_by created_at updated_at", func(emit func(...any)) {
		for _, v := range d.Divisions {
			for n, l := range v.Labels {
				emit(l, d.Tenant, v.ID, fmt.Sprintf("Label %02d", n+1), colors[n%len(colors)], d.Users[v.Supervisors[0]].ID, d.Start, d.Start)
			}
		}
	})
}

func (d *Data) seriesTable() Table {
	return table("recurring_series", "id tenant_id division_id project_id title assignee_ids frequency weekdays start_date created_by created_at updated_at",
		func(emit func(...any)) {
			for i, v := range d.Divisions {
				for n, s := range v.Series {
					assignees := []uuid.UUID{}
					for k := range min(1+n%3, len(v.Members)) {
						assignees = append(assignees, d.Users[v.Members[(n+k)%len(v.Members)]].ID)
					}
					var project any
					if i == hotDivision && n%2 == 0 {
						project = d.Projects[v.Projects[hotProjectOfFirst]].ID
					}
					emit(s, d.Tenant, v.ID, project, fmt.Sprintf("Tugas rutin %02d", n+1), assignees, "weekly", []int16{1},
						d.Spec.Now.Truncate(dayDuration), d.Users[v.Supervisors[0]].ID, d.Start, d.Start)
				}
			}
		})
}

func (d *Data) taskTable() Table {
	return table("tasks", "id tenant_id division_id kpi_id project_id title description assignee_id status priority start_date due_date completed_at created_by created_at updated_at board_rank number parent_task_id review_required attachment_count",
		func(emit func(...any)) {
			r := d.src.rng("task text")
			for i, t := range d.Tasks {
				var kpi, project, parent, completed, description any
				if t.KPI != none {
					kpi = d.KPIs[t.KPI].ID
				}
				if t.Project != none {
					project = d.Projects[t.Project].ID
				}
				if t.Parent != none {
					parent = d.Tasks[t.Parent].ID
				}
				if t.Status == statusDone {
					completed = t.Completed
				}
				if i%4 != 0 {
					description = words(r, 10+r.IntN(50))
				}
				attachments := 0
				if i == d.HotTask {
					attachments = d.Spec.Shape.Hot
				}
				updated := t.Created.Add(dayDuration)
				if updated.After(d.Spec.Now) {
					updated = d.Spec.Now
				}
				emit(t.ID, d.Tenant, d.Divisions[t.Division].ID, kpi, project, title(r, 200), description, d.Users[t.Assignee].ID, t.Status,
					priorities[i%len(priorities)], t.Created.Truncate(dayDuration), t.Due, completed, d.Users[t.Assignee].ID, t.Created, updated,
					fmt.Sprintf("V%08dV", i), int64(t.Number), parent, t.Review, attachments)
			}
		})
}

func (d *Data) assigneeTable() Table {
	return table("task_assignees", "tenant_id task_id user_id is_primary position created_at", func(emit func(...any)) {
		for i, t := range d.Tasks {
			extra := 0
			switch {
			case i == d.HotTask:
				extra = min(maxTaskAssignees, d.Spec.Shape.Hot) - 1
			case i%5 == 0 && !t.Plain:
				extra = 1
			}
			position := 1
			for _, u := range d.Divisions[t.Division].Members {
				if position <= extra && u != t.Assignee {
					emit(d.Tenant, t.ID, d.Users[u].ID, false, position, t.Created)
					position++
				}
			}
		}
	})
}

func (d *Data) reviewerTable() Table {
	return table("task_reviewers", "tenant_id task_id user_id position created_at", func(emit func(...any)) {
		for i, t := range d.Tasks {
			if i == d.HotTask {
				for n, u := range d.Divisions[t.Division].Members[:min(maxTaskReviewers, d.Spec.Shape.Hot)] {
					emit(d.Tenant, t.ID, d.Users[u].ID, n, t.Created)
				}
			} else if t.Plain || t.Review && i%3 == 0 {
				emit(d.Tenant, t.ID, d.Users[d.otherThan(t.Assignee, t.Division)].ID, 0, t.Created)
			}
		}
	})
}

func (d *Data) labelLinkTable() Table {
	return table("task_label_links", "tenant_id task_id label_id created_by created_at", func(emit func(...any)) {
		for i, t := range d.Tasks {
			labels := d.Divisions[t.Division].Labels
			count := i % 3
			if i == d.HotTask {
				count = min(20, d.Spec.Shape.Hot)
			}
			if t.Plain {
				count = 1
			}
			for n := range min(count, len(labels)) {
				emit(d.Tenant, t.ID, labels[(i+n)%len(labels)], d.Users[t.Assignee].ID, t.Created)
			}
		}
	})
}

func (d *Data) reviewID(task int) uuid.UUID {
	return d.src.id("review", task, d.Tasks[task].Created.Add(time.Hour))
}

func (d *Data) reviewTable() Table {
	return table("reviews", "id tenant_id task_id submission_no assignee_id submitted_by submitted_at reviewer_pool status notes decided_by decided_at created_at division_id",
		func(emit func(...any)) {
			for i, t := range d.Tasks {
				if !t.Review || t.Open() && t.Status != statusReview {
					continue
				}
				submitted := t.Created.Add(time.Hour)
				assignee, division := d.Users[t.Assignee].ID, d.Divisions[t.Division].ID
				decider := d.Users[d.otherThan(t.Assignee, t.Division)].ID
				submission := 1
				if i%10 == 0 {
					emit(d.src.id("earlier review", i, t.Created), d.Tenant, t.ID, submission, assignee, assignee, t.Created, "supervisors",
						"revision_requested", "Perbaiki lampiran", decider, submitted, t.Created, division)
					submission++
				}
				status, decidedBy, decidedAt, notes := "pending", any(nil), any(nil), any(nil)
				switch t.Status {
				case statusDone:
					status, decidedBy, decidedAt = "approved", decider, submitted.Add(time.Hour)
				case statusRejected:
					status, decidedBy, decidedAt, notes = "rejected", decider, submitted.Add(time.Hour), "Tidak diperlukan"
				}
				emit(d.reviewID(i), d.Tenant, t.ID, submission, assignee, assignee, submitted, "supervisors", status, notes, decidedBy, decidedAt,
					submitted, division)
			}
		})
}

type taskComment struct {
	id     uuid.UUID
	task   int
	author int
	at     time.Time
	edited bool
}

func (d *Data) comments() iter.Seq2[int, taskComment] {
	s := d.Spec.Shape
	return func(yield func(int, taskComment) bool) {
		n := 0
		for k := range s.HotComments {
			members := d.Divisions[hotDivision].Members
			at := d.Tasks[d.HotTask].Created.Add(time.Duration(k) * time.Second)
			if !yield(n, taskComment{id: d.src.id("comment", n, at), task: d.HotTask, author: members[k%len(members)], at: at, edited: k == 0}) {
				return
			}
			n++
		}
		r := d.src.rng("comments")
		for range s.Comments - s.HotComments {
			i := r.IntN(len(d.Tasks))
			at := d.Tasks[i].Created.Add(time.Duration(r.IntN(10*secondsInDay)) * time.Second)
			if at.After(d.Spec.Now) {
				at = d.Spec.Now
			}
			members := d.Divisions[d.Tasks[i].Division].Members
			if !yield(n, taskComment{id: d.src.id("comment", n, at), task: i, author: members[r.IntN(len(members))], at: at}) {
				return
			}
			n++
		}
	}
}

func (d *Data) commentTable() Table {
	return table("task_comments", "id tenant_id task_id author_id body created_at updated_at edited_at", func(emit func(...any)) {
		r := d.src.rng("comment text")
		for _, c := range d.comments() {
			var edited any
			if c.edited {
				edited = c.at
			}
			emit(c.id, d.Tenant, d.Tasks[c.task].ID, d.Users[c.author].ID, words(r, 4+r.IntN(30)), c.at, c.at, edited)
		}
	})
}

func (d *Data) revisionTable() Table {
	return table("task_comment_revisions", "tenant_id comment_id body edited_by created_at", func(emit func(...any)) {
		for _, c := range d.comments() {
			if c.edited {
				for n := range d.Spec.Shape.Hot {
					emit(d.Tenant, c.id, fmt.Sprintf("Isi sebelumnya %d", n), d.Users[c.author].ID, c.at.Add(time.Duration(n)*time.Second))
				}
			}
		}
	})
}

func (d *Data) mentionTable() Table {
	return table("task_comment_mentions", "tenant_id comment_id user_id created_at", func(emit func(...any)) {
		for n, c := range d.comments() {
			if members := d.Divisions[d.Tasks[c.task].Division].Members; n%8 == 0 || c.task == d.HotTask {
				emit(d.Tenant, c.id, d.Users[members[(n+1)%len(members)]].ID, c.at)
			}
		}
	})
}

func (d *Data) followerTable() Table {
	return table("task_followers", "tenant_id task_id user_id reason created_at", func(emit func(...any)) {
		hot := d.Tasks[d.HotTask]
		for n, u := range d.Divisions[hot.Division].Members {
			if n >= maxTaskAssignees && u != hot.Assignee {
				emit(d.Tenant, hot.ID, d.Users[u].ID, "manual", hot.Created)
			}
		}
	})
}

func (d *Data) fileID(kind string, n int) uuid.UUID {
	return d.src.id(kind, n, d.Tasks[d.HotTask].Created)
}

func (d *Data) fileTable() Table {
	return table("stored_files", "id tenant_id purpose object_key media_type size_bytes sha256 display_name status created_by created_at scanned_at",
		func(emit func(...any)) {
			at, by := d.Tasks[d.HotTask].Created, d.Users[d.HotStaff].ID
			for _, purpose := range []string{"task_attachment", "kpi_evidence"} {
				for n := range d.Spec.Shape.Hot {
					id := d.fileID(purpose, n)
					emit(id, d.Tenant, purpose, files.ObjectKey(d.Tenant, id), "image/png", int64(len(picture)), pictureSum[:],
						fmt.Sprintf("Berkas %d.png", n+1), "available", by, at, at)
				}
			}
		})
}

func (d *Data) attachmentTable() Table {
	return table("task_attachments", "id tenant_id task_id created_by created_at", func(emit func(...any)) {
		hot := d.Tasks[d.HotTask]
		for n := range d.Spec.Shape.Hot {
			emit(d.fileID("task_attachment", n), d.Tenant, hot.ID, d.Users[d.HotStaff].ID, hot.Created.Add(time.Duration(n)*time.Second))
		}
	})
}

func (d *Data) usageTable() Table {
	return table("tenant_file_usage", "tenant_id used_bytes file_count updated_at", func(emit func(...any)) {
		count := 2 * d.Spec.Shape.Hot
		emit(d.Tenant, int64(count*len(picture)), count, d.Start)
	})
}

func (d *Data) hotOpenTasks(limit int) []int {
	var out []int
	tasks := d.Divisions[hotDivision].Tasks
	for n := len(tasks) - 1; n >= 0 && len(out) < limit; n-- {
		if t := d.Tasks[tasks[n]]; !t.Plain && t.Open() && t.Assignee == d.HotStaff && t.Parent == none {
			out = append(out, tasks[n])
		}
	}
	return out
}

func (d *Data) timeTable() Table {
	return table("time_entries", "id tenant_id user_id task_id started_at ended_at created_at", func(emit func(...any)) {
		entry := func(n, user, task int, start time.Time) {
			emit(d.src.id("time", n, start), d.Tenant, d.Users[user].ID, d.Tasks[task].ID, start, start.Add(45*time.Minute), start)
		}
		for i, t := range d.Tasks {
			if i%6 == 0 && t.Created.Before(d.Spec.Now.AddDate(0, 0, -1)) {
				entry(i, t.Assignee, i, t.Created.Add(time.Hour))
			}
		}
		for n := range d.Spec.Shape.Hot {
			entry(hotRowsBase+n, d.HotStaff, d.HotTask, d.Spec.Now.Add(-time.Duration(n+2)*time.Hour))
		}
		start := d.Spec.Now.Add(-time.Minute)
		emit(d.src.id("time", 2*hotRowsBase, start), d.Tenant, d.Users[d.HotStaff].ID, d.Tasks[d.HotTask].ID, start, nil, start)
	})
}

func (d *Data) placeTable() Table {
	return table("my_task_places", "tenant_id user_id task_id task_group position updated_at", func(emit func(...any)) {
		for n, t := range d.hotOpenTasks(d.Spec.Shape.Hot) {
			emit(d.Tenant, d.Users[d.HotStaff].ID, d.Tasks[t].ID, []string{"today", "next_week", "later"}[n%3], float64(n), d.Spec.Now)
		}
	})
}

func (d *Data) snoozeTable() Table {
	return table("task_snoozes", "tenant_id division_id user_id task_id until created_at", func(emit func(...any)) {
		for _, t := range d.hotOpenTasks(d.Spec.Shape.Hot) {
			emit(d.Tenant, d.Divisions[hotDivision].ID, d.Users[d.HotStaff].ID, d.Tasks[t].ID, d.Spec.Now.AddDate(0, 0, 7), d.Spec.Now)
		}
	})
}

func (d *Data) knowledgeTable() Table {
	kinds := []string{"sop", "guide", "reference", "note"}
	return table("knowledge_items", "id tenant_id division_id author_id kind title document_text status published_at open_comment_count created_at updated_at",
		func(emit func(...any)) {
			r := d.src.rng("knowledge titles")
			for i, doc := range d.Documents {
				status, published := "published", any(doc.Created)
				if doc.Draft {
					status, published = "draft", nil
				}
				comments := 0
				if i == 0 {
					comments = d.Spec.Shape.Hot
				}
				emit(doc.ID, d.Tenant, d.Divisions[doc.Division].ID, d.Users[doc.Author].ID, kinds[i%len(kinds)], "Dokumen "+title(r, 180),
					d.documentText(i), status, published, comments, doc.Created, doc.Created)
			}
		})
}

func (d *Data) versionTable() Table {
	return table("knowledge_document_versions", "id tenant_id item_id number object_key size_bytes sha256 document_text created_by created_at name comment_group_ids original_version_id original_media_type original_size_bytes original_sha256 conversion_losses",
		func(emit func(...any)) {
			for i, doc := range d.Documents {
				body := d.documentBody(i)
				for v, id := range doc.Versions {
					text := ""
					if v == len(doc.Versions)-1 {
						text = d.documentText(i)
					}
					var name, original, media, size, sum, losses any
					if i == 0 {
						name = fmt.Sprintf("Versi %d", v+1)
						if v == 0 {
							original, media, size, sum, losses = id, docxMedia, int64(len(wordFile)), wordFileSum[:], "[]"
						}
					}
					emit(id, d.Tenant, doc.ID, v+1, knowledge.ObjectKey(d.Tenant, doc.ID, id), body.size, body.sum, text, d.Users[doc.Author].ID,
						doc.Created.Add(time.Duration(v)*time.Minute), name, body.groups, original, media, size, sum, losses)
				}
			}
		})
}

func (d *Data) documentTable() Table {
	return table("knowledge_documents", "tenant_id item_id updated_by created_at updated_at current_version_id", func(emit func(...any)) {
		for _, doc := range d.Documents {
			emit(d.Tenant, doc.ID, d.Users[doc.Author].ID, doc.Created, doc.Created, doc.Versions[len(doc.Versions)-1])
		}
	})
}

func (d *Data) workingID() uuid.UUID { return d.src.id("working", 0, d.Spec.Now) }

func (d *Data) workingTable() Table {
	return table("knowledge_document_working", "tenant_id item_id id object_key size_bytes sha256 document_text started_at updated_by updated_at comment_group_ids",
		func(emit func(...any)) {
			doc, body := d.Documents[0], d.documentBody(0)
			emit(d.Tenant, doc.ID, d.workingID(), knowledge.WorkingKey(d.Tenant, doc.ID, d.workingID()), body.size, body.sum, d.documentText(0),
				d.Spec.Now, d.Users[doc.Author].ID, d.Spec.Now, body.groups)
		})
}

func (d *Data) mediaID() uuid.UUID { return d.src.id("media", 0, d.Documents[0].Created) }

func (d *Data) mediaTable() Table {
	return table("knowledge_document_media", "id tenant_id item_id name object_key media_type size_bytes sha256 created_by created_at", func(emit func(...any)) {
		doc := d.Documents[0]
		emit(d.mediaID(), d.Tenant, doc.ID, pictureName, knowledge.MediaKey(d.Tenant, doc.ID, d.mediaID()), "image/png", int64(len(picture)),
			pictureSum[:], d.Users[doc.Author].ID, doc.Created)
	})
}

func (d *Data) shareTable() Table {
	return table("knowledge_shares", "tenant_id item_id division_id team_id created_at", func(emit func(...any)) {
		for i, doc := range d.Documents {
			other := (doc.Division + 1 + i%7) % len(d.Divisions)
			switch {
			case i == 0:
				for n, v := range d.Divisions {
					if n != doc.Division && n < d.Spec.Shape.Hot {
						emit(d.Tenant, doc.ID, v.ID, nil, doc.Created)
					}
				}
				for _, team := range d.Divisions[hotDivision].Teams {
					emit(d.Tenant, doc.ID, nil, team.ID, doc.Created)
				}
			case i%8 == 1:
				emit(d.Tenant, doc.ID, nil, d.Divisions[hotDivision].Teams[0].ID, doc.Created)
			case i%4 == 0 && other != doc.Division:
				emit(d.Tenant, doc.ID, d.Divisions[other].ID, nil, doc.Created)
			case i%4 == 1:
				teams := d.Divisions[other].Teams
				emit(d.Tenant, doc.ID, nil, teams[i%len(teams)].ID, doc.Created)
			}
		}
	})
}

func (d *Data) documentCommentTable() Table {
	return table("knowledge_document_comments", "id tenant_id item_id parent_id group_id anchor_text author_id body created_at", func(emit func(...any)) {
		doc := d.Documents[0]
		members := d.Divisions[doc.Division].Members
		for n := range d.Spec.Shape.Hot {
			at := doc.Created.Add(time.Duration(n) * time.Second)
			id := d.src.id("thread", n, at)
			emit(id, d.Tenant, doc.ID, nil, groupName(n), "bagian", d.Users[members[n%len(members)]].ID, "Komentar dokumen", at)
			for reply := range 2 {
				emit(d.src.id("reply", n*10+reply, at), d.Tenant, doc.ID, id, nil, nil, d.Users[members[(n+reply)%len(members)]].ID, "Balasan", at)
			}
		}
	})
}

func (d *Data) recentTable() Table {
	return table("knowledge_recent_opens", "tenant_id user_id item_id opened_at", func(emit func(...any)) {
		for i, u := range d.Users {
			opened := 0
			for n, doc := range d.Documents {
				if opened < recentOpensKept && !doc.Draft && doc.Division == max(u.Division, 0) {
					emit(d.Tenant, u.ID, doc.ID, d.Spec.Now.Add(-time.Duration(i+n)*time.Minute))
					opened++
				}
			}
		}
	})
}

func (d *Data) pinTable() Table {
	return table("work_pins", "tenant_id division_id user_id item_type item_id position created_at", func(emit func(...any)) {
		for i, u := range d.Users {
			if u.Division == none {
				continue
			}
			div, count := d.Divisions[u.Division], 4
			if i == d.HotStaff {
				count = min(d.Spec.Shape.Hot, largestListOfPins)
			}
			for n := range count {
				kind, item := "task", d.Tasks[div.Tasks[(i+n)%len(div.Tasks)]].ID
				if n < len(div.Projects) && n%2 == 1 {
					kind, item = "project", d.Projects[div.Projects[n]].ID
				}
				emit(d.Tenant, div.ID, u.ID, kind, item, float64(n), d.Start)
			}
		}
	})
}

func (d *Data) evidenceID(n int) uuid.UUID { return d.src.id("evidence", n, d.Spec.Now) }

func (d *Data) evidenceTable() Table {
	return table("kpi_checkin_evidence", "id tenant_id kpi_id checkin_id kind file_id url title knowledge_id created_by created_at", func(emit func(...any)) {
		kpi, checkin, by := d.KPIs[d.HotKPI].ID, d.hotCheckin(), d.Users[d.HotStaff].ID
		for n := range d.Spec.Shape.Hot {
			switch n % 3 {
			case 0:
				emit(d.evidenceID(n), d.Tenant, kpi, checkin, "file", d.fileID("kpi_evidence", n), nil, nil, nil, by, d.Spec.Now)
			case 1:
				emit(d.evidenceID(n), d.Tenant, kpi, checkin, "url", nil, "https://load.test/bukti", "Bukti", nil, by, d.Spec.Now)
			default:
				emit(d.evidenceID(n), d.Tenant, kpi, checkin, "knowledge", nil, nil, nil, d.Documents[n%len(d.Documents)].ID, by, d.Spec.Now)
			}
		}
	})
}

func (d *Data) hotCheckin() uuid.UUID { return d.checkinID(d.HotKPI, 9) }

func (d *Data) feedbackTable() Table {
	return table("kpi_checkin_feedback", "tenant_id kpi_id checkin_id kind note created_by created_at", func(emit func(...any)) {
		for n := range d.Spec.Shape.Hot {
			emit(d.Tenant, d.KPIs[d.HotKPI].ID, d.hotCheckin(), "note", fmt.Sprintf("Umpan balik %d", n+1),
				d.Users[d.Divisions[hotDivision].Supervisors[0]].ID, d.Spec.Now.Add(time.Duration(n)*time.Second))
		}
	})
}

func (d *Data) lockedScores() iter.Seq2[int, uuid.UUID] {
	return func(yield func(int, uuid.UUID) bool) {
		for i, u := range d.Users {
			if u.Division != none && i%2 == d.HotStaff%2 && !yield(i, d.src.id("score", i, time.Date(d.ScoreYear, 1, 5, 0, 0, 0, 0, time.UTC))) {
				return
			}
		}
	}
}

func (d *Data) scoreTable() Table {
	return table("personal_scores", "id tenant_id user_id year kpi_average project_points calculated_score final_score missing_periods set_by set_at",
		func(emit func(...any)) {
			for u, id := range d.lockedScores() {
				emit(id, d.Tenant, d.Users[u].ID, d.ScoreYear-1, 80.0, 10.0, 90.0, 90.0, 0, d.Users[d.UsersWith(RoleManager)[0]].ID, d.Start)
			}
		})
}

func (d *Data) scoreKpiTable() Table {
	return table("personal_score_kpis", "tenant_id score_id kpi_id division_id division_name objective_name name actual achievement counted missing_periods",
		func(emit func(...any)) {
			owned := map[int][]int{}
			for i, k := range d.KPIs {
				if k.Year == d.ScoreYear-1 {
					owned[k.PIC] = append(owned[k.PIC], i)
				}
			}
			for u, id := range d.lockedScores() {
				for _, k := range owned[u] {
					v := d.Divisions[d.KPIs[k].Division]
					emit(d.Tenant, id, d.KPIs[k].ID, v.ID, v.Name, "Sasaran", "Indikator", 80.0, 80.0, 80.0, 0)
				}
			}
		})
}

func (d *Data) scoreProjectTable() Table {
	return table("personal_score_projects", "tenant_id score_id project_id division_id division_name name due_date completed_on on_time", func(emit func(...any)) {
		led := map[int][]Project{}
		for _, p := range d.Projects {
			if !p.Active {
				led[p.PIC] = append(led[p.PIC], p)
			}
		}
		for u, id := range d.lockedScores() {
			for _, p := range led[u] {
				v := d.Divisions[p.Division]
				emit(d.Tenant, id, p.ID, v.ID, v.Name, "Proyek", p.Finish, p.Finish, true)
			}
		}
	})
}

func (d *Data) notificationTable() Table {
	kinds := []string{"task_assigned", "comment_added", "due_today", "mentioned", "due_tomorrow", "review_requested"}
	return table("notifications", "id tenant_id recipient_id kind task_id source_id actor_id division_id created_at read_at archived_at", func(emit func(...any)) {
		r := d.src.rng("notifications")
		s := d.Spec.Shape
		recent := []int{d.HotTask}
		for _, i := range slices.Backward(d.Divisions[hotDivision].Tasks) {
			if i != d.HotTask && !d.Tasks[i].Plain {
				recent = append(recent, i)
			}
		}
		for n := range s.Notifications {
			i := r.IntN(len(d.Tasks))
			recipient := d.Tasks[i].Assignee
			if n < s.HotNotifications {
				i, recipient = recent[n%len(recent)], d.HotStaff
			}
			t := d.Tasks[i]
			age := time.Duration(r.IntN(notifiedDays*secondsInDay)) * time.Second
			if n < s.HotNotifications {
				age = time.Duration(notifiedDays*secondsInDay*n/s.HotNotifications*n/s.HotNotifications) * time.Second
			}
			at := d.Spec.Now.Add(-age)
			var actor, read, archived any
			if kinds[n%len(kinds)] != "due_today" && kinds[n%len(kinds)] != "due_tomorrow" {
				actor = d.Users[d.otherThan(recipient, t.Division)].ID
			}
			if age > 5*dayDuration {
				read = at.Add(time.Hour)
				if n%2 == 0 {
					archived = at.Add(2 * time.Hour)
				}
			}
			emit(d.src.id("notification", n, at), d.Tenant, d.Users[recipient].ID, kinds[n%len(kinds)], t.ID, d.src.id("notification source", n, at), actor,
				d.Divisions[t.Division].ID, at, read, archived)
		}
	})
}

func (d *Data) auditID(n int) uuid.UUID { return d.src.id("audit", hotRowsBase+n, d.Spec.Now) }

func (d *Data) auditTable() Table {
	return table("audit_events", "id tenant_id actor_id action entity_type entity_id request_id before after created_at", func(emit func(...any)) {
		r := d.src.rng("audit")
		s := d.Spec.Shape
		const before, after = `{"status":"todo","version":1}`, `{"status":"in_progress","version":2}`
		written := 0
		event := func(id uuid.UUID, actor uuid.UUID, entity string, target uuid.UUID, at time.Time) {
			emit(id, d.Tenant, actor, entity+".update", entity, target, id.String(), before, after, at)
			written++
		}
		hotEntities := []struct {
			entity string
			id     uuid.UUID
		}{
			{"task", d.Tasks[d.HotTask].ID}, {"project", d.Projects[d.Divisions[hotDivision].Projects[hotProjectOfFirst]].ID},
			{"kpi", d.KPIs[d.HotKPI].ID}, {"objective", d.Objectives[d.KPIs[d.HotKPI].Objective].ID},
			{"division", d.Divisions[hotDivision].ID}, {"knowledge_item", d.Documents[0].ID},
		}
		for k, target := range hotEntities {
			for n := range s.Hot {
				at := d.Spec.Now.Add(-time.Duration(n) * time.Second)
				members := d.Divisions[hotDivision].Members
				event(d.auditID(k*1000+n), d.Users[members[n%len(members)]].ID, target.entity, target.id, at)
			}
		}
		background := s.AuditEvents - written
		oldest := d.Spec.Now.AddDate(0, 0, -auditedDays)
		if oldest.Before(d.Start) {
			oldest = d.Start
		}
		for n := range max(0, background) {
			i := r.IntN(len(d.Tasks))
			at := oldest.Add(time.Duration(float64(d.Spec.Now.Sub(oldest)) * float64(n) / float64(background)))
			entity, id := "task", d.Tasks[i].ID
			switch n % auditSpreadBatch {
			case 0:
				entity, id = "project", d.Projects[i%len(d.Projects)].ID
			case 1:
				entity, id = "knowledge_item", d.Documents[i%len(d.Documents)].ID
			case 2:
				entity, id = "kpi", d.KPIs[i%len(d.KPIs)].ID
			}
			event(d.src.id("audit", n, at), d.Users[d.Tasks[i].Assignee].ID, entity, id, at)
		}
	})
}
