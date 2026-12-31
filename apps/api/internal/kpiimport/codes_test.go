package kpiimport

import (
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"
	"uuid"
)

func TestEveryIssueCodeIsDocumentedAndUsedByName(t *testing.T) {
	spec, err := os.ReadFile("../../openapi.yaml")
	if err != nil {
		t.Fatal(err)
	}
	block := regexp.MustCompile(`(?s)\n    ImportIssueCode:\n      type: string\n      enum:\n(.*?)\n      description:`).FindSubmatch(spec)
	if block == nil {
		t.Fatal("ImportIssueCode not found in openapi.yaml")
	}
	var documented []string
	for line := range strings.SplitSeq(string(block[1]), "\n") {
		documented = append(documented, strings.TrimPrefix(strings.TrimSpace(line), "- "))
	}

	files, err := filepath.Glob("*.go")
	if err != nil {
		t.Fatal(err)
	}
	codeArgument := map[string]int{"issue": 1, "issueAbout": 1, "fileIssue": 1, "fileWarn": 0, "fileWarnAbout": 0, "fail": 1}
	declared, used := map[string]string{}, map[string]bool{}
	fset := token.NewFileSet()
	for _, name := range files {
		if strings.HasSuffix(name, "_test.go") {
			continue
		}
		file, err := parser.ParseFile(fset, name, nil, 0)
		if err != nil {
			t.Fatal(err)
		}
		ast.Inspect(file, func(n ast.Node) bool {
			switch n := n.(type) {
			case *ast.ValueSpec:
				if typ, ok := n.Type.(*ast.Ident); ok && typ.Name == "IssueCode" && len(n.Values) == 1 {
					lit, ok := n.Values[0].(*ast.BasicLit)
					if !ok {
						t.Fatalf("%s is not a literal", n.Names[0].Name)
					}
					value, err := strconv.Unquote(lit.Value)
					if err != nil {
						t.Fatal(err)
					}
					declared[n.Names[0].Name] = value
					return false
				}
			case *ast.CallExpr:
				called := ""
				switch f := n.Fun.(type) {
				case *ast.SelectorExpr:
					called = f.Sel.Name
				case *ast.Ident:
					called = f.Name
				}
				if at, ok := codeArgument[called]; ok && at < len(n.Args) {
					if _, literal := n.Args[at].(*ast.BasicLit); literal {
						t.Errorf("%s: %s takes a code constant, not a literal", fset.Position(n.Pos()), called)
					}
				}
			case *ast.Ident:
				used[n.Name] = true
			}
			return true
		})
	}
	var codes []string
	for name, value := range declared {
		codes = append(codes, value)
		if !used[name] {
			t.Errorf("%s is never used", name)
		}
	}
	slices.Sort(codes)
	slices.Sort(documented)
	if !slices.Equal(codes, documented) {
		t.Errorf("codes differ from ImportIssueCode in openapi.yaml:\n go   %v\n yaml %v", codes, documented)
	}
}

func bookOf(sheets map[string][][]string) *workbook {
	wb := &workbook{sheets: map[string]*sheet{}}
	for name, rows := range sheets {
		s := visionSheet(rows...).sheets[SheetObjectives]
		s.name = name
		wb.sheets[name] = s
	}
	return wb
}

func issuesOf(t *testing.T, st *state, wb *workbook) map[IssueCode]string {
	t.Helper()
	pl := newPlanner(st, parseFile(wb), Options{Year: 2027, MonitoringObjectiveNo: 1}, time.Date(2027, 2, 15, 0, 0, 0, 0, time.UTC))
	pl.build()
	res := pl.result(true, false)
	out := map[IssueCode]string{}
	add := func(issues []Issue) {
		for _, i := range issues {
			out[i.Code] = ""
			if i.Value != nil {
				out[i.Code] = *i.Value
			}
		}
	}
	add(res.Issues)
	for _, r := range res.Rows {
		add(r.Issues)
	}
	return out
}

func TestEachCauseHasItsOwnCodeAndDetail(t *testing.T) {
	people := []person{
		{id: uuid.New(), email: "a@example.test", name: "Sari"},
		{id: uuid.New(), email: "b@example.test", name: "Sari"},
	}
	objectives := [][]string{{"Bagian", "Pernyataan"}, {"Misi 1: Toko", "Toko ramai."}, nil, {"Objective", "Pernyataan", "Misi"}, {"1. Laris", "", "Misi 1"}}
	detail := func(header, row []string) map[string][][]string {
		return map[string][][]string{SheetObjectives: objectives, SheetKPIDetail: {append([]string{"No", "Objective", "KPI"}, header...), append([]string{"1", "Laris", "Roti"}, row...)}}
	}
	long := strings.Repeat("a", 201)
	for name, c := range map[string]struct {
		sheets map[string][][]string
		code   IssueCode
		value  string
	}{
		"no known sheet":        {map[string][][]string{}, codeSheetsMissing, ""},
		"one sheet missing":     {map[string][][]string{SheetObjectives: objectives, SheetKPIDetail: {{"Objective", "KPI"}}}, codeSheetMissing, SheetKPIMain},
		"no detail header":      {map[string][][]string{SheetKPIDetail: {{"x"}}}, codeHeaderMissing, ""},
		"no month header":       {map[string][][]string{SheetKPIMain: {{"x"}}}, codeMonthsHeaderMissing, ""},
		"mission number twice":  {map[string][][]string{SheetObjectives: {{"Bagian", "Pernyataan"}, {"Misi 2: A", "a"}, {"Misi 2: B", "b"}}}, codeMissionNumberDuplicate, "2"},
		"objective twice":       {map[string][][]string{SheetObjectives: append(slices.Clone(objectives), []string{"2. Laris", "", "Misi 1"})}, codeObjectiveDuplicate, ""},
		"objective name long":   {map[string][][]string{SheetObjectives: append(slices.Clone(objectives), []string{"2. " + long, "", "Misi 1"})}, codeObjectiveNameTooLong, "200"},
		"unknown mission":       {map[string][][]string{SheetObjectives: append(slices.Clone(objectives), []string{"2. Baru", "", "Misi 9"})}, codeUnknownMission, "Misi 9"},
		"unknown objective":     {map[string][][]string{SheetObjectives: objectives, SheetKPIDetail: {{"Objective", "KPI", "Target Numerik"}, {"Lain", "Roti", "5"}}}, codeUnknownObjective, "Lain"},
		"KPI without a name":    {map[string][][]string{SheetObjectives: objectives, SheetKPIDetail: {{"Objective", "KPI", "Target Numerik"}, {"Laris", "", "5"}}}, codeKPIEmpty, ""},
		"KPI twice":             {map[string][][]string{SheetObjectives: objectives, SheetKPIDetail: {{"Objective", "KPI"}, {"Laris", "Roti"}, {"Laris", "Roti"}}}, codeKPIDuplicate, ""},
		"KPI name long":         {map[string][][]string{SheetObjectives: objectives, SheetKPIDetail: {{"Objective", "KPI"}, {"Laris", long}}}, codeKPINameTooLong, "200"},
		"not a number":          {detail([]string{"Target Numerik"}, []string{"banyak"}), codeInvalidNumber, "banyak"},
		"number too large":      {detail([]string{"Target Numerik"}, []string{"9000000000000"}), codeNumberTooLarge, "9000000000000"},
		"direction":             {detail([]string{"Arah"}, []string{"Samping"}), codeDirectionInvalid, "Samping"},
		"frequency":             {detail([]string{"Frekuensi"}, []string{"Harian"}), codeFrequencyInvalid, "Harian"},
		"aggregation":           {detail([]string{"Agregasi"}, []string{"Median"}), codeAggregationInvalid, "Median"},
		"monitored only":        {detail([]string{"Hanya dipantau"}, []string{"Mungkin"}), codeTrackingOnlyInvalid, "Mungkin"},
		"source":                {detail([]string{"Sumber aktual"}, []string{"Manual"}), codeSourceInvalid, "Manual"},
		"weight":                {detail([]string{"Bobot"}, []string{"0.5"}), codeWeightInvalid, "0.5"},
		"unit long":             {detail([]string{"Satuan"}, []string{long}), codeUnitTooLong, "50"},
		"target is baseline":    {detail([]string{"Target Numerik", "Baseline", "Arah"}, []string{"5", "5", "Min"}), codeTargetEqualsBaseline, "5"},
		"minimum below":         {detail([]string{"Target Numerik", "Baseline", "Arah"}, []string{"3", "5", "Min"}), codeTargetBelowBaseline, "5"},
		"maximum above":         {detail([]string{"Target Numerik", "Baseline", "Arah"}, []string{"9", "5", "Maks"}), codeTargetAboveBaseline, "5"},
		"maximum, no baseline":  {detail([]string{"Target Numerik", "Arah"}, []string{"9", "Maks"}), codeMaximumWithoutBaseline, ""},
		"target over 100":       {detail([]string{"Target Numerik", "Sumber aktual"}, []string{"120", "Task selesai (%)"}), codeTargetNotPercent, "120"},
		"weights total":         {detail([]string{"Target Numerik", "Bobot"}, []string{"5", "90"}), codeWeightsNot100, "90"},
		"same name twice (PIC)": {detail([]string{"PIC"}, []string{"Sari"}), codePICAmbiguous, "Sari"},
		"PIC not a member":      {detail([]string{"PIC"}, []string{"Bima"}), codePICNotFound, "Bima"},
		"too many PICs":         {detail([]string{"PIC"}, []string{strings.Repeat("X, ", 11)}), codePICTooMany, "10"},
		"month in the future":   {withMonths(objectives, []string{"Laris", "Roti", "", "", "", "7"}), codePeriodNotStarted, "2027-03"},
	} {
		got := issuesOf(t, &state{divisionID: uuid.New(), divName: "Toko", people: people}, bookOf(c.sheets))
		if value, ok := got[c.code]; !ok || value != c.value {
			t.Errorf("%s: %s = %q (present %v), want %q; all %q", name, c.code, value, ok, c.value, got)
		}
	}
}

func withMonths(objectives [][]string, main []string) map[string][][]string {
	return map[string][][]string{
		SheetObjectives: objectives,
		SheetKPIDetail:  {{"Objective", "KPI"}, {"Laris", "Roti"}},
		SheetKPIMain:    {{"KPI Utama", "Objective", "Satuan", "Jan", "Feb", "Mar"}, {main[1], main[0], main[2], main[3], main[4], main[5]}},
	}
}
