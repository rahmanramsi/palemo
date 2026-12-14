package kpiimport

import (
	"testing"
	"time"
	"uuid"
)

// visionSheet builds a "Visi Misi Objective" sheet from rows of cells.
func visionSheet(rows ...[]string) *workbook {
	s := &sheet{name: SheetObjectives}
	for _, r := range rows {
		var cs []cell
		for _, v := range r {
			cs = append(cs, cell{raw: v})
		}
		s.rows = append(s.rows, cs)
	}
	return &workbook{sheets: map[string]*sheet{SheetObjectives: s}}
}

func TestFileDivisionDetection(t *testing.T) {
	for title, want := range map[string]string{
		"Business Development: Visi, Misi, dan Objective 2027": "Business Development",
		"  Operations - Jakarta: Visi, Misi dan Objective":     "Operations - Jakarta",
		"Visi Misi Objective":                                  "",
		"Ringkasan Status per Objective":                       "",
	} {
		fm := parseFile(visionSheet([]string{title}, nil, []string{"Bagian", "Pernyataan"}, []string{"Visi", "V"}))
		if fm.division != want {
			t.Errorf("%q → %q, want %q", title, fm.division, want)
		}
	}
}

func planFor(t *testing.T, divName string, missions []missionState, wb *workbook) Result {
	t.Helper()
	st := &state{divisionID: uuid.New(), divName: divName, missions: missions}
	pl := newPlanner(st, parseFile(wb), Options{Year: 2027, MonitoringObjectiveNo: 1}, time.Date(2027, 1, 1, 0, 0, 0, 0, time.UTC))
	pl.build()
	return pl.result(true, false)
}

func hasIssue(is []Issue, code string) bool {
	for _, i := range is {
		if i.Code == code {
			return true
		}
	}
	return false
}

func TestDivisionMismatchWarning(t *testing.T) {
	wb := visionSheet([]string{"Business  development: Visi, Misi, dan Objective 2027"})
	res := planFor(t, "Business Development", nil, wb)
	if res.FileDivision == nil || *res.FileDivision != "Business  development" || hasIssue(res.Issues, CodeDivisionMismatch) {
		t.Fatalf("same division (normalized): %+v", res)
	}
	res = planFor(t, "Operations", nil, wb)
	if !hasIssue(res.Issues, CodeDivisionMismatch) || !res.Summary.CanCommit || res.Summary.WarningCount == 0 {
		t.Fatalf("mismatch: %+v", res)
	}
	if res = planFor(t, "Operations", nil, visionSheet([]string{"Visi Misi Objective"})); res.FileDivision != nil || hasIssue(res.Issues, CodeDivisionMismatch) {
		t.Fatalf("no division: %+v", res)
	}
}

func TestMissionMatchingTextThenNumber(t *testing.T) {
	a, b, c := uuid.New(), uuid.New(), uuid.New()
	stored := []missionState{
		{id: a, position: 1, text: "Budaya: Menanamkan cara pikir"},
		{id: b, position: 2, text: "Kapabilitas: Menyiapkan orang"},
		{id: c, position: 3, text: "Lama: teks lama"},
	}
	wb := visionSheet(
		[]string{"Bagian", "Pernyataan"},
		[]string{"Misi 1: Kapabilitas", "menyiapkan   ORANG"},    // text of mission 2 → matched by text, unchanged
		[]string{"Misi 2: Budaya", "Menanamkan cara pikir baru"}, // title of mission 1 → update
		[]string{"Misi 3: Baru", "Teks baru"},                    // number 3 → update with previous text
	)
	res := planFor(t, "D", stored, wb)
	got := map[string]Row{}
	for _, r := range res.Rows {
		got[r.Key] = r
	}
	if r := got["mission:1"]; r.ID == nil || *r.ID != b || r.Status != StatusUpdate || r.PreviousName == nil {
		// normalized text equal → matched; stored spacing/case differs → text update
		t.Fatalf("mission 1: %+v", r)
	}
	if r := got["mission:2"]; r.ID == nil || *r.ID != a || r.Status != StatusUpdate || r.PreviousName == nil || *r.PreviousName != stored[0].text {
		t.Fatalf("mission 2: %+v", r)
	}
	if r := got["mission:3"]; r.ID == nil || *r.ID != c || r.Status != StatusUpdate || r.PreviousName == nil || *r.PreviousName != "Lama: teks lama" || r.Name != "Baru: Teks baru" {
		t.Fatalf("mission 3: %+v", r)
	}
	// Exact text → unchanged, no previous name.
	res = planFor(t, "D", stored[:1], visionSheet([]string{"Bagian", "Pernyataan"}, []string{"Misi 1: Budaya", "Menanamkan cara pikir"}))
	if r := res.Rows[0]; r.Status != StatusUnchanged || r.PreviousName != nil {
		t.Fatalf("unchanged: %+v", r)
	}
}

// F1: a vision or mission filled into a division that had none is a create,
// not an update; changing a stored vision stays an update.
func TestEmptyVisionAndMissionsAreCreated(t *testing.T) {
	wb := func() *workbook {
		return visionSheet(
			[]string{"Bagian", "Pernyataan"},
			[]string{"Visi", "Visi baru"},
			[]string{"Misi 1: Budaya", "Menanamkan cara pikir"},
		)
	}
	rowsOf := func(res Result) map[string]Row {
		got := map[string]Row{}
		for _, r := range res.Rows {
			got[r.Key] = r
		}
		return got
	}
	for _, stored := range []*string{nil, ptr("")} {
		pl := newPlanner(&state{divisionID: uuid.New(), divName: "D", vision: stored}, parseFile(wb()),
			Options{Year: 2027, MonitoringObjectiveNo: 1}, time.Date(2027, 1, 1, 0, 0, 0, 0, time.UTC))
		pl.build()
		res := pl.result(true, false)
		got := rowsOf(res)
		if r := got["vision"]; r.Status != StatusCreate || r.ID != nil || r.PreviousName != nil || len(r.ChangedFields) != 0 {
			t.Fatalf("vision (stored %v): %+v", stored, r)
		}
		if r := got["mission:1"]; r.Status != StatusCreate || r.ID != nil {
			t.Fatalf("mission: %+v", r)
		}
		if !pl.visionWrites() {
			t.Fatal("a filled vision must be written by the commit")
		}
		for _, e := range res.Summary.Entities {
			if e.Entity == EntityVision && (e.Create != 1 || e.Update != 0) {
				t.Fatalf("vision count: %+v", e)
			}
		}
		// After a commit the row names the division.
		if r := rowsOf(pl.result(false, true))["vision"]; r.ID == nil || *r.ID != pl.st.divisionID || r.Status != StatusCreate {
			t.Fatalf("committed vision: %+v", r)
		}
	}
	pl := newPlanner(&state{divisionID: uuid.New(), divName: "D", vision: ptr("Visi lama")}, parseFile(wb()),
		Options{Year: 2027, MonitoringObjectiveNo: 1}, time.Date(2027, 1, 1, 0, 0, 0, 0, time.UTC))
	pl.build()
	if r := rowsOf(pl.result(true, false))["vision"]; r.Status != StatusUpdate || r.PreviousName == nil || *r.PreviousName != "Visi lama" || r.ID == nil {
		t.Fatalf("changed vision: %+v", r)
	}
}
