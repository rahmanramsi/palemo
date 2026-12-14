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
	"github.com/palemo/palemo/v2/api/internal/progress"
)

// Field bounds (contract ObjectiveCreate / KpiCreate / MissionInput / TaskCreate).
const (
	maxNameLen         = 200
	maxObjectiveDesc   = 4000
	maxVisionLen       = 5000
	maxDefinitionLen   = 1000
	maxUnitLen         = 50
	maxTasksPerCell    = 100
	maxIssueMessage    = 500
	codeMatchedFuzzy   = "kpi_matched_by_words"
	codeWeightsNot100  = "weights_not_100"
	codeWeightsIgnored = "weights_ignored"
)

// entity is one record the import creates, updates or leaves unchanged.
type entity struct {
	kind      Entity
	key       string
	name      string
	id        *uuid.UUID
	parentKey *string
	changed   []string
	prev      *string // stored name/text when the import changes it
	errors    int
	created   bool // set by apply: inserted (id now set)
	// fill: the record exists but holds no value yet (a division without a
	// vision): giving it one is reported as create, not update (F1).
	fill bool
}

func (e *entity) status() Status {
	switch {
	case e.errors > 0:
		return StatusError
	case e.id == nil, e.created, e.fill:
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

// rowRef is one ImportRow: a sheet row pointing at the entity it maps to.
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
	position int32 // create: the new position
}

type objPlan struct {
	ent       *entity
	existing  *objState
	name      string
	desc      *string // desired
	missionID *uuid.UUID
	mission   *missionPlan // set when the mission comes from the file
	filePos   int
	kpis      []*kpiPlan // planned KPIs (file order)
	nextPos   int32
	resplit   bool
	weights   map[*kpiPlan]int32 // custom weights from the file (Bobot)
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
	source     string // explicit "Sumber Aktual"
	hasValues  bool   // KPI Utama month values
	tasks      []*taskPlan
	checkins   []*checkinPlan
	fieldErr   map[string]bool
}

type taskPlan struct {
	ent   *entity
	kpi   *kpiPlan
	title string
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

	vision      *visionPlan
	missions    []*missionPlan
	missionByNo map[int]*missionPlan
	objectives  []*objPlan // objective table order
	objOrder    []*objPlan // file order used for monitoring_objective_no
	objByNorm   map[string]*objPlan
	objByState  map[*objState]*objPlan
	kpis        []*kpiPlan
	kpiByKey    map[string]*kpiPlan
	kpiByState  map[*kpiState]*kpiPlan
	detailPlans []*kpiPlan // index = fm.kpis index (nil on error rows)
	tasks       []*taskPlan
	checkins    []*checkinPlan
	monitoring  *objPlan
	monitorUsed bool
	// Normalized names, objective names and word sets of the "KPI Detail"
	// rows (matchMain runs once or twice per "KPI Utama" row).
	detailNorm    []string
	detailObjNorm []string
	detailTokens  []map[string]bool
}

func (p *planner) detailIndex() {
	if p.detailNorm != nil {
		return
	}
	n := len(p.fm.kpis)
	p.detailNorm, p.detailObjNorm, p.detailTokens = make([]string, n), make([]string, n), make([]map[string]bool, n)
	for i, k := range p.fm.kpis {
		p.detailNorm[i], p.detailObjNorm[i], p.detailTokens[i] = norm(k.name), norm(k.obj), tokens(k.name)
	}
}

func ptr[T any](v T) *T { return &v }

func newPlanner(st *state, fm *fileModel, opts Options, today time.Time) *planner {
	return &planner{
		st: st, fm: fm, opts: opts, today: today,
		missionByNo: map[int]*missionPlan{}, objByNorm: map[string]*objPlan{}, objByState: map[*objState]*objPlan{},
		kpiByKey: map[string]*kpiPlan{}, kpiByState: map[*kpiState]*kpiPlan{},
	}
}

func (p *planner) newRow(sheetName string, row int, e *entity) *rowRef {
	r := &rowRef{sheet: sheetName, row: row, ent: e}
	p.rows = append(p.rows, r)
	return r
}

// issue adds an issue to a row; errors also mark its entity.
func (r *rowRef) issue(sev Severity, code, col, field, msg string) {
	if sev == SeverityError {
		r.ent.errors++
	}
	is := Issue{Severity: sev, Code: code, Message: cut(msg, maxIssueMessage)}
	s := r.sheet
	is.Sheet = &s
	row := int32(r.row) //nolint:gosec // ≤ 1048576
	is.Row = &row
	if col != "" {
		is.Column = &col
	}
	if field != "" {
		is.Field = &field
	}
	r.issues = append(r.issues, is)
}

func cut(s string, n int) string {
	if runes(s) <= n {
		return s
	}
	return string([]rune(s)[:n])
}

func (p *planner) year() string { return strconv.Itoa(p.opts.Year) }

// build runs the whole comparison.
func (p *planner) build() {
	fm := p.fm
	p.fileIssues = append(p.fileIssues, fm.issues...)
	if fm.hasVM || fm.hasDetail || fm.hasMain {
		for _, s := range []struct {
			ok   bool
			name string
		}{{fm.hasVM, SheetObjectives}, {fm.hasDetail, SheetKPIDetail}, {fm.hasMain, SheetKPIMain}} {
			if !s.ok {
				p.fileWarn("sheet_missing", s.name, "", `Sheet "`+s.name+`" not found; its data is not imported.`)
			}
		}
	}
	if fm.fileYear != nil && int(*fm.fileYear) != p.opts.Year {
		p.fileWarn("year_mismatch", SheetKPIMain, "year",
			"The file says year "+strconv.Itoa(int(*fm.fileYear))+"; importing into "+p.year()+".")
	}
	if d := fm.division; d != "" && norm(d) != norm(p.st.divName) {
		p.fileWarn(CodeDivisionMismatch, SheetObjectives, "",
			`The file is for division "`+cut(d, 100)+`"; importing into "`+cut(p.st.divName, 100)+`".`)
	}
	p.planVision()
	p.planMissions()
	p.planObjectives()
	p.planDetail()
	p.planMain()
	p.finalizeKPIs()
}

func (p *planner) fileWarn(code, sheetName, field, msg string) {
	is := Issue{Severity: SeverityWarning, Code: code, Message: msg}
	if sheetName != "" {
		is.Sheet = ptr(sheetName)
	}
	if field != "" {
		is.Field = ptr(field)
	}
	p.fileIssues = append(p.fileIssues, is)
}

// ---- vision / missions ------------------------------------------------------

func (p *planner) planVision() {
	v := p.fm.vision
	if v == nil || v.text == "" {
		return
	}
	e := &entity{kind: EntityVision, key: "vision", name: v.text, id: ptr(p.st.divisionID)}
	r := p.newRow(SheetObjectives, v.row, e)
	if runes(v.text) > maxVisionLen {
		r.issue(SeverityError, "too_long", "B", "vision", "At most 5000 characters.")
	}
	switch {
	case p.st.vision == nil || *p.st.vision == "":
		e.fill = true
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
			r.issue(SeverityError, "required", "B", "missions", "Mission text is required.")
		case runes(fmis.text) > org.MaxMissionLen:
			r.issue(SeverityError, "too_long", "B", "missions", "At most 1000 characters (title and statement).")
		}
		if _, dup := p.missionByNo[fmis.no]; dup {
			r.issue(SeverityError, "duplicate_key", "A", "missions", "Mission number "+strconv.Itoa(fmis.no)+" appears twice.")
			continue
		}
		p.missionByNo[fmis.no] = mp
		p.missions = append(p.missions, mp)
	}
	// Pass 1: same text (any position) → that mission.
	for _, mp := range p.missions {
		for i := range p.st.missions {
			m := &p.st.missions[i]
			if !used[m.id] && norm(m.text) == norm(mp.text) {
				mp.existing, used[m.id] = m, true
				break
			}
		}
	}
	// Pass 1b: same title or same statement (both parts "title:
	// statement" of the file row and the stored text, normalized) → that
	// mission, when exactly one unused mission matches.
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
	// Pass 2: same number → that mission with a new text.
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
			continue // duplicate row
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
			rows[i].issue(SeverityError, "out_of_range", "A", "missions", "A division has at most 20 active missions.")
			continue
		}
		next++
		mp.position = next
	}
}

// ---- objectives ---------------------------------------------------------------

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

// resolveMission maps an objective's "Misi" cell to a mission plan or an
// active mission id.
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
			r.issue(SeverityError, "required", col("name"), "name", "Objective name is required.")
		} else if runes(fo.name) > maxNameLen {
			r.issue(SeverityError, "too_long", col("name"), "name", "At most 200 characters.")
		}
		if _, dup := p.objByNorm[norm(fo.name)]; dup {
			r.issue(SeverityError, "duplicate_key", col("name"), "name", "The objective appears twice.")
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
				r.issue(SeverityError, "too_long", col("desc"), "description", "At most 4000 characters.")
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
				r.issue(SeverityError, "unknown_mission", col("mission"), "mission_id", `Unknown mission "`+cut(fo.missionRef, 100)+`".`)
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
			r.issue(SeverityError, "required", col("mission"), "mission_id", `"Misi" is required for a new objective (e.g. "Misi 1").`)
		}
		p.objectives = append(p.objectives, op)
		p.objOrder = append(p.objOrder, op)
		p.objByNorm[norm(fo.name)] = op
	}
	// Objectives of the year not in the table can still be referenced by KPI rows.
	for _, o := range p.st.objectives {
		op := p.objPlanFor(o)
		for _, k := range []string{norm(o.name), norm(stripNumber(o.name))} {
			if _, ok := p.objByNorm[k]; !ok {
				p.objByNorm[k] = op
			}
		}
	}
}

// ---- KPI Detail -----------------------------------------------------------------

func newKPIPlan(obj *objPlan, existing *kpiState, name string) *kpiPlan {
	kp := &kpiPlan{obj: obj, existing: existing, fieldErr: map[string]bool{}}
	if existing != nil {
		kp.vals = existing.vals
		kp.position = existing.position
	} else {
		kp.vals = kpiVals{Name: name, Direction: directionHigher, Source: sourceManual, Weight: 100,
			Frequency: kpiperiod.DefaultFrequency}
	}
	return kp
}

func (p *planner) kpiKey(obj *objPlan, name string) string {
	return "kpi:" + obj.name + "/" + name
}

// findExisting returns the unclaimed KPI of an objective with this name.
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
	for i, fk := range p.fm.kpis {
		col := func(k string) string {
			if j, ok := fk.cols[k]; ok {
				return colName(j)
			}
			return ""
		}
		obj := p.objByNorm[norm(fk.obj)]
		objName := fk.obj
		if obj != nil {
			objName = obj.name
		}
		key := "kpi:" + objName + "/" + fk.name
		if _, dup := p.kpiByKey[norm(key)]; dup && fk.name != "" && obj != nil {
			e := &entity{kind: EntityKPI, key: key, name: fk.name}
			p.newRow(SheetKPIDetail, fk.row, e).issue(SeverityError, "duplicate_key", col(colKPI), "name", "The KPI appears twice in this objective.")
			continue
		}
		if obj == nil {
			e := &entity{kind: EntityKPI, key: key, name: fk.name}
			r := p.newRow(SheetKPIDetail, fk.row, e)
			if fk.obj == "" {
				r.issue(SeverityError, "required", col(colObjective), "objective_id", "Objective is required.")
			} else {
				r.issue(SeverityError, "unknown_objective", col(colObjective), "objective_id",
					`Objective "`+cut(fk.obj, 100)+`" is neither in the objective table nor in the division's `+p.year()+` objectives.`)
			}
			continue
		}
		if !slices.Contains(p.objOrder, obj) {
			p.objOrder = append(p.objOrder, obj)
		}
		kp := newKPIPlan(obj, p.findExisting(obj, fk.name), fk.name)
		if kp.existing != nil && p.kpiByState[kp.existing] != nil {
			kp.existing = nil // already claimed by another spelling: duplicate
		}
		kp.vals.Name = fk.name
		p.registerKPI(kp, key)
		r := p.newRow(SheetKPIDetail, fk.row, kp.ent)
		kp.detailRow = r
		p.detailPlans[i] = kp
		if fk.name == "" {
			kp.fieldErr["name"] = true
			r.issue(SeverityError, "required", col(colKPI), "name", "KPI name is required.")
		} else if runes(fk.name) > maxNameLen {
			kp.fieldErr["name"] = true
			r.issue(SeverityError, "too_long", col(colKPI), "name", "At most 200 characters.")
		}
		p.applyCells(kp, r, fk.c, col, hints[i], false)
		if c, ok := fk.c[colActivities]; ok && !c.blank() {
			titles := splitActivities(c.raw)
			if len(titles) > maxTasksPerCell {
				r.issue(SeverityError, "too_many_rows", col(colActivities), "tasks", "At most 100 key activities per KPI.")
				titles = titles[:maxTasksPerCell]
			}
			for _, t := range titles {
				p.planTask(kp, t, fk.row, col(colActivities))
			}
		}
	}
}

func (p *planner) planTask(kp *kpiPlan, title string, row int, col string) {
	e := &entity{kind: EntityTask, key: "task:" + kp.obj.name + "/" + kp.vals.Name + "/" + title, name: title, parentKey: ptr(kp.ent.key)}
	r := p.newRow(SheetKPIDetail, row, e)
	if runes(title) > maxNameLen {
		r.issue(SeverityError, "too_long", col, "tasks", "A key activity (task title) has at most 200 characters.")
	}
	if kp.existing != nil {
		for _, t := range kp.existing.tasks {
			if norm(t.title) == norm(title) {
				e.id = ptr(t.id)
				break
			}
		}
	}
	tp := &taskPlan{ent: e, kpi: kp, title: title}
	kp.tasks = append(kp.tasks, tp)
	p.tasks = append(p.tasks, tp)
}

// applyCells merges the value columns of a "KPI Detail" row (or of a "KPI
// Utama" row that creates its KPI) into kp. Blank cells keep the current
// value (new KPI: the default), except "Target Numerik": blank = no target
// (monitoring, owner's rule).
func (p *planner) applyCells(kp *kpiPlan, r *rowRef, c map[string]cell, col func(string) string, unitHint *string, fromMain bool) {
	get := func(k string) (cell, bool) {
		v, ok := c[k]
		return v, ok && !v.blank()
	}
	fail := func(field, code, colKey, msg string) {
		kp.fieldErr[field] = true
		r.issue(SeverityError, code, col(colKey), field, msg)
	}
	if v, ok := get(colUnit); ok {
		u := trim(v.raw)
		if runes(u) > maxUnitLen {
			fail("unit", "too_long", colUnit, "At most 50 characters.")
		} else {
			kp.vals.Unit = &u
		}
	} else if kp.existing == nil && kp.vals.Unit == nil {
		switch {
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
	number := func(k, field string) (*float64, bool) {
		v, ok := get(k)
		if !ok {
			return nil, false
		}
		f, kind, ok := parseNumber(v)
		if !ok {
			fail(field, "invalid_number", k, `"`+cut(trim(v.raw), 50)+`" is not a number.`)
			return nil, false
		}
		out, scaled := inUnit(f, kind, pct)
		if scaled {
			r.issue(SeverityWarning, "percent_scaled", col(k), field, strconv.FormatFloat(f, 'f', -1, 64)+" was read as "+strconv.FormatFloat(out, 'f', -1, 64)+"%.")
		}
		return &out, true
	}
	if v, ok := get(colDefinition); ok {
		d := trim(v.raw)
		if runes(d) > maxDefinitionLen {
			fail("definition", "too_long", colDefinition, "At most 1000 characters.")
		} else {
			kp.vals.Definition = &d
		}
	}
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
			fail("direction", "invalid_value", colDirection, `Arah must be "Min" or "Maks".`)
		}
	}
	if b, ok := number(colBaseline, "baseline"); ok {
		kp.vals.Baseline = b
	}
	if a, ok := number(colActual, "actual"); ok {
		kp.fileActual = a
	}
	if v, ok := get(colPIC); ok {
		if id, ok := p.matchPerson(trim(v.raw)); ok {
			kp.vals.PicID = &id
		} else {
			r.issue(SeverityWarning, "pic_not_found", col(colPIC), "pic_id",
				`No single active member of the division matches "`+cut(trim(v.raw), 100)+`"; the PIC is left unchanged.`)
		}
	}
	if v, ok := get(colFrequency); ok {
		if f, ok := parseFrequency(v.raw); ok {
			kp.vals.Frequency = f
		} else {
			fail("frequency", "invalid_value", colFrequency, `Frekuensi must be "Bulanan", "Kuartal" or "Tahunan".`)
		}
	}
	if v, ok := get(colAggregate); ok {
		if a, ok := parseAggregation(v.raw); ok {
			kp.vals.Aggregation = a
		} else {
			fail("aggregation", "invalid_value", colAggregate, `Agregasi must be "Total", "Rata-rata" or "Terakhir".`)
		}
	}
	if v, ok := get(colTracking); ok {
		if b, ok := parseYesNo(v.raw); ok {
			kp.vals.TrackingOnly = b
		} else {
			fail("tracking_only", "invalid_value", colTracking, `"Hanya dipantau" must be "Ya" or "Tidak".`)
		}
	}
	if v, ok := get(colSource); ok {
		if s, ok := parseSource(v.raw); ok {
			kp.source = s
		} else {
			fail("actual_source", "invalid_value", colSource, `"Sumber aktual" must be "Manual", "Check-in", "Task selesai" or "Task selesai (%)".`)
		}
	}
	if v, ok := get(colWeight); ok && !fromMain {
		f, _, ok := parseNumber(v)
		if !ok || f != math.Trunc(f) || f < 1 || f > 100 {
			fail("weight", "invalid_number", colWeight, "Bobot must be a whole number from 1 to 100.")
		} else {
			kp.fileWeight = ptr(int32(f))
		}
	}
}

// matchPerson: email (case-insensitive), else exact display name, of one
// active member/supervisor of the division. Users are never created.
func (p *planner) matchPerson(s string) (uuid.UUID, bool) {
	var hit []uuid.UUID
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
	if len(hit) != 1 {
		return uuid.UUID{}, false
	}
	return hit[0], true
}

// ---- KPI Utama ----------------------------------------------------------------

type mainMatch struct {
	detail int       // fm.kpis index, -1 none
	db     *kpiState // existing KPI matched by name (no detail row)
	fuzzy  bool
}

// matchMain finds the KPI of a "KPI Utama" row: "No KPI Detail" column;
// "Objective" column + name; the same name in "KPI Detail" (unique); the
// same name among the division's KPIs of the year (unique); every word of
// the name in exactly one "KPI Detail" name (warning kpi_matched_by_words).
func (p *planner) matchMain(r fileMain) mainMatch {
	none := mainMatch{detail: -1}
	if v, ok := r.c[colDetailNo]; ok && !v.blank() {
		if f, _, ok := parseNumber(v); ok {
			for i, k := range p.fm.kpis {
				if k.no != nil && float64(*k.no) == f {
					return mainMatch{detail: i}
				}
			}
		}
	}
	objNorm := ""
	if v, ok := r.c[colObjective]; ok && !v.blank() {
		objNorm = norm(stripNumber(v.raw))
	}
	p.detailIndex()
	name := norm(r.name)
	var hits []int
	for i := range p.fm.kpis {
		if p.detailNorm[i] == name && (objNorm == "" || p.detailObjNorm[i] == objNorm) {
			hits = append(hits, i)
		}
	}
	if len(hits) == 1 {
		return mainMatch{detail: hits[0]}
	}
	if len(hits) > 1 {
		return none
	}
	var dbHits []*kpiState
	for _, o := range p.st.objectives {
		if objNorm != "" && norm(o.name) != objNorm && norm(stripNumber(o.name)) != objNorm {
			continue
		}
		for _, k := range o.kpis {
			if norm(k.vals.Name) == name {
				dbHits = append(dbHits, k)
			}
		}
	}
	if len(dbHits) == 1 {
		return mainMatch{detail: -1, db: dbHits[0]}
	}
	words := tokens(r.name)
	if len(words) >= 2 && len(dbHits) == 0 {
		hits = hits[:0]
		for i := range p.fm.kpis {
			if subset(words, p.detailTokens[i]) && (objNorm == "" || p.detailObjNorm[i] == objNorm) {
				hits = append(hits, i)
			}
		}
		if len(hits) == 1 {
			return mainMatch{detail: hits[0], fuzzy: true}
		}
	}
	return none
}

// unitHints: the "Satuan" of the "KPI Utama" row matching each "KPI
// Detail" row (used when a new KPI has no unit of its own).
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
			if kp == nil { // the KPI Detail row has an error
				e := &entity{kind: EntityKPI, key: "kpi:?/" + fr.name, name: fr.name}
				p.newRow(SheetKPIMain, fr.row, e).issue(SeverityError, "unknown_kpi", "A", "name",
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
				p.newRow(SheetKPIMain, fr.row, e).issue(SeverityError, "out_of_range", "", "monitoring_objective_no",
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
					kp.vals.Source = sourceCheckins
				}
				p.registerKPI(kp, key)
			}
		}
		r := p.newRow(SheetKPIMain, fr.row, kp.ent)
		if prev, dup := claimed[kp]; dup {
			r.issue(SeverityError, "duplicate_key", "A", "name", "Row "+strconv.Itoa(prev)+" already maps to this KPI.")
			continue
		}
		claimed[kp] = fr.row
		kp.mainRow = r
		if m.fuzzy {
			r.issue(SeverityWarning, codeMatchedFuzzy, "A", "name", `Matched to KPI "`+cut(kp.vals.Name, 200)+`" by its words; add "No KPI Detail" to be sure.`)
		}
		if created {
			if runes(fr.name) > maxNameLen {
				kp.fieldErr["name"] = true
				r.issue(SeverityError, "too_long", "A", "name", "At most 200 characters.")
			}
			p.applyCells(kp, r, fr.c, col, nil, true)
		} else {
			if v, ok := fr.c[colAggregate]; ok && !v.blank() {
				if a, ok := parseAggregation(v.raw); ok {
					kp.vals.Aggregation = a
				} else {
					kp.fieldErr["aggregation"] = true
					r.issue(SeverityError, "invalid_value", col(colAggregate), "aggregation", `Agregasi must be "Total", "Rata-rata" or "Terakhir".`)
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
		e := &entity{kind: EntityCheckin, key: "checkin:" + kp.obj.name + "/" + kp.vals.Name + "/" + per.Label, parentKey: ptr(kp.ent.key)}
		r := p.newRow(SheetKPIMain, fr.row, e)
		v, kind, ok := parseNumber(c)
		if !ok {
			e.name = per.Label
			r.issue(SeverityError, "invalid_number", col, "value", `"`+cut(trim(c.raw), 50)+`" is not a number.`)
			continue
		}
		v, scaled := inUnit(v, kind, pct)
		e.name = per.Label + " = " + strconv.FormatFloat(v, 'f', -1, 64)
		if scaled {
			r.issue(SeverityWarning, "percent_scaled", col, "value", "Read as "+strconv.FormatFloat(v, 'f', -1, 64)+"%.")
		}
		if (mi-1)%f.Months() != 0 {
			r.issue(SeverityError, "invalid_value", col, "period_start",
				monthLabels[mi-1]+" is not the start of a "+string(f)+" period; put the value in the first month of the period.")
			continue
		}
		if per.Start.After(p.today) {
			r.issue(SeverityError, "out_of_range", col, "period_start", per.Label+" has not started yet.")
			continue
		}
		cp := &checkinPlan{ent: e, kpi: kp, period: per, value: v}
		if kp.existing != nil {
			if cur, ok := kp.existing.checkins[per.Start]; ok {
				cp.existing = &cur
				e.id = ptr(cur.id)
				if cur.value != v {
					e.change("value")
				}
			}
		}
		kp.checkins = append(kp.checkins, cp)
		p.checkins = append(p.checkins, cp)
	}
}

// ---- finalize --------------------------------------------------------------------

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
		// Actual source: KPI Utama values make it a check-in KPI.
		switch {
		case kp.hasValues && kp.source != "" && kp.source != sourceCheckins:
			kp.fieldErr["actual_source"] = true
			r.issue(SeverityError, "invalid_value", "", "actual_source", `The KPI has monthly values in "KPI Utama" but "Sumber aktual" is not "Check-in".`)
		case kp.hasValues:
			kp.vals.Source = sourceCheckins
		case kp.source != "":
			kp.vals.Source = kp.source
		}
		if kp.vals.Source == sourceManual {
			if kp.fileActual != nil {
				kp.vals.Actual = kp.fileActual
			}
		} else {
			kp.vals.Actual = nil
		}
		if kp.vals.Aggregation == "" || !kp.vals.Aggregation.Valid() {
			unit := ""
			if kp.vals.Unit != nil {
				unit = *kp.vals.Unit
			}
			kp.vals.Aggregation = kpiperiod.DefaultAggregation(unit)
		}
		if !kp.vals.Frequency.Valid() {
			kp.vals.Frequency = kpiperiod.DefaultFrequency
		}
		if ex := kp.existing; ex != nil && len(ex.checkins) > 0 && ex.vals.Frequency != kp.vals.Frequency {
			kp.fieldErr["frequency"] = true
			r.issue(SeverityError, "kpi_frequency_locked", "", "frequency", "The KPI has check-ins; its frequency cannot change.")
		}
		p.validateKPI(kp, r)
		if ex := kp.existing; ex != nil {
			a, b := ex.vals, kp.vals
			for _, d := range []struct {
				f    string
				same bool
			}{
				{"name", a.Name == b.Name}, {"unit", eqS(a.Unit, b.Unit)}, {"baseline", eqF(a.Baseline, b.Baseline)},
				{"target", eqF(a.Target, b.Target)}, {"actual", eqF(a.Actual, b.Actual)}, {"direction", a.Direction == b.Direction},
				{"actual_source", a.Source == b.Source}, {"pic_id", eqID(a.PicID, b.PicID)}, {"frequency", a.Frequency == b.Frequency},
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

func (p *planner) validateKPI(kp *kpiPlan, r *rowRef) {
	v := kp.vals
	if v.Target != nil && !kp.fieldErr["target"] && !kp.fieldErr["baseline"] {
		b := 0.0
		if v.Baseline != nil {
			b = *v.Baseline
		}
		switch {
		case *v.Target == b:
			kp.fieldErr["target"] = true
			r.issue(SeverityError, "target_equals_baseline", "", "target", "The target must differ from the baseline.")
		case (v.Direction == directionHigher && *v.Target < b) || (v.Direction == directionLower && *v.Target > b):
			kp.fieldErr["target"] = true
			r.issue(SeverityError, "direction_mismatch", "", "target", `The target must be above the baseline for "Min" and below it for "Maks".`)
		}
	}
	if v.Source == sourceTasksPct {
		for _, x := range []struct {
			f string
			v *float64
		}{{"baseline", v.Baseline}, {"target", v.Target}} {
			if x.v != nil && (*x.v < 0 || *x.v > 100) && !kp.fieldErr[x.f] {
				kp.fieldErr[x.f] = true
				r.issue(SeverityError, "out_of_range", "", x.f, "Must be 0 to 100 for \"Task selesai (%)\".")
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
		TrackingOnly: v.TrackingOnly, Actual: v.Actual,
	}) {
		if kp.fieldErr[fe.Field] || kp.fieldErr[strings.Split(fe.Field, ".")[0]] {
			continue
		}
		kp.fieldErr[fe.Field] = true
		r.issue(SeverityError, fe.Code, "", fe.Field, fe.Message)
	}
}

// planWeights: KPI limit and weights per objective. A "Bobot" for every
// scored KPI of the objective sets those weights (total 100); otherwise a
// new scored KPI or a scored⇄monitoring change resets the scored KPIs to
// an equal split (as createKpi does); else weights stay.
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
					kp.row().issue(SeverityError, "kpi_limit_reached", "", "name", "An objective has at most 50 KPIs.")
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
				it.kp.row().issue(SeverityError, codeWeightsNot100, "", "weight",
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
				continue // not in the file: the commit's resplit sets it
			}
			if it.kp.existing != nil && it.kp.existing.vals.Weight != want[i] {
				it.kp.ent.change("weight")
			}
			it.kp.vals.Weight = want[i]
		}
	}
}

// objOrderAll: every objective with planned KPIs (file order, then the
// implicit ones).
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
