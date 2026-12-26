package kpiimport

import (
	"context"
	"errors"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/objectives"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/platform/intconv"
	"github.com/palemo/palemo/v2/api/internal/tasknum"
)

var errStale = apperr.New(apperr.ErrConflict, httpx.CodeConflict, "The data changed during the import; run it again.")

func idStr(id *uuid.UUID) any {
	if id == nil {
		return nil
	}
	return id.String()
}

func numAny(f *float64) any {
	if f == nil {
		return nil
	}
	return *f
}

func strAny(s *string) any {
	if s == nil {
		return nil
	}
	return *s
}

func kpiFields(v kpiVals) audit.Fields {
	f := audit.Fields{
		"name": v.Name, "unit": strAny(v.Unit), "baseline": numAny(v.Baseline), "target": numAny(v.Target),
		"actual_source": v.Source, "direction": v.Direction, "pic_id": idStr(v.PicID),
		"frequency": string(v.Frequency), "aggregation": string(v.Aggregation), "tracking_only": v.TrackingOnly,
	}
	audit.PutText(f, "definition", v.Definition)
	f["pic_ids"] = idStrings(v.PicIDs)
	return f
}

func idStrings(ids []uuid.UUID) []string {
	out := make([]string, 0, len(ids))
	for _, id := range ids {
		out = append(out, id.String())
	}
	return out
}

func writePics(ctx context.Context, qq *q.Queries, tenantID, kpiID uuid.UUID, ids []uuid.UUID) error {
	if _, err := qq.DeleteKpiSecondaryPics(ctx, q.DeleteKpiSecondaryPicsParams{TenantID: tenantID, KpiID: kpiID}); err != nil {
		return err
	}
	if len(ids) < 2 {
		return nil
	}
	_, err := qq.InsertKpiSecondaryPics(ctx, q.InsertKpiSecondaryPicsParams{TenantID: tenantID, KpiID: kpiID, UserIds: ids[1:]})
	return err
}

func (p *planner) apply(ctx context.Context, tx pgx.Tx, actor uuid.UUID) error {
	qq := q.New(tx)
	t, d := p.st.tenantID, p.st.divisionID
	if err := p.applyDivision(ctx, tx, qq); err != nil {
		return err
	}
	for _, op := range p.objectives {
		if err := p.applyObjective(ctx, tx, qq, op, actor); err != nil {
			return err
		}
	}
	touched := map[*objPlan]bool{}
	for _, kp := range p.kpis {
		st := kp.ent.status()
		if st != StatusCreate && st != StatusUpdate {
			continue
		}
		op := kp.obj
		if op.ent.id == nil {
			return errStale
		}
		args := kp.vals
		if st == StatusCreate {
			id, err := qq.ImportCreateKpi(ctx, q.ImportCreateKpiParams{
				TenantID: t, DivisionID: d, ObjectiveID: *op.ent.id, Name: args.Name, Unit: pgText(args.Unit),
				Baseline: pgFloat(args.Baseline), Target: pgFloat(args.Target), ActualSource: args.Source,
				Direction: args.Direction, Weight: args.Weight, PicID: args.PicID,
				CreatedBy: actor, Position: kp.position, Frequency: string(args.Frequency),
				Aggregation: string(args.Aggregation), Definition: pgText(args.Definition), TrackingOnly: args.TrackingOnly,
			})
			if err != nil {
				return err
			}
			if err := writePics(ctx, qq, t, id, args.PicIDs); err != nil {
				return err
			}
			kp.ent.id, kp.ent.created = &id, true
			touched[op] = true
			after := kpiFields(args)
			after["division_id"], after["objective_id"] = d.String(), op.ent.id.String()
			if err := audit.Record(ctx, tx, audit.Event{Action: "kpi.create", EntityType: audit.EntityKPI, EntityID: id, After: after}); err != nil {
				return err
			}
			continue
		}
		if len(kp.ent.changed) == 1 && kp.ent.changed[0] == "weight" {
			continue
		}
		n, err := qq.ImportUpdateKpi(ctx, q.ImportUpdateKpiParams{
			Name: args.Name, Unit: pgText(args.Unit), Baseline: pgFloat(args.Baseline), Target: pgFloat(args.Target),
			ActualSource: args.Source, Direction: args.Direction, PicID: args.PicID,
			Frequency: string(args.Frequency), Aggregation: string(args.Aggregation), Definition: pgText(args.Definition),
			TrackingOnly: args.TrackingOnly, TenantID: t, DivisionID: d, ID: kp.existing.id,
		})
		if err != nil {
			return err
		}
		if n == 0 {
			return errStale
		}
		if err := writePics(ctx, qq, t, kp.existing.id, args.PicIDs); err != nil {
			return err
		}
		touched[op] = true
		before := kpiFields(kp.existing.vals)
		if err := audit.Record(ctx, tx, audit.Event{Action: "kpi.update", EntityType: audit.EntityKPI, EntityID: kp.existing.id,
			Before: before, After: kpiFields(args)}); err != nil {
			return err
		}
	}
	if err := p.applyWeights(ctx, tx, qq, touched); err != nil {
		return err
	}
	if err := p.applyProjects(ctx, tx, qq, actor); err != nil {
		return err
	}
	if err := p.applyTasks(ctx, tx, qq, actor); err != nil {
		return err
	}
	if err := p.applyCheckins(ctx, tx); err != nil {
		return err
	}
	return p.auditSummary(ctx, tx)
}

func (p *planner) applyCheckins(ctx context.Context, tx pgx.Tx) error {
	var items []objectives.CheckinInput
	var plans []*checkinPlan
	for _, cp := range p.checkins {
		st := cp.ent.status()
		if st != StatusCreate && st != StatusUpdate {
			continue
		}
		in := objectives.CheckinInput{KpiID: *cp.kpi.ent.id, PeriodStart: cp.period.Start, Value: cp.value}
		if cp.existing != nil {
			in.Note = cp.existing.note
		}
		items = append(items, in)
		plans = append(plans, cp)
	}
	ws, err := objectives.UpsertKpiCheckinsLockedTx(ctx, tx, p.opts.Year, items, p.today)
	if err != nil {
		return err
	}
	for i, w := range ws {
		plans[i].ent.id, plans[i].ent.created = ptr(w.ID), w.Created
	}
	return nil
}

func (p *planner) visionWrites() bool {
	if p.vision == nil {
		return false
	}
	st := p.vision.ent.status()
	return st == StatusUpdate || st == StatusCreate
}

func (p *planner) applyDivision(ctx context.Context, tx pgx.Tx, qq *q.Queries) error {
	t, d := p.st.tenantID, p.st.divisionID
	before, after := audit.Fields{}, audit.Fields{}
	changed := false
	if p.visionWrites() {
		audit.PutText(before, "vision", p.st.vision)
		audit.PutText(after, "vision", &p.vision.text)
		changed = true
	}
	var msBefore, msAfter []audit.Fields
	for _, m := range p.st.missions {
		f := audit.Fields{"id": m.id.String(), "position": m.position}
		audit.PutText(f, "text", &m.text)
		msBefore = append(msBefore, f)
	}
	missionsChanged := false
	for _, mp := range p.missions {
		switch mp.ent.status() {
		case StatusUpdate:
			n, err := qq.ImportUpdateMissionText(ctx, q.ImportUpdateMissionTextParams{Text: mp.text, TenantID: t, DivisionID: d, ID: mp.existing.id})
			if err != nil {
				return err
			}
			if n == 0 {
				return errStale
			}
			missionsChanged = true
		case StatusCreate:
			id, err := qq.ImportInsertMission(ctx, q.ImportInsertMissionParams{TenantID: t, DivisionID: d, Position: mp.position, Text: mp.text})
			if err != nil {
				return err
			}
			mp.ent.id, mp.ent.created = &id, true
			missionsChanged = true
		}
	}
	if missionsChanged {
		ms, err := qq.ImportListActiveMissions(ctx, q.ImportListActiveMissionsParams{TenantID: t, DivisionID: d})
		if err != nil {
			return err
		}
		for _, m := range ms {
			f := audit.Fields{"id": m.ID.String(), "position": m.Position}
			text := m.Text
			audit.PutText(f, "text", &text)
			msAfter = append(msAfter, f)
		}
		before["missions"], after["missions"] = msBefore, msAfter
		changed = true
	}
	if !changed {
		return nil
	}
	var text *string
	if p.visionWrites() {
		text = &p.vision.text
	} else {
		text = p.st.vision
	}
	v, err := qq.ImportSetDivisionVision(ctx, q.ImportSetDivisionVisionParams{Vision: pgText(text), TenantID: t, ID: d})
	if err != nil {
		return err
	}
	before["version"], after["version"] = v-1, v
	return audit.Record(ctx, tx, audit.Event{Action: "division.update", EntityType: audit.EntityDivision, EntityID: d, Before: before, After: after})
}

func (p *planner) missionIDOf(op *objPlan) (uuid.UUID, error) {
	switch {
	case op.mission != nil && op.mission.ent.id != nil:
		return *op.mission.ent.id, nil
	case op.missionID != nil:
		return *op.missionID, nil
	}
	return uuid.UUID{}, errStale
}

func objFields(name string, desc *string, missionID uuid.UUID) audit.Fields {
	f := audit.Fields{"name": name, "mission_id": missionID.String()}
	audit.PutText(f, "description", desc)
	return f
}

func (p *planner) applyObjective(ctx context.Context, tx pgx.Tx, qq *q.Queries, op *objPlan, actor uuid.UUID) error {
	t, d := p.st.tenantID, p.st.divisionID
	switch op.ent.status() {
	case StatusCreate:
		mid, err := p.missionIDOf(op)
		if err != nil {
			return err
		}
		r, err := qq.ImportCreateObjective(ctx, q.ImportCreateObjectiveParams{
			TenantID: t, DivisionID: d, Year: intconv.SaturateInt16(p.opts.Year), Name: op.name,
			Description: pgText(op.desc), MissionID: mid, CreatedBy: actor,
		})
		if err != nil {
			return err
		}
		op.ent.id, op.ent.created = &r.ID, true
		after := objFields(op.name, op.desc, mid)
		after["division_id"], after["year"] = d.String(), p.opts.Year
		return audit.Record(ctx, tx, audit.Event{Action: "objective.create", EntityType: audit.EntityObjective, EntityID: r.ID, After: after})
	case StatusUpdate:
		mid, err := p.missionIDOf(op)
		if err != nil {
			return err
		}
		o := op.existing
		v, err := qq.ImportUpdateObjective(ctx, q.ImportUpdateObjectiveParams{
			Name: op.name, Description: pgText(op.desc), MissionID: mid, TenantID: t, DivisionID: d, ID: o.id,
		})
		if errors.Is(err, pgx.ErrNoRows) {
			return errStale
		}
		if err != nil {
			return err
		}
		before, after := objFields(o.name, o.desc, o.missionID), objFields(op.name, op.desc, mid)
		before["version"], after["version"] = o.version, v
		return audit.Record(ctx, tx, audit.Event{Action: "objective.update", EntityType: audit.EntityObjective, EntityID: o.id, Before: before, After: after})
	}
	return nil
}

func (p *planner) applyWeights(ctx context.Context, tx pgx.Tx, qq *q.Queries, touched map[*objPlan]bool) error {
	t := p.st.tenantID
	for _, op := range p.objOrderAll() {
		if op.ent.id == nil {
			continue
		}
		bump := touched[op]
		switch {
		case op.weights != nil:
			var ids []uuid.UUID
			var ws []int32
			before, after := map[string]int32{}, map[string]int32{}
			for kp, w := range op.weights {
				if kp.ent.id == nil {
					return errStale
				}
				ids, ws = append(ids, *kp.ent.id), append(ws, w)
				after[kp.ent.id.String()] = w
				if kp.existing != nil {
					before[kp.ent.id.String()] = kp.existing.vals.Weight
				}
			}
			changed := len(before) != len(after)
			for k, w := range after {
				if before[k] != w {
					changed = true
				}
			}
			if !changed {
				break
			}
			if _, err := qq.SetKpiWeights(ctx, q.SetKpiWeightsParams{Ids: ids, Weights: ws, TenantID: t, ObjectiveID: *op.ent.id}); err != nil {
				return err
			}
			if err := audit.Record(ctx, tx, audit.Event{Action: "objective.set_kpi_weights", EntityType: audit.EntityObjective, EntityID: *op.ent.id,
				Before: audit.Fields{"kpi_weights": before}, After: audit.Fields{"kpi_weights": after}}); err != nil {
				return err
			}
			bump = true
		case op.resplit:
			if err := objectives.ResplitWeightsTx(ctx, tx, t, *op.ent.id); err != nil {
				return err
			}
			bump = false
		}
		if bump && op.ent.status() != StatusCreate {
			if _, err := qq.BumpObjectiveVersion(ctx, q.BumpObjectiveVersionParams{TenantID: t, ID: *op.ent.id}); err != nil {
				return err
			}
		}
	}
	return nil
}

func (p *planner) applyProjects(ctx context.Context, tx pgx.Tx, qq *q.Queries, actor uuid.UUID) error {
	start, finish := projectYear(p.opts.Year)
	for _, pp := range p.projects {
		if pp.ent.status() != StatusCreate {
			continue
		}
		if !p.canCreateProjects {
			return apperr.ErrForbidden
		}
		id, err := qq.CreateProject(ctx, q.CreateProjectParams{
			TenantID: p.st.tenantID, DivisionID: p.st.divisionID, Name: pp.name, Description: pgText(pp.desc),
			StartDate: pgDate(start), FinishDate: pgDate(finish), CreatedBy: actor,
		})
		if err != nil {
			return err
		}
		pp.ent.id, pp.ent.created = &id, true
		after := audit.Fields{
			"division_id": p.st.divisionID.String(), "name": pp.name, "description": strAny(pp.desc), "status": "active",
			"start_date": start.Format(time.DateOnly), "finish_date": finish.Format(time.DateOnly), "source": "manual",
		}
		if err := audit.Record(ctx, tx, audit.Event{Action: "project.create", EntityType: audit.EntityProject, EntityID: id, After: after}); err != nil {
			return err
		}
	}
	return nil
}

func (tp *taskPlan) parent() *entity {
	if tp.project != nil {
		return tp.project.ent
	}
	return tp.kpi.ent
}

func (p *planner) applyTasks(ctx context.Context, tx pgx.Tx, qq *q.Queries, actor uuid.UUID) error {
	t, d := p.st.tenantID, p.st.divisionID
	next := map[*entity]int32{}
	creates := 0
	for _, tp := range p.tasks {
		if tp.ent.status() == StatusCreate {
			creates++
		}
	}
	if creates == 0 {
		return nil
	}
	number, err := tasknum.Claim(ctx, qq, t, d, creates)
	if err != nil {
		return err
	}
	for _, tp := range p.tasks {
		if tp.ent.status() != StatusCreate {
			continue
		}
		parent := tp.parent()
		if parent.id == nil {
			return errStale
		}
		pos, ok := next[parent]
		if !ok {
			for _, x := range tp.siblings {
				pos = max(pos, x.position+1)
			}
		}
		next[parent] = pos + 1
		var kpiID, projectID, assignee *uuid.UUID
		if tp.project != nil {
			projectID = parent.id
		} else {
			kpiID = parent.id
		}
		if len(tp.assignees) > 0 {
			assignee = &tp.assignees[0]
		}
		id, err := qq.CreateTask(ctx, q.CreateTaskParams{
			TenantID: t, DivisionID: d, KpiID: kpiID, ProjectID: projectID, Title: tp.title, Description: pgText(tp.desc),
			AssigneeID: assignee, Priority: "normal", Position: pos, CreatedBy: actor, Status: "todo", Number: number,
		})
		if err != nil {
			return err
		}
		if len(tp.assignees) > 1 {
			if _, err := qq.InsertTaskSecondaryAssignees(ctx, q.InsertTaskSecondaryAssigneesParams{TenantID: t, TaskID: id, UserIds: tp.assignees[1:]}); err != nil {
				return err
			}
		}
		tp.ent.id, tp.ent.created = &id, true
		after := audit.Fields{
			"division_id": d.String(), "kpi_id": idStr(kpiID), "project_id": idStr(projectID), "title": tp.title, "number": number,
			"status": "todo", "priority": "normal", "assignee_id": idStr(assignee), "assignee_ids": idStrings(tp.assignees), "start_date": nil, "due_date": nil,
			"position": pos, "version": 1, "review_required": false,
		}
		audit.PutText(after, "description", tp.desc)
		if err := audit.Record(ctx, tx, audit.Event{Action: "task.create", EntityType: audit.EntityTask, EntityID: id, After: after}); err != nil {
			return err
		}
		number++
	}
	return nil
}

func (p *planner) auditSummary(ctx context.Context, tx pgx.Tx) error {
	res := p.result(false, true)
	counts := audit.Fields{}
	for _, c := range res.Summary.Entities {
		counts[string(c.Entity)] = audit.Fields{"create": c.Create, "update": c.Update, "unchanged": c.Unchanged, "skipped": c.Skipped}
	}
	return audit.Record(ctx, tx, audit.Event{
		Action: "division.import_objectives", EntityType: audit.EntityDivision, EntityID: p.st.divisionID,
		After: audit.Fields{"year": p.opts.Year, "monitoring_objective_no": res.MonitoringObjectiveNo, "counts": counts,
			"warning_count": res.Summary.WarningCount},
	})
}
