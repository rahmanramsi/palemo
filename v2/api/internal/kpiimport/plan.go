package kpiimport

import (
	"math"
	"slices"
	"strconv"
	"strings"
	"time"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/kpiperiod"
	"github.com/palemo/palemo/v2/api/internal/objectives"
	"github.com/palemo/palemo/v2/api/internal/org"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/intconv"
	"github.com/palemo/palemo/v2/api/internal/progress"
)

const (
	maxNameLen       = 200
	maxObjectiveDesc = 4000
	maxVisionLen     = 5000
	maxDefinitionLen = 1000
	maxUnitLen       = 50
	maxTasksPerCell  = 100
	maxIssueMessage  = 500
	maxIssueValue    = 200
	maxProjectDesc   = 4000
	maxTaskDesc      = 10000
)

type entity struct {
	kind            Entity
	key             string
	name            string
	id              *uuid.UUID
	parentKey       *string
	changed         []string
	prev            *string
	errors          int
	created         bool
	fillsEmptyValue bool
	skipped         bool
}

func (e *entity) status() Status {
	switch {
	case e.errors > 0:
		return StatusError
	case e.skipped:
		return StatusSkipped
	case e.id == nil, e.created, e.fillsEmptyValue:
		return StatusCreate
	case len(e.changed) > 0:
		return StatusUpdate
	}
	return StatusUnchanged
}

func (e *entity) change(field string) {
	if !slices.Contains(e.changed, field) {
		e.changed = append(e.changed, field)
	}
}

type rowRef struct {
	sheet  string
	row    int
	ent    *entity
	issues []Issue
}

type visionPlan struct {
	ent  *entity
	text string
}

type missionPlan struct {
	ent      *entity
	existing *missionState
	text     string
	title    string
	position int32
}

type objPlan struct {
	ent       *entity
	existing  *objState
	name      string
	desc      *string
	missionID *uuid.UUID
	mission   *missionPlan
	filePos   int
	kpis      []*kpiPlan
	nextPos   int32
	resplit   bool
	weights   map[*kpiPlan]int32
}

type kpiPlan struct {
	ent        *entity
	existing   *kpiState
	obj        *objPlan
	vals       kpiVals
	position   int32
	detailRow  *rowRef
	mainRow    *rowRef
	fileWeight *int32
	fileActual *float64
	actualCol  string
	source     string
	hasValues  bool
	checkins   []*checkinPlan
	fieldErr   map[string]bool

	fileDefinition *string
	measure        string
	notes          []string
	baselineCol    string
	targetCol      string
	replacedUnit   *string
}

type projectPlan struct {
	ent      *entity
	existing *projectState
	name     string
	desc     *string
}

type taskPlan struct {
	ent       *entity
	kpi       *kpiPlan
	project   *projectPlan
	siblings  []taskState
	title     string
	desc      *string
	assignees []uuid.UUID
}

type checkinPlan struct {
	ent      *entity
	kpi      *kpiPlan
	period   kpiperiod.Period
	value    float64
	existing *checkinState
}

type planner struct {
	st    *state
	fm    *fileModel
	opts  Options
	today time.Time

	rows       []*rowRef
	fileIssues []Issue

	vision        *visionPlan
	missions      []*missionPlan
	missionByNo   map[int]*missionPlan
	objectives    []*objPlan
	objOrder      []*objPlan
	objByNorm     map[string]*objPlan
	objByState    map[*objState]*objPlan
	kpis          []*kpiPlan
	kpiByKey      map[string]*kpiPlan
	kpiByState    map[*kpiState]*kpiPlan
	detailPlans   []*kpiPlan
	tasks         []*taskPlan
	checkins      []*checkinPlan
	monitoring    *objPlan
	monitorUsed   bool
	detailNorm    []string
	detailObjNorm []string
	detailTokens  []map[string]bool
	detailKey     []string
	detailCode    []string
	detailCore    []map[string]bool

	objByCode         map[string]*objPlan
	projects          []*projectPlan
	projectByNorm     map[string]*projectPlan
	canCreateProjects bool
}

func (p *planner) detailIndex() {
	if p.detailNorm != nil {
		return
	}
	n := len(p.fm.kpis)
	p.detailNorm, p.detailObjNorm, p.detailTokens = make([]string, n), make([]string, n), make([]map[string]bool, n)
	p.detailKey, p.detailCode, p.detailCore = make([]string, n), make([]string, n), make([]map[string]bool, n)
	for i, k := range p.fm.kpis {
		if k.project {
			continue
		}
		p.detailKey[i], p.detailCode[i], p.detailCore[i] = norm(stripNumber(k.name)), codeOf(k.name), significant(tokens(k.name))
		p.detailNorm[i], p.detailObjNorm[i], p.detailTokens[i] = norm(k.name), norm(k.obj), tokens(k.name)
	}
}

func ptr[T any](v T) *T { return &v }

func newPlanner(st *state, fm *fileModel, opts Options, today time.Time) *planner {
	return &planner{
		st: st, fm: fm, opts: opts, today: today,
		missionByNo: map[int]*missionPlan{}, objByNorm: map[string]*objPlan{}, objByState: map[*objState]*objPlan{},
		kpiByKey: map[string]*kpiPlan{}, kpiByState: map[*kpiState]*kpiPlan{},
		objByCode: map[string]*objPlan{}, projectByNorm: map[string]*projectPlan{},
	}
}

func (p *planner) newRow(sheetName string, row int, e *entity) *rowRef {
	r := &rowRef{sheet: sheetName, row: row, ent: e}
	p.rows = append(p.rows, r)
	return r
}

func (r *rowRef) issue(sev Severity, code IssueCode, col, field, msg string) {
	if sev == SeverityError {
		r.ent.errors++
	}
	is := Issue{Severity: sev, Code: code, Message: cut(msg, maxIssueMessage)}
	s := r.sheet
	is.Sheet = &s
	row := intconv.SaturateInt32(r.row)
	is.Row = &row
	if col != "" {
		is.Column = &col
	}
	if field != "" {
		is.Field = &field
	}
	r.issues = append(r.issues, is)
}

func (r *rowRef) issueAbout(sev Severity, code IssueCode, col, field, value, msg string) {
	r.issue(sev, code, col, field, msg)
	if value != "" {
		r.issues[len(r.issues)-1].Value = ptr(cut(value, maxIssueValue))
	}
}

func cut(s string, n int) string {
	if runes(s) <= n {
		return s
	}
	return string([]rune(s)[:n])
}

func (p *planner) year() string { return strconv.Itoa(p.opts.Year) }

func (p *planner) build() {
	p.planObjectiveTable()
	p.projectNames()
	p.planKPITables()
}

func (p *planner) planObjectiveTable() {
	fm := p.fm
	p.fileIssues = append(p.fileIssues, fm.issues...)
	if fm.hasVM || fm.hasDetail || fm.hasMain {
		for _, s := range []struct {
			ok   bool
			name string
		}{{fm.hasVM, SheetObjectives}, {fm.hasDetail, SheetKPIDetail}, {fm.hasMain, SheetKPIMain}} {
			if !s.ok {
				p.fileWarnAbout(codeSheetMissing, s.name, "", s.name, `Sheet "`+s.name+`" not found; its data is not imported.`)
			}
		}
	}
	if fm.fileYear != nil && int(*fm.fileYear) != p.opts.Year {
		p.fileWarnAbout(codeYearMismatch, SheetKPIMain, "year", strconv.Itoa(int(*fm.fileYear)),
			"The file says year "+strconv.Itoa(int(*fm.fileYear))+"; importing into "+p.year()+".")
	}
	if d := fm.division; d != "" && norm(d) != norm(p.st.divName) {
		p.fileWarnAbout(CodeDivisionMismatch, SheetObjectives, "", d,
			`The file is for division "`+cut(d, 100)+`"; importing into "`+cut(p.st.divName, 100)+`".`)
	}
	for _, name := range fm.ignored {
		p.fileWarnAbout(codeSheetIgnored, name, "", name,
			`Sheet "`+name+`" is not imported because the file has a sheet "`+SheetKPIDetail+`".`)
	}
	p.planVision()
	p.planMissions()
	p.planObjectives()
}

func (p *planner) planKPITables() {
	p.planDetail()
	p.planMain()
	p.finalizeKPIs()
}

func (p *planner) fileWarn(code IssueCode, sheetName, field, msg string) {
	is := Issue{Severity: SeverityWarning, Code: code, Message: msg}
	if sheetName != "" {
		is.Sheet = ptr(sheetName)
	}
	if field != "" {
		is.Field = ptr(field)
	}
	p.fileIssues = append(p.fileIssues, is)
}

func (p *planner) fileWarnAbout(code IssueCode, sheetName, field, value, msg string) {
	p.fileWarn(code, sheetName, field, msg)
	p.fileIssues[len(p.fileIssues)-1].Value = ptr(cut(value, maxIssueValue))
}

func (p *planner) planVision() {
	v := p.fm.vision
	if v == nil || v.text == "" {
		return
	}
	e := &entity{kind: EntityVision, key: "vision", name: v.text, id: ptr(p.st.divisionID)}
	r := p.newRow(SheetObjectives, v.row, e)
	if runes(v.text) > maxVisionLen {
		r.issueAbout(SeverityError, codeVisionTooLong, "B", "vision", strconv.Itoa(maxVisionLen), "At most 5000 characters.")
	}
	switch {
	case p.st.vision == nil || *p.st.vision == "":
		e.fillsEmptyValue = true
		e.change("vision")
	case *p.st.vision != v.text:
		e.change("vision")
		e.prev = ptr(*p.st.vision)
	}
	p.vision = &visionPlan{ent: e, text: v.text}
}

func (p *planner) planMissions() {
	if len(p.fm.missions) == 0 {
		return
	}
	used := map[uuid.UUID]bool{}
	plans := make([]*missionPlan, len(p.fm.missions))
	rows := make([]*rowRef, len(p.fm.missions))
	for i, fmis := range p.fm.missions {
		e := &entity{kind: EntityMission, key: "mission:" + strconv.Itoa(fmis.no), name: fmis.text}
		r := p.newRow(SheetObjectives, fmis.row, e)
		rows[i] = r
		mp := &missionPlan{ent: e, text: fmis.text, title: fmis.title}
		plans[i] = mp
		switch {
		case fmis.text == "":
			r.issue(SeverityError, codeMissionEmpty, "B", "missions", "Mission text is required.")
		case runes(fmis.text) > org.MaxMissionLen:
			r.issueAbout(SeverityError, codeMissionTooLong, "B", "missions", strconv.Itoa(org.MaxMissionLen), "At most 1000 characters (title and statement).")
		}
		if _, dup := p.missionByNo[fmis.no]; dup {
			r.issueAbout(SeverityError, codeMissionNumberDuplicate, "A", "missions", strconv.Itoa(fmis.no), "Mission number "+strconv.Itoa(fmis.no)+" appears twice.")
			continue
		}
		p.missionByNo[fmis.no] = mp
		p.missions = append(p.missions, mp)
	}
	for _, mp := range p.missions {
		for i := range p.st.missions {
			m := &p.st.missions[i]
			if !used[m.id] && norm(m.text) == norm(mp.text) {
				mp.existing, used[m.id] = m, true
				break
			}
		}
	}
	for _, mp := range p.missions {
		if mp.existing != nil {
			continue
		}
		ft, fs := splitMission(mp.text)
		ft, fs = norm(ft), norm(fs)
		var hit *missionState
		n := 0
		for i := range p.st.missions {
			m := &p.st.missions[i]
			if used[m.id] {
				continue
			}
			st, ss := splitMission(m.text)
			if (ft != "" && norm(st) == ft) || (fs != "" && norm(ss) == fs) {
				hit = m
				n++
			}
		}
		if n == 1 {
			mp.existing, used[hit.id] = hit, true
		}
	}
	for no, mp := range p.missionByNo {
		if mp.existing != nil {
			continue
		}
		for i := range p.st.missions {
			m := &p.st.missions[i]
			if !used[m.id] && int(m.position) == no {
				mp.existing, used[m.id] = m, true
				break
			}
		}
	}
	next := int32(0)
	for _, m := range p.st.missions {
		next = max(next, m.position)
	}
	active := len(p.st.missions)
	for i, mp := range plans {
		if p.missionByNo[p.fm.missions[i].no] != mp {
			continue
		}
		if mp.existing != nil {
			mp.ent.id = ptr(mp.existing.id)
			if mp.existing.text != mp.text {
				mp.ent.change("text")
				mp.ent.prev = ptr(mp.existing.text)
			}
			continue
		}
		active++
		if active > org.MaxMissions {
			rows[i].issueAbout(SeverityError, codeMissionLimitReached, "A", "missions", strconv.Itoa(org.MaxMissions), "A division has at most 20 active missions.")
			continue
		}
		next++
		mp.position = next
	}
}

func (p *planner) objPlanFor(o *objState) *objPlan {
	if op, ok := p.objByState[o]; ok {
		return op
	}
	op := &objPlan{existing: o, name: o.name, desc: o.desc, missionID: ptr(o.missionID),
		ent: &entity{kind: EntityObjective, key: "objective:" + p.year() + ":" + o.name, name: o.name, id: ptr(o.id)}}
	op.nextPos = nextKPIPos(o)
	p.objByState[o] = op
	return op
}

func nextKPIPos(o *objState) int32 {
	n := int32(0)
	for _, k := range o.kpis {
		n = max(n, k.position+1)
	}
	return n
}

func (p *planner) resolveMission(ref string) (*missionPlan, *uuid.UUID, bool) {
	if g := missionRef.FindStringSubmatch(ref); g != nil {
		no, _ := strconv.Atoi(g[1])
		if mp, ok := p.missionByNo[no]; ok {
			return mp, nil, true
		}
		for _, m := range p.st.missions {
			if int(m.position) == no {
				return nil, ptr(m.id), true
			}
		}
		return nil, nil, false
	}
	n := norm(ref)
	for _, mp := range p.missions {
		if norm(mp.text) == n || norm(mp.title) == n {
			return mp, nil, true
		}
	}
	for _, m := range p.st.missions {
		if norm(m.text) == n || strings.HasPrefix(norm(m.text), n+":") {
			return nil, ptr(m.id), true
		}
	}
	return nil, nil, false
}

func (p *planner) planObjectives() {
	claimed := map[*objState]bool{}
	for _, fo := range p.fm.objectives {
		key := "objective:" + p.year() + ":" + fo.name
		e := &entity{kind: EntityObjective, key: key, name: fo.name}
		r := p.newRow(SheetObjectives, fo.row, e)
		col := func(k string) string {
			if j, ok := fo.cols[k]; ok {
				return colName(j)
			}
			return ""
		}
		op := &objPlan{ent: e, name: fo.name, filePos: fo.pos}
		if fo.name == "" {
			r.issue(SeverityError, codeObjectiveEmpty, col("name"), "name", "Objective name is required.")
		} else if runes(fo.name) > maxNameLen {
			r.issueAbout(SeverityError, codeObjectiveNameTooLong, col("name"), "name", strconv.Itoa(maxNameLen), "At most 200 characters.")
		}
		if _, dup := p.objByNorm[norm(fo.name)]; dup {
			r.issue(SeverityError, codeObjectiveDuplicate, col("name"), "name", "The objective appears twice.")
			continue
		}
		for _, o := range p.st.objectives {
			if !claimed[o] && (norm(o.name) == norm(fo.name) || norm(o.name) == norm(fo.rawName)) {
				claimed[o] = true
				op.existing = o
				break
			}
		}
		if op.existing != nil {
			o := op.existing
			e.id = ptr(o.id)
			op.desc, op.missionID, op.nextPos = o.desc, ptr(o.missionID), nextKPIPos(o)
			p.objByState[o] = op
			if o.name != fo.name {
				e.change("name")
				e.prev = ptr(o.name)
			}
		}
		if fo.desc != "" {
			if runes(fo.desc) > maxObjectiveDesc {
				r.issueAbout(SeverityError, codeObjectiveStatementTooLong, col("desc"), "description", strconv.Itoa(maxObjectiveDesc), "At most 4000 characters.")
			}
			if op.desc == nil || *op.desc != fo.desc {
				op.desc = ptr(fo.desc)
				if op.existing != nil {
					e.change("description")
				}
			}
		}
		switch {
		case fo.missionRef != "":
			mp, id, ok := p.resolveMission(fo.missionRef)
			switch {
			case !ok:
				r.issueAbout(SeverityError, codeUnknownMission, col("mission"), "mission_id", fo.missionRef, `Unknown mission "`+cut(fo.missionRef, 100)+`".`)
			case mp != nil:
				op.mission = mp
				e.parentKey = ptr(mp.ent.key)
				if mp.existing == nil || op.existing == nil || mp.existing.id != op.existing.missionID {
					op.missionID = nil
					if mp.existing != nil {
						op.missionID = ptr(mp.existing.id)
					}
					if op.existing != nil {
						e.change("mission_id")
					}
				}
			default:
				if op.existing == nil || *id != op.existing.missionID {
					op.missionID = id
					if op.existing != nil {
						e.change("mission_id")
					}
				}
				for _, m := range p.st.missions {
					if m.id == *id {
						e.parentKey = ptr("mission:" + strconv.Itoa(int(m.position)))
					}
				}
			}
		case op.existing == nil:
			p.defaultMission(op, r, fo, col("name"))
		}
		p.objectives = append(p.objectives, op)
		p.objOrder = append(p.objOrder, op)
		p.objByNorm[norm(fo.name)] = op
	}
	for _, o := range p.st.objectives {
		op := p.objPlanFor(o)
		for _, k := range []string{norm(o.name), norm(stripNumber(o.name))} {
			if _, ok := p.objByNorm[k]; !ok {
				p.objByNorm[k] = op
			}
		}
	}
	p.indexObjectiveCodes()
}

func (p *planner) indexObjectiveCodes() {
	add := func(name string, op *objPlan) {
		code := codeOf(name)
		if code == "" {
			return
		}
		if other, taken := p.objByCode[code]; taken && other != op {
			p.objByCode[code] = nil
			return
		}
		p.objByCode[code] = op
	}
	for _, op := range p.objectives {
		add(op.name, op)
	}
	for _, o := range p.st.objectives {
		op := p.objByState[o]
		if _, inFile := p.objByCode[codeOf(o.name)]; !inFile || op.existing == o && slices.Contains(p.objectives, op) {
			add(o.name, op)
		}
	}
}

func (p *planner) findObjective(fk *fileKPI) (op *objPlan, byCode bool) {
	if fk.obj == "" {
		return nil, false
	}
	if op := p.objByNorm[norm(fk.obj)]; op != nil {
		return op, false
	}
	if code := codeOf(fk.obj); code != "" {
		op := p.objByCode[code]
		return op, op != nil
	}
	return nil, false
}

func missionLabel(no int, text string) string {
	title, _ := splitMission(text)
	return "Misi " + strconv.Itoa(no) + ": " + title
}

func (p *planner) defaultMission(op *objPlan, r *rowRef, fo fileObjective, col string) {
	wanted := numberOf(fo.rawName)
	if wanted == 0 {
		wanted = fo.pos
	}
	label := ""
	switch {
	case len(p.missions) > 0:
		mp := p.missions[0]
		if hit := p.missionByNo[wanted]; hit != nil && len(p.missions) > 1 {
			mp = hit
		}
		op.mission = mp
		op.ent.parentKey = ptr(mp.ent.key)
		if mp.existing != nil {
			op.missionID = ptr(mp.existing.id)
		}
		for no, other := range p.missionByNo {
			if other == mp {
				label = missionLabel(no, mp.text)
			}
		}
	case len(p.st.missions) > 0:
		m := p.st.missions[0]
		for _, other := range p.st.missions {
			if int(other.position) == wanted {
				m = other
			}
		}
		op.missionID = ptr(m.id)
		op.ent.parentKey = ptr("mission:" + strconv.Itoa(int(m.position)))
		label = missionLabel(int(m.position), m.text)
	default:
		r.issue(SeverityError, codeMissionMissing, col, "mission_id", "The file and the division have no mission; a new objective needs one.")
		return
	}
	r.issueAbout(SeverityWarning, codeMissionDefaulted, col, "mission_id", label,
		`The file names no mission for this objective; "`+cut(label, maxIssueValue)+`" is used.`)
}

func (p *planner) projectNames() map[string]bool {
	names := map[string]bool{}
	for i := range p.fm.kpis {
		fk := &p.fm.kpis[i]
		if fk.obj != "" {
			op, _ := p.findObjective(fk)
			if op != nil || fk.name == "" || !fk.onlyNames() {
				continue
			}
			fk.activities = []fileActivity{{row: fk.row, text: fk.name}}
			fk.taskCell = colKPI
			fk.name = fk.obj
		}
		fk.project = true
		names[norm(fk.name)] = true
	}
	return names
}

func (p *planner) planProject(fk *fileKPI, col func(string) string) {
	nameCol := colKPI
	if fk.taskCell == colKPI {
		nameCol = colObjective
	}
	e := &entity{kind: EntityProject, key: "project:" + p.year() + ":" + fk.name, name: fk.name}
	r := p.newRow(fk.sheet, fk.row, e)
	if first := p.projectByNorm[norm(fk.name)]; first != nil {
		if first.ent.skipped {
			e.skipped = true
			return
		}
		r.issue(SeverityError, codeProjectDuplicate, col(nameCol), "name", "The project appears twice.")
		return
	}
	pp := &projectPlan{ent: e, name: fk.name}
	p.projectByNorm[norm(fk.name)] = pp
	p.projects = append(p.projects, pp)
	if existing := p.st.projects[norm(fk.name)]; existing != nil {
		pp.existing = existing
		e.id = ptr(existing.id)
	} else {
		p.planNewProject(pp, r, fk, col, nameCol)
	}
	p.planActivities(r, &taskPlan{project: pp}, fk, col)
}

func (p *planner) planNewProject(pp *projectPlan, r *rowRef, fk *fileKPI, col func(string) string, nameCol string) {
	if !p.canCreateProjects {
		pp.ent.skipped = true
		r.issue(SeverityWarning, codeProjectNotAllowed, "", "", "You may not create projects in this division; the project and its tasks are skipped.")
		return
	}
	if runes(fk.name) > maxNameLen {
		r.issueAbout(SeverityError, codeProjectNameTooLong, col(nameCol), "name", strconv.Itoa(maxNameLen), "At most 200 characters.")
	}
	desc := joinLines(trim(fk.c[colDefinition].raw), measureNote(trim(fk.c[colMeasure].raw)))
	if runes(desc) > maxProjectDesc {
		r.issueAbout(SeverityError, codeProjectDescriptionTooLong, col(colDefinition), "description", strconv.Itoa(maxProjectDesc), "At most 4000 characters.")
	}
	if desc != "" {
		pp.desc = &desc
	}
	if pic := trim(fk.c[colPIC].raw); pic != "" {
		r.issueAbout(SeverityWarning, codePICNotImported, col(colPIC), "people", pic, "The people of a project are not imported.")
	}
}

func measureNote(measure string) string {
	if measure == "" {
		return ""
	}
	return "Cara ukur: " + measure
}

func joinLines(parts ...string) string {
	return strings.Join(slices.DeleteFunc(parts, func(s string) bool { return s == "" }), "\n")
}

func newKPIPlan(obj *objPlan, existing *kpiState, name string) *kpiPlan {
	kp := &kpiPlan{obj: obj, existing: existing, fieldErr: map[string]bool{}}
	if existing != nil {
		kp.vals = existing.vals
		kp.position = existing.position
	} else {
		kp.vals = kpiVals{Name: name, Direction: directionHigher, Source: sourceCheckins, Weight: 100,
			Frequency: kpiperiod.DefaultFrequency}
	}
	return kp
}

func (p *planner) kpiKey(obj *objPlan, name string) string {
	return "kpi:" + obj.name + "/" + name
}

func (p *planner) findExisting(obj *objPlan, name string) *kpiState {
	if obj.existing == nil {
		return nil
	}
	for _, k := range obj.existing.kpis {
		if norm(k.vals.Name) == norm(name) {
			return k
		}
	}
	return nil
}

func (p *planner) registerKPI(kp *kpiPlan, key string) {
	kp.ent = &entity{kind: EntityKPI, key: key, name: kp.vals.Name, parentKey: ptr(kp.obj.ent.key)}
	if kp.existing != nil {
		kp.ent.id = ptr(kp.existing.id)
		p.kpiByState[kp.existing] = kp
	}
	p.kpiByKey[norm(key)] = kp
	p.kpis = append(p.kpis, kp)
	kp.obj.kpis = append(kp.obj.kpis, kp)
}

func (p *planner) planDetail() {
	p.detailPlans = make([]*kpiPlan, len(p.fm.kpis))
	hints := p.unitHints()
	for i := range p.fm.kpis {
		fk := &p.fm.kpis[i]
		col := func(k string) string {
			if j, ok := fk.cols[k]; ok {
				return colName(j)
			}
			return ""
		}
		if fk.project {
			p.planProject(fk, col)
			continue
		}
		obj, byCode := p.findObjective(fk)
		objName := fk.obj
		if obj != nil {
			objName = obj.name
		}
		key := "kpi:" + objName + "/" + fk.name
		if _, dup := p.kpiByKey[norm(key)]; dup && fk.name != "" && obj != nil {
			e := &entity{kind: EntityKPI, key: key, name: fk.name}
			p.newRow(fk.sheet, fk.row, e).issue(SeverityError, codeKPIDuplicate, col(colKPI), "name", "The KPI appears twice in this objective.")
			continue
		}
		if obj == nil {
			e := &entity{kind: EntityKPI, key: key, name: fk.name}
			p.newRow(fk.sheet, fk.row, e).issueAbout(SeverityError, codeUnknownObjective, col(colObjective), "objective_id", fk.obj,
				`Objective "`+cut(fk.obj, 100)+`" is neither in the objective table nor in the division's `+p.year()+` objectives.`)
			continue
		}
		if !slices.Contains(p.objOrder, obj) {
			p.objOrder = append(p.objOrder, obj)
		}
		kp := newKPIPlan(obj, p.findExisting(obj, fk.name), fk.name)
		if kp.existing != nil && p.kpiByState[kp.existing] != nil {
			kp.existing = nil
		}
		kp.vals.Name = fk.name
		p.registerKPI(kp, key)
		r := p.newRow(fk.sheet, fk.row, kp.ent)
		kp.detailRow = r
		p.detailPlans[i] = kp
		if byCode {
			r.issueAbout(SeverityWarning, codeObjectiveByCode, col(colObjective), "objective_id", obj.name,
				`Matched to objective "`+cut(obj.name, maxIssueValue)+`" by its code.`)
		}
		if fk.name == "" {
			kp.fieldErr["name"] = true
			r.issue(SeverityError, codeKPIEmpty, col(colKPI), "name", "KPI name is required.")
		} else if runes(fk.name) > maxNameLen {
			kp.fieldErr["name"] = true
			r.issueAbout(SeverityError, codeKPINameTooLong, col(colKPI), "name", strconv.Itoa(maxNameLen), "At most 200 characters.")
		}
		p.applyCells(kp, r, fk.c, col, hints[i], false)
		p.planActivities(r, &taskPlan{kpi: kp}, fk, col)
	}
}

func (p *planner) planActivities(r *rowRef, parent *taskPlan, fk *fileKPI, col func(string) string) {
	activities := splitActivities(fk.activities)
	if len(activities) > maxTasksPerCell {
		r.issueAbout(SeverityError, codeTooManyActivities, col(fk.taskCell), "tasks", strconv.Itoa(maxTasksPerCell), "At most 100 key activities per KPI or project.")
		activities = activities[:maxTasksPerCell]
	}
	for _, a := range activities {
		task := *parent
		p.planTask(&task, a, fk.sheet, col(fk.taskCell))
	}
}

func (p *planner) planTask(tp *taskPlan, a fileActivity, sheetName, col string) {
	title, shortened := activityTitle(a.text)
	tp.title = title
	parentKey, prefix, skipped := "", "", false
	if tp.project != nil {
		parentKey, prefix, skipped = tp.project.ent.key, tp.project.name, tp.project.ent.skipped
		if tp.project.existing != nil {
			tp.siblings = tp.project.existing.tasks
		}
	} else {
		parentKey, prefix = tp.kpi.ent.key, tp.kpi.obj.name+"/"+tp.kpi.vals.Name
		if tp.kpi.existing != nil {
			tp.siblings = tp.kpi.existing.tasks
		}
	}
	tp.ent = &entity{kind: EntityTask, key: "task:" + prefix + "/" + title, name: title, parentKey: &parentKey, skipped: skipped}
	r := p.newRow(sheetName, a.row, tp.ent)
	p.tasks = append(p.tasks, tp)
	if skipped {
		return
	}
	for _, t := range tp.siblings {
		if norm(t.title) == norm(title) {
			tp.ent.id = ptr(t.id)
			return
		}
	}
	if tp.project != nil && tp.project.existing != nil && tp.project.existing.closed {
		tp.ent.skipped = true
		r.issue(SeverityWarning, codeProjectClosed, col, "project_id", "The project is closed; the task is skipped.")
		return
	}
	if shortened {
		tp.desc = ptr(a.text)
		if runes(a.text) > maxTaskDesc {
			r.issueAbout(SeverityError, codeTaskTooLong, col, "tasks", strconv.Itoa(maxTaskDesc), "A key activity has at most 10000 characters.")
		}
	}
	if a.pic != "" {
		ids, rest := p.matchPeople(a.pic)
		tp.assignees = ids
		warnUnmatchedPeople(r, rest, colName(a.picCol), "assignee_ids")
	}
}

func warnUnmatchedPeople(r *rowRef, rest unmatchedPeople, col, field string) {
	if rest.tooMany {
		r.issueAbout(SeverityWarning, codePICTooMany, col, field, strconv.Itoa(maxImportPics), "The cell names more than 10 people; no PIC is set.")
	}
	if names := strings.Join(rest.unknown, ", "); names != "" {
		r.issueAbout(SeverityWarning, codePICNotFound, col, field, names,
			`No active member of the division matches "`+cut(names, 100)+`"; that PIC is not set.`)
	}
	if names := strings.Join(rest.ambiguous, ", "); names != "" {
		r.issueAbout(SeverityWarning, codePICAmbiguous, col, field, names,
			`Several active members of the division match "`+cut(names, 100)+`"; that PIC is not set.`)
	}
}

func statesPercentTarget(c map[string]cell, unitHint *string) bool {
	v, kind, ok := parseNumber(c[colTarget])
	switch {
	case !ok:
		return false
	case kind != numPlain:
		return true
	case v <= 0 || v > 1 || v == 1 && unitHint != nil:
		return false
	}
	return textStatesPercent(c[colDefinition].raw, v*100)
}

func (p *planner) applyCells(kp *kpiPlan, r *rowRef, c map[string]cell, col func(string) string, unitHint *string, fromMain bool) {
	get := func(k string) (cell, bool) {
		v, ok := c[k]
		return v, ok && !v.blank()
	}
	fail := func(field string, code IssueCode, colKey, value, msg string) {
		kp.fieldErr[field] = true
		r.issueAbout(SeverityError, code, col(colKey), field, value, msg)
	}
	if v, ok := get(colUnit); ok {
		u := trim(v.raw)
		if runes(u) > maxUnitLen {
			fail("unit", codeUnitTooLong, colUnit, strconv.Itoa(maxUnitLen), "At most 50 characters.")
		} else {
			kp.vals.Unit = &u
		}
	} else if percent := statesPercentTarget(c, unitHint); kp.existing == nil && kp.vals.Unit == nil {
		switch {
		case percent:
			kp.vals.Unit = ptr("%")
		case unitHint != nil:
			kp.vals.Unit = unitHint
		default:
			for _, k := range []string{colTarget, colBaseline, colActual} {
				if v, ok := get(k); ok {
					if _, kind, ok := parseNumber(v); ok && kind != numPlain {
						kp.vals.Unit = ptr("%")
						break
					}
				}
			}
		}
	}
	pct := kp.vals.Unit != nil && kpiperiod.IsPercentUnit(*kp.vals.Unit)
	if _, given := get(colUnit); !given && pct && unitHint != nil && !kpiperiod.IsPercentUnit(*unitHint) && statesPercentTarget(c, unitHint) {
		kp.replacedUnit = unitHint
		r.issueAbout(SeverityWarning, codeUnitFromPercent, col(colTarget), "unit", *unitHint,
			`The target is a percentage, so the unit is % instead of "`+*unitHint+`".`)
	}
	number := func(k, field string) (*float64, bool) {
		v, ok := get(k)
		if !ok {
			return nil, false
		}
		f, kind, ok := parseNumber(v)
		if !ok {
			code, msg := numberProblem(v)
			fail(field, code, k, trim(v.raw), msg)
			return nil, false
		}
		out, scaled := inUnit(f, kind, pct)
		if scaled {
			r.issueAbout(SeverityWarning, codePercentScaled, col(k), field, strconv.FormatFloat(out, 'f', -1, 64), strconv.FormatFloat(f, 'f', -1, 64)+" was read as "+strconv.FormatFloat(out, 'f', -1, 64)+"%.")
		}
		return &out, true
	}
	if v, ok := get(colDefinition); ok {
		d := trim(v.raw)
		if runes(d) > maxDefinitionLen {
			fail("definition", codeDefinitionTooLong, colDefinition, strconv.Itoa(maxDefinitionLen), "At most 1000 characters.")
		} else {
			kp.vals.Definition, kp.fileDefinition = &d, &d
		}
	}
	if v, ok := get(colMeasure); ok {
		kp.measure = trim(v.raw)
	}
	kp.baselineCol, kp.targetCol = col(colBaseline), col(colTarget)
	if _, present := c[colTarget]; present {
		if t, ok := number(colTarget, "target"); ok {
			kp.vals.Target = t
		} else if c[colTarget].blank() {
			kp.vals.Target = nil
		}
	}
	if v, ok := get(colDirection); ok {
		if d, ok := parseDirection(v.raw); ok {
			kp.vals.Direction = d
		} else {
			fail("direction", codeDirectionInvalid, colDirection, trim(v.raw), `Arah must be "Min" or "Maks".`)
		}
	}
	if b, ok := number(colBaseline, "baseline"); ok {
		kp.vals.Baseline = b
	}
	if a, ok := number(colActual, "actual"); ok {
		kp.fileActual, kp.actualCol = a, col(colActual)
	}
	if v, ok := get(colPIC); ok {
		ids, rest := p.matchPeople(trim(v.raw))
		if len(ids) > 0 {
			kp.vals.PicID = &ids[0]
			if len(ids) == 1 {
				ids = keepSecondaryPics(ids[0], kp.vals.PicIDs)
			}
			kp.vals.PicIDs = ids
		}
		warnUnmatchedPeople(r, rest, col(colPIC), "pic_id")
	}
	if v, ok := get(colFrequency); ok {
		if f, ok := parseFrequency(v.raw); ok {
			kp.vals.Frequency = f
		} else if isWeekly(v.raw) {
			kp.vals.Frequency = kpiperiod.Monthly
			kp.notes = append(kp.notes, "Frekuensi: "+cut(trim(v.raw), 100))
			r.issueAbout(SeverityWarning, codeFrequencyMonthly, col(colFrequency), "frequency", trim(v.raw),
				`"`+cut(trim(v.raw), 100)+`" was read as monthly; the wording is kept in the definition.`)
		} else {
			fail("frequency", codeFrequencyInvalid, colFrequency, trim(v.raw), `Frekuensi must be "Bulanan", "Kuartal" or "Tahunan".`)
		}
	}
	if v, ok := get(colAggregate); ok {
		if a, ok := parseAggregation(v.raw); ok {
			kp.vals.Aggregation = a
		} else {
			fail("aggregation", codeAggregationInvalid, colAggregate, trim(v.raw), `Agregasi must be "Total", "Rata-rata" or "Terakhir".`)
		}
	}
	if v, ok := get(colTracking); ok {
		if b, ok := parseYesNo(v.raw); ok {
			kp.vals.TrackingOnly = b
		} else {
			fail("tracking_only", codeTrackingOnlyInvalid, colTracking, trim(v.raw), `"Hanya dipantau" must be "Ya" or "Tidak".`)
		}
	}
	if v, ok := get(colSource); ok {
		if s, ok := parseSource(v.raw); ok {
			kp.source = s
		} else {
			fail("actual_source", codeSourceInvalid, colSource, trim(v.raw), `"Sumber aktual" must be "Realisasi", "Task selesai" or "Task selesai (%)".`)
		}
	}
	if v, ok := get(colWeight); ok && !fromMain {
		f, _, ok := parseNumber(v)
		if !ok || f != math.Trunc(f) || f < 1 || f > 100 {
			fail("weight", codeWeightInvalid, colWeight, trim(v.raw), "Bobot must be a whole number from 1 to 100.")
		} else {
			kp.fileWeight = ptr(int32(f))
		}
	}
}

const maxImportPics = 10

type unmatchedPeople struct {
	unknown, ambiguous []string
	tooMany            bool
}

func (p *planner) matchPeople(s string) (ids []uuid.UUID, rest unmatchedPeople) {
	if hits := p.matchPerson(s); len(hits) == 1 {
		return hits, rest
	}
	parts := splitPeople(s)
	if len(parts) > maxImportPics {
		return nil, unmatchedPeople{tooMany: true}
	}
	for _, part := range parts {
		hits := p.matchPerson(part)
		switch {
		case len(hits) == 0:
			rest.unknown = append(rest.unknown, part)
		case len(hits) > 1:
			rest.ambiguous = append(rest.ambiguous, part)
		case !slices.Contains(ids, hits[0]):
			ids = append(ids, hits[0])
		}
	}
	return ids, rest
}

func keepSecondaryPics(primary uuid.UUID, current []uuid.UUID) []uuid.UUID {
	out := []uuid.UUID{primary}
	for i, id := range current {
		if i > 0 && id != primary {
			out = append(out, id)
		}
	}
	return out
}

func (p *planner) matchPerson(s string) (hit []uuid.UUID) {
	for _, u := range p.st.people {
		if strings.EqualFold(u.email, s) {
			hit = append(hit, u.id)
		}
	}
	if len(hit) == 0 {
		for _, u := range p.st.people {
			if norm(u.name) == norm(s) {
				hit = append(hit, u.id)
			}
		}
	}
	if bare := withoutPersonTitle(s); len(hit) == 0 && bare != "" {
		for _, u := range p.st.people {
			if withoutPersonTitle(u.name) == bare {
				hit = append(hit, u.id)
			}
		}
	}
	return hit
}

type mainMatch struct {
	detail int
	db     *kpiState
	fuzzy  bool
	byCode bool
}

func (p *planner) detailByNo(no float64) int {
	hit := -1
	for i, k := range p.fm.kpis {
		if k.project || k.no == nil || float64(*k.no) != no {
			continue
		}
		if hit >= 0 {
			if p.fm.kpis[hit].sheet != k.sheet {
				return -1
			}
			continue
		}
		hit = i
	}
	return hit
}

func oneOf(hits []int) int {
	if len(hits) == 1 {
		return hits[0]
	}
	return -1
}

func (p *planner) matchMain(r fileMain) mainMatch {
	none := mainMatch{detail: -1}
	if v, ok := r.c[colDetailNo]; ok && !v.blank() {
		if f, _, ok := parseNumber(v); ok {
			if i := p.detailByNo(f); i >= 0 {
				return mainMatch{detail: i}
			}
		}
	}
	objNorm := ""
	if v, ok := r.c[colObjective]; ok && !v.blank() {
		objNorm = norm(stripNumber(v.raw))
	}
	p.detailIndex()
	name, key, code := norm(r.name), norm(stripNumber(r.name)), codeOf(r.name)
	inDetail := func(matches func(i int) bool) []int {
		var hits []int
		for i := range p.fm.kpis {
			if !p.fm.kpis[i].project && (objNorm == "" || p.detailObjNorm[i] == objNorm) && matches(i) {
				hits = append(hits, i)
			}
		}
		return hits
	}
	inDivision := func(matches func(stored string) bool) []*kpiState {
		var hits []*kpiState
		for _, o := range p.st.objectives {
			if objNorm != "" && norm(o.name) != objNorm && norm(stripNumber(o.name)) != objNorm {
				continue
			}
			for _, k := range o.kpis {
				if matches(k.vals.Name) {
					hits = append(hits, k)
				}
			}
		}
		return hits
	}
	hits := inDetail(func(i int) bool { return p.detailNorm[i] == name })
	if len(hits) == 0 {
		hits = inDetail(func(i int) bool { return p.detailKey[i] == key })
	}
	if len(hits) > 1 && key != name {
		if i := p.detailByNo(float64(numberOf(r.name))); slices.Contains(hits, i) {
			hits = []int{i}
		}
	}
	if len(hits) > 0 {
		return mainMatch{detail: oneOf(hits)}
	}
	dbHits := inDivision(func(stored string) bool { return norm(stored) == name })
	if len(dbHits) == 0 {
		dbHits = inDivision(func(stored string) bool { return norm(stripNumber(stored)) == key })
	}
	if len(dbHits) == 1 {
		return mainMatch{detail: -1, db: dbHits[0]}
	}
	if len(dbHits) > 1 {
		return none
	}
	if code != "" {
		if i := oneOf(inDetail(func(i int) bool { return p.detailCode[i] == code })); i >= 0 {
			return mainMatch{detail: i, byCode: true}
		}
		if ks := inDivision(func(stored string) bool { return codeOf(stored) == code }); len(ks) == 1 {
			return mainMatch{detail: -1, db: ks[0], byCode: true}
		}
	}
	words := tokens(r.name)
	if len(words) >= 2 {
		if i := oneOf(inDetail(func(i int) bool { return subset(words, p.detailTokens[i]) })); i >= 0 {
			return mainMatch{detail: i, fuzzy: true}
		}
	}
	core := significant(words)
	if len(core) >= 2 {
		if i := oneOf(inDetail(func(i int) bool { return subset(core, p.detailCore[i]) })); i >= 0 {
			return mainMatch{detail: i, fuzzy: true}
		}
	}
	return none
}

func (p *planner) unitHints() []*string {
	out := make([]*string, len(p.fm.kpis))
	for _, r := range p.fm.mains {
		m := p.matchMain(r)
		if m.detail < 0 {
			continue
		}
		if v, ok := r.c[colUnit]; ok && !v.blank() && runes(trim(v.raw)) <= maxUnitLen {
			out[m.detail] = ptr(trim(v.raw))
		}
	}
	return out
}

func (p *planner) monitoringObjective() *objPlan {
	n := p.opts.MonitoringObjectiveNo
	if n < 1 {
		n = 1
	}
	if n > len(p.objOrder) {
		return nil
	}
	return p.objOrder[n-1]
}

func (p *planner) planMain() {
	claimed := map[*kpiPlan]int{}
	for _, fr := range p.fm.mains {
		col := func(k string) string {
			if j, ok := fr.cols[k]; ok {
				return colName(j)
			}
			return ""
		}
		m := p.matchMain(fr)
		var kp *kpiPlan
		var created bool
		switch {
		case m.detail >= 0:
			kp = p.detailPlans[m.detail]
			if kp == nil {
				e := &entity{kind: EntityKPI, key: "kpi:?/" + fr.name, name: fr.name}
				p.newRow(SheetKPIMain, fr.row, e).issueAbout(SeverityError, codeUnknownKPI, "A", "name", strconv.Itoa(p.fm.kpis[m.detail].row),
					"The matching KPI Detail row (row "+strconv.Itoa(p.fm.kpis[m.detail].row)+") has an error.")
				continue
			}
		case m.db != nil:
			kp = p.kpiByState[m.db]
			if kp == nil {
				obj := p.objPlanFor(m.db.obj)
				kp = newKPIPlan(obj, m.db, m.db.vals.Name)
				p.registerKPI(kp, p.kpiKey(obj, m.db.vals.Name))
			}
		default:
			obj := p.monitoringObjective()
			if obj == nil {
				e := &entity{kind: EntityKPI, key: "kpi:?/" + fr.name, name: fr.name}
				p.newRow(SheetKPIMain, fr.row, e).issueAbout(SeverityError, codeMonitoringObjectiveMissing, "", "monitoring_objective_no", strconv.Itoa(max(p.opts.MonitoringObjectiveNo, 1)),
					"This row matches no KPI of KPI Detail and monitoring_objective_no ("+strconv.Itoa(max(p.opts.MonitoringObjectiveNo, 1))+") is not an objective of the file.")
				continue
			}
			p.monitorUsed = true
			p.monitoring = obj
			key := p.kpiKey(obj, fr.name)
			if existing := p.kpiByKey[norm(key)]; existing != nil {
				kp = existing
			} else {
				kp = newKPIPlan(obj, p.findExisting(obj, fr.name), fr.name)
				if kp.existing == nil {
					created = true
					kp.vals.TrackingOnly = true
				}
				p.registerKPI(kp, key)
			}
		}
		r := p.newRow(SheetKPIMain, fr.row, kp.ent)
		if prev, dup := claimed[kp]; dup {
			r.issueAbout(SeverityError, codeKPIRowDuplicate, "A", "name", strconv.Itoa(prev), "Row "+strconv.Itoa(prev)+" already maps to this KPI.")
			continue
		}
		claimed[kp] = fr.row
		kp.mainRow = r
		if m.fuzzy {
			r.issueAbout(SeverityWarning, codeMatchedFuzzy, "A", "name", kp.vals.Name, `Matched to KPI "`+cut(kp.vals.Name, 200)+`" by its words; add "No KPI Detail" to be sure.`)
		}
		if m.byCode {
			r.issueAbout(SeverityWarning, codeMatchedByCode, "A", "name", kp.vals.Name, `Matched to KPI "`+cut(kp.vals.Name, 200)+`" by its code.`)
		}
		if created {
			if runes(fr.name) > maxNameLen {
				kp.fieldErr["name"] = true
				r.issueAbout(SeverityError, codeKPINameTooLong, "A", "name", strconv.Itoa(maxNameLen), "At most 200 characters.")
			}
			p.applyCells(kp, r, fr.c, col, nil, true)
		} else {
			if v, ok := fr.c[colAggregate]; ok && !v.blank() {
				if a, ok := parseAggregation(v.raw); ok {
					if a == kpiperiod.Sum && kp.replacedUnit != nil {
						a = kpiperiod.Average
					}
					kp.vals.Aggregation = a
				} else {
					kp.fieldErr["aggregation"] = true
					r.issueAbout(SeverityError, codeAggregationInvalid, col(colAggregate), "aggregation", trim(v.raw), `Agregasi must be "Total", "Rata-rata" or "Terakhir".`)
				}
			}
			if v, ok := fr.c[colUnit]; ok && !v.blank() && kp.existing == nil && kp.vals.Unit == nil && runes(trim(v.raw)) <= maxUnitLen {
				kp.vals.Unit = ptr(trim(v.raw))
			}
		}
		p.planCheckins(kp, fr)
	}
}

func (p *planner) planCheckins(kp *kpiPlan, fr fileMain) {
	pct := kp.vals.Unit != nil && kpiperiod.IsPercentUnit(*kp.vals.Unit)
	f := kp.vals.Frequency
	for mi := 1; mi <= 12; mi++ {
		c := fr.months[mi]
		if c.blank() {
			continue
		}
		kp.hasValues = true
		col := colName(fr.monthCol[mi])
		per, _ := kpiperiod.PeriodOf(f, kpiperiod.Date(p.opts.Year, time.Month(mi), 1))
		e := checkinEntity(kp, per)
		r := p.newRow(SheetKPIMain, fr.row, e)
		v, kind, ok := parseNumber(c)
		if !ok {
			e.name = per.Label
			code, msg := numberProblem(c)
			r.issueAbout(SeverityError, code, col, "value", trim(c.raw), msg)
			continue
		}
		v, scaled := inUnit(v, kind, pct)
		e.name = checkinName(per, v)
		if scaled {
			r.issueAbout(SeverityWarning, codePercentScaled, col, "value", strconv.FormatFloat(v, 'f', -1, 64), "Read as "+strconv.FormatFloat(v, 'f', -1, 64)+"%.")
		}
		if (mi-1)%f.Months() != 0 {
			r.issueAbout(SeverityError, codeValueOutsidePeriodStart, col, "period_start", monthLabels[mi-1],
				monthLabels[mi-1]+" is not the start of a "+string(f)+" period; put the value in the first month of the period.")
			continue
		}
		p.planCheckin(kp, r, col, per, v)
	}
}

func checkinEntity(kp *kpiPlan, per kpiperiod.Period) *entity {
	return &entity{kind: EntityCheckin, key: "checkin:" + kp.obj.name + "/" + kp.vals.Name + "/" + per.Label, parentKey: ptr(kp.ent.key)}
}

func checkinName(per kpiperiod.Period, v float64) string {
	return per.Label + " = " + strconv.FormatFloat(v, 'f', -1, 64)
}

func (p *planner) planCheckin(kp *kpiPlan, r *rowRef, col string, per kpiperiod.Period, v float64) {
	if per.Start.After(p.today) {
		r.issueAbout(SeverityError, codePeriodNotStarted, col, "period_start", per.Label, per.Label+" has not started yet.")
		return
	}
	cp := &checkinPlan{ent: r.ent, kpi: kp, period: per, value: v}
	if kp.existing != nil {
		if cur, ok := kp.existing.checkins[per.Start]; ok {
			cp.existing = &cur
			r.ent.id = ptr(cur.id)
			if cur.value != v {
				r.ent.change("value")
			}
		}
	}
	kp.checkins = append(kp.checkins, cp)
	p.checkins = append(p.checkins, cp)
}

func (p *planner) planFileActual(kp *kpiPlan, r *rowRef) {
	if kp.fileActual == nil || kp.vals.Source != sourceCheckins || kp.fieldErr["frequency"] || kp.fieldErr["actual_source"] {
		return
	}
	v := *kp.fileActual
	text := strconv.FormatFloat(v, 'f', -1, 64)
	if kp.vals.Frequency != kpiperiod.Yearly {
		if !kp.hasValues {
			r.issueAbout(SeverityWarning, codeActualNotImported, kp.actualCol, "actual", text,
				`"Aktual" is imported only for yearly KPIs; enter period actuals in "KPI Utama".`)
		}
		return
	}
	if kp.hasValues {
		if len(kp.checkins) == 1 && kp.checkins[0].value != v {
			r.issueAbout(SeverityWarning, codeActualDiffers, kp.actualCol, "actual", text,
				`"Aktual" differs from the value in "KPI Utama"; the value in "KPI Utama" is used.`)
		}
		return
	}
	per, _ := kpiperiod.Nth(kpiperiod.Yearly, p.opts.Year, 1)
	e := checkinEntity(kp, per)
	e.name = checkinName(per, v)
	p.planCheckin(kp, p.newRow(r.sheet, r.row, e), kp.actualCol, per, v)
}

func eqF(a, b *float64) bool {
	if a == nil || b == nil {
		return a == nil && b == nil
	}
	return *a == *b
}

func eqS(a, b *string) bool {
	if a == nil || b == nil {
		return a == nil && b == nil
	}
	return *a == *b
}

func eqID(a, b *uuid.UUID) bool {
	if a == nil || b == nil {
		return a == nil && b == nil
	}
	return *a == *b
}

func (kp *kpiPlan) row() *rowRef {
	if kp.detailRow != nil {
		return kp.detailRow
	}
	return kp.mainRow
}

func (p *planner) finalizeKPIs() {
	for _, kp := range p.kpis {
		r := kp.row()
		switch {
		case kp.hasValues && kp.source != "" && kp.source != sourceCheckins:
			kp.fieldErr["actual_source"] = true
			r.issue(SeverityError, codeSourceConflictsWithValues, "", "actual_source", `The KPI has monthly values in "KPI Utama" but "Sumber aktual" is not "Realisasi".`)
		case kp.hasValues:
			kp.vals.Source = sourceCheckins
		case kp.source != "":
			kp.vals.Source = kp.source
		}
		if kp.vals.Aggregation == "" || !kp.vals.Aggregation.Valid() {
			unit := ""
			if kp.vals.Unit != nil {
				unit = *kp.vals.Unit
			}
			kp.vals.Aggregation = kpiperiod.DefaultAggregation(unit)
			if kp.scoredWithBaseline() && kp.vals.Aggregation == kpiperiod.Sum {
				kp.vals.Aggregation = kpiperiod.Latest
			}
		}
		if !kp.vals.Frequency.Valid() {
			kp.vals.Frequency = kpiperiod.DefaultFrequency
		}
		if ex := kp.existing; ex != nil && len(ex.checkins) > 0 && ex.vals.Frequency != kp.vals.Frequency {
			kp.fieldErr["frequency"] = true
			r.issue(SeverityError, codeKPIFrequencyLocked, "", "frequency", "The KPI has period actuals; its frequency cannot change.")
		}
		p.noteBaselineOfSum(kp, r)
		p.noteMaximumOfMonitoring(kp, r)
		p.composeDefinition(kp, r)
		p.planFileActual(kp, r)
		p.validateKPI(kp, r)
		if ex := kp.existing; ex != nil {
			a, b := ex.vals, kp.vals
			for _, d := range []struct {
				f    string
				same bool
			}{
				{"name", a.Name == b.Name}, {"unit", eqS(a.Unit, b.Unit)}, {"baseline", eqF(a.Baseline, b.Baseline)},
				{"target", eqF(a.Target, b.Target)}, {"direction", a.Direction == b.Direction},
				{"actual_source", a.Source == b.Source}, {"pic_id", eqID(a.PicID, b.PicID) && slices.Equal(a.PicIDs, b.PicIDs)}, {"frequency", a.Frequency == b.Frequency},
				{"aggregation", a.Aggregation == b.Aggregation}, {"definition", eqS(a.Definition, b.Definition)},
				{"tracking_only", a.TrackingOnly == b.TrackingOnly},
			} {
				if !d.same {
					kp.ent.change(d.f)
				}
			}
			if a.Name != b.Name {
				kp.ent.prev = ptr(a.Name)
			}
		}
		kp.ent.name = kp.vals.Name
	}
	p.planWeights()
}

func (kp *kpiPlan) scoredWithBaseline() bool {
	return kp.vals.Source == sourceCheckins && !kp.vals.monitoring() && kp.vals.Baseline != nil && *kp.vals.Baseline != 0
}

func (kp *kpiPlan) numberText(v float64) string {
	s := strconv.FormatFloat(v, 'f', -1, 64)
	if kp.vals.Unit != nil && kpiperiod.IsPercentUnit(*kp.vals.Unit) {
		return s + "%"
	}
	return s
}

func (p *planner) noteBaselineOfSum(kp *kpiPlan, r *rowRef) {
	if !kp.scoredWithBaseline() || kp.vals.Aggregation != kpiperiod.Sum || kp.fieldErr["baseline"] {
		return
	}
	text := kp.numberText(*kp.vals.Baseline)
	kp.notes = append(kp.notes, "Hasil "+strconv.Itoa(p.opts.Year-1)+": "+text)
	kp.vals.Baseline = nil
	if kp.existing != nil && kp.existing.vals.Baseline != nil && *kp.existing.vals.Baseline == 0 {
		kp.vals.Baseline = kp.existing.vals.Baseline
	}
	r.issueAbout(SeverityWarning, codeBaselineNoted, kp.baselineCol, "baseline", text,
		"A KPI that sums its period actuals starts every year at 0; the baseline "+text+" is kept in the definition.")
}

func (p *planner) noteMaximumOfMonitoring(kp *kpiPlan, r *rowRef) {
	v := &kp.vals
	if kp.existing != nil || kp.detailRow != nil || !v.TrackingOnly || v.Direction != directionLower ||
		v.Baseline != nil || v.Target == nil || *v.Target < 0 {
		return
	}
	text := kp.numberText(*v.Target)
	kp.notes = append(kp.notes, "Target maksimal: "+text)
	v.Target = nil
	r.issueAbout(SeverityWarning, codeTargetNoted, kp.targetCol, "target", text,
		"A maximum without a baseline cannot be a target; "+text+" is kept in the definition.")
}

func (p *planner) composeDefinition(kp *kpiPlan, r *rowRef) {
	if kp.fieldErr["definition"] || kp.measure == "" && len(kp.notes) == 0 {
		return
	}
	body := ""
	switch {
	case kp.fileDefinition != nil || kp.measure != "":
		if kp.fileDefinition != nil {
			body = *kp.fileDefinition
		}
		body = joinLines(body, measureNote(kp.measure))
	case kp.vals.Definition != nil:
		body = *kp.vals.Definition
	}
	lines := strings.Split(body, "\n")
	tail := joinLines(slices.DeleteFunc(slices.Clone(kp.notes), func(n string) bool { return slices.Contains(lines, n) })...)
	room := maxDefinitionLen
	if tail != "" {
		room -= runes(tail) + 1
	}
	if runes(body) > room {
		body = cutAtWord(body, room)
		r.issue(SeverityWarning, codeDefinitionCut, "", "definition", "The definition was shortened to 1000 characters.")
	}
	if d := joinLines(body, tail); d != "" {
		kp.vals.Definition = &d
	}
}

func (p *planner) validateKPI(kp *kpiPlan, r *rowRef) {
	v := kp.vals
	if v.Target != nil && !kp.fieldErr["target"] && !kp.fieldErr["baseline"] {
		b := 0.0
		if v.Baseline != nil {
			b = *v.Baseline
		}
		baseline := kp.numberText(b)
		switch {
		case *v.Target == b:
			kp.fieldErr["target"] = true
			r.issueAbout(SeverityError, codeTargetEqualsBaseline, kp.targetCol, "target", baseline, "The target must differ from the baseline.")
		case v.Direction == directionHigher && *v.Target < b:
			kp.fieldErr["target"] = true
			r.issueAbout(SeverityError, codeTargetBelowBaseline, kp.targetCol, "target", baseline, `Arah is "Min" but the target is below the baseline.`)
		case v.Direction == directionLower && *v.Target > b && v.Baseline == nil:
			kp.fieldErr["target"] = true
			r.issue(SeverityError, codeMaximumWithoutBaseline, kp.targetCol, "target", `Arah is "Maks" but there is no baseline.`)
		case v.Direction == directionLower && *v.Target > b:
			kp.fieldErr["target"] = true
			r.issueAbout(SeverityError, codeTargetAboveBaseline, kp.targetCol, "target", baseline, `Arah is "Maks" but the target is above the baseline.`)
		}
	}
	if v.Source == sourceTasksPct {
		for _, x := range []struct {
			f    string
			code IssueCode
			col  string
			v    *float64
		}{{"baseline", codeBaselineNotPercent, kp.baselineCol, v.Baseline}, {"target", codeTargetNotPercent, kp.targetCol, v.Target}} {
			if x.v != nil && (*x.v < 0 || *x.v > 100) && !kp.fieldErr[x.f] {
				kp.fieldErr[x.f] = true
				r.issueAbout(SeverityError, x.code, x.col, x.f, strconv.FormatFloat(*x.v, 'f', -1, 64), "Must be 0 to 100 for \"Task selesai (%)\".")
			}
		}
	}
	unit := ""
	if v.Unit != nil {
		unit = *v.Unit
	}
	for _, fe := range objectives.ValidateKPIRules(objectives.KPIRules{
		Unit: unit, Baseline: v.Baseline, Target: v.Target, Direction: progress.Direction(v.Direction),
		Source: progress.Source(v.Source), Frequency: v.Frequency, Aggregation: v.Aggregation,
		TrackingOnly: v.TrackingOnly,
	}) {
		if kp.fieldErr[fe.Field] || kp.fieldErr[strings.Split(fe.Field, ".")[0]] {
			continue
		}
		kp.fieldErr[fe.Field] = true
		r.issue(SeverityError, ruleCode(fe), "", fe.Field, fe.Message)
	}
}

func ruleCode(fe apperr.FieldError) IssueCode {
	switch fe.Code {
	case objectives.CodeKpiSumBaselineNotZero:
		return codeSumBaselineNotZero
	case objectives.CodeKpiTargetEqualsBaseline:
		return codeTargetEqualsBaseline
	case "out_of_range":
		return codeNumberTooLarge
	}
	return codeKPIRuleBroken
}

func (p *planner) planWeights() {
	for _, op := range p.objOrderAll() {
		type item struct {
			kp     *kpiPlan
			vals   kpiVals
			before *kpiVals
		}
		var items []item
		if op.existing != nil {
			for _, k := range op.existing.kpis {
				it := item{vals: k.vals, before: &k.vals}
				if kp := p.kpiByState[k]; kp != nil {
					it.kp, it.vals = kp, kp.vals
				}
				items = append(items, it)
			}
		}
		created := 0
		for _, kp := range op.kpis {
			if kp.existing == nil {
				items = append(items, item{kp: kp, vals: kp.vals})
				created++
				if len(items) > objectives.MaxKPIsPerObjective {
					kp.row().issueAbout(SeverityError, codeKPILimitReached, "", "name", strconv.Itoa(objectives.MaxKPIsPerObjective), "An objective has at most 50 KPIs.")
				}
				kp.position = op.nextPos
				op.nextPos++
			}
		}
		var scored []item
		need := false
		for _, it := range items {
			if it.vals.monitoring() {
				continue
			}
			scored = append(scored, it)
			if it.before == nil || it.before.monitoring() {
				need = true
			}
		}
		for _, it := range items {
			if it.before != nil && !it.before.monitoring() && it.vals.monitoring() {
				need = true
			}
		}
		allWeights := len(scored) > 0
		anyWeight := false
		sum := int32(0)
		for _, it := range scored {
			if it.kp == nil || it.kp.fileWeight == nil {
				allWeights = false
			} else {
				anyWeight = true
				sum += *it.kp.fileWeight
			}
		}
		var want []int32
		switch {
		case allWeights && sum != 100:
			for _, it := range scored {
				it.kp.row().issueAbout(SeverityError, codeWeightsNot100, "", "weight", strconv.Itoa(int(sum)),
					"The Bobot of the scored KPIs of this objective total "+strconv.Itoa(int(sum))+", not 100.")
				break
			}
			continue
		case allWeights:
			op.weights = map[*kpiPlan]int32{}
			for _, it := range scored {
				want = append(want, *it.kp.fileWeight)
				op.weights[it.kp] = *it.kp.fileWeight
			}
		case need:
			op.resplit = true
			want = objectives.EqualSplit(len(scored))
		default:
			if anyWeight {
				for _, it := range scored {
					if it.kp != nil && it.kp.fileWeight != nil && *it.kp.fileWeight != it.vals.Weight {
						it.kp.row().issue(SeverityWarning, codeWeightsIgnored, "", "weight",
							"Bobot is ignored unless every scored KPI of the objective has one (total 100).")
						break
					}
				}
			}
			continue
		}
		for i, it := range scored {
			if it.kp == nil {
				continue
			}
			if it.kp.existing != nil && it.kp.existing.vals.Weight != want[i] {
				it.kp.ent.change("weight")
			}
			it.kp.vals.Weight = want[i]
		}
	}
}

func (p *planner) objOrderAll() []*objPlan {
	var out []*objPlan
	seen := map[*objPlan]bool{}
	for _, kp := range p.kpis {
		if !seen[kp.obj] {
			seen[kp.obj] = true
			out = append(out, kp.obj)
		}
	}
	return out
}
