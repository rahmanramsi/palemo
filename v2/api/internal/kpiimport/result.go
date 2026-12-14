package kpiimport

import "slices"

const (
	maxKeyLen     = 1000
	maxRowNameLen = 4000
	maxChanged    = 30
)

// result renders the plan as the contract ObjectiveImport.
func (p *planner) result(dryRun, committed bool) Result {
	res := Result{
		DivisionID: p.st.divisionID, Year: int32(p.opts.Year), //nolint:gosec // 2000..2100
		FileYear: p.fm.fileYear, DryRun: dryRun, Committed: committed,
		Rows: []Row{}, Issues: []Issue{},
	}
	if p.fm.division != "" {
		res.FileDivision = ptr(p.fm.division)
	}
	if p.monitorUsed {
		n := int32(max(p.opts.MonitoringObjectiveNo, 1)) //nolint:gosec // ≤ 200
		res.MonitoringObjectiveNo = &n
	}
	type counter struct{ create, update, unchanged, errors int32 }
	counts := map[Entity]*counter{}
	seen := map[*entity]bool{}
	var errs, warns int32
	count := func(is []Issue) {
		for _, i := range is {
			if i.Severity == SeverityError {
				errs++
			} else {
				warns++
			}
		}
	}
	fileIssues := slices.Clone(p.fileIssues)
	for i, r := range p.rows {
		count(r.issues)
		st := r.ent.status()
		if !seen[r.ent] {
			seen[r.ent] = true
			c := counts[r.ent.kind]
			if c == nil {
				c = &counter{}
				counts[r.ent.kind] = c
			}
			switch st {
			case StatusCreate:
				c.create++
			case StatusUpdate:
				c.update++
			case StatusUnchanged:
				c.unchanged++
			default:
				c.errors++
			}
		}
		if i >= MaxRows {
			continue
		}
		row := Row{
			Sheet: r.sheet, Row: int32(r.row), Entity: r.ent.kind, Status: st, //nolint:gosec // ≤ 1048576
			Key: cut(r.ent.key, maxKeyLen), Name: cut(r.ent.name, maxRowNameLen),
			ChangedFields: []string{}, Issues: []Issue{},
		}
		if r.ent.parentKey != nil {
			row.ParentKey = ptr(cut(*r.ent.parentKey, maxKeyLen))
		}
		// A vision filled into an empty division (create) has no record id
		// in a preview, like every create row; after a commit it is the
		// division's id.
		if st != StatusError && r.ent.id != nil && (!r.ent.fill || committed) {
			row.ID = ptr(*r.ent.id)
		}
		if st == StatusUpdate {
			row.ChangedFields = append(row.ChangedFields, r.ent.changed[:min(len(r.ent.changed), maxChanged)]...)
			if r.ent.prev != nil {
				row.PreviousName = ptr(cut(*r.ent.prev, maxRowNameLen))
			}
		}
		row.Issues = append(row.Issues, r.issues[:min(len(r.issues), MaxRowIssues)]...)
		res.Rows = append(res.Rows, row)
	}
	if len(p.rows) > MaxRows {
		fileIssues = append(fileIssues, Issue{Severity: SeverityError, Code: "too_many_rows",
			Message: "The file maps to more than 10000 records; split it."})
	}
	count(fileIssues)
	res.Issues = append(res.Issues, fileIssues[:min(len(fileIssues), MaxFileIssues)]...)
	for _, e := range Entities {
		if c := counts[e]; c != nil {
			res.Summary.Entities = append(res.Summary.Entities, EntityCount{Entity: e, Create: c.create, Update: c.update, Unchanged: c.unchanged, Errors: c.errors})
		}
	}
	if res.Summary.Entities == nil {
		res.Summary.Entities = []EntityCount{}
	}
	res.Summary.ErrorCount, res.Summary.WarningCount = errs, warns
	res.Summary.CanCommit = errs == 0
	return res
}
