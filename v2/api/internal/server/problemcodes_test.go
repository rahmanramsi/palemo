package server

import (
	"bufio"
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"testing"
)

// Problem-code parity for the feature packages (wave 2+). The platform test
// (internal/platform/httpx TestProblemCodesDocumented) scans the platform
// packages; this one scans the packages that emit business problem codes,
// so a new Code* constant there must be documented in openapi.yaml.
var featureCodeDirs = []string{
	"../api/handlers",
	"../authz",
	"../auth",
	"../audit",
	"../idempotency",
	"../org",
	"../users",
	"../web",
	"../objectives",
	"../projects",
	"../tasks",
	"../progress",
	"../reviews",
	"../timetracking",
	"../knowledge",
	"../auditview",
	// Wave 5.
	"../dashboard",
	"../ecopa/config",
	"../ecopa/registration",
	"../ecopa/webhook",
	"../ecopa/oidcrp",
	"../ecopa/onboarding",
	"../ecopa/logout",
	"../ecopa/reconcile",
	"../ecopa/platformadmin",
	"../ecopa/maintenance",
	"../ecopa/cli",
	// Package 5 (KPI check-ins, Excel import).
	"../kpiimport",
	"../kpiperiod",
}

// featurePending: emitted but deliberately undocumented (reported as a
// DEVIATION; needs an additive contract change or removal).
var featurePending = map[string]string{}

func TestFeatureProblemCodesDocumented(t *testing.T) {
	t.Parallel()
	documented, patterns := contractProblemCodes(t, specFile)
	emitted := map[string]string{}
	fset := token.NewFileSet()
	for _, dir := range featureCodeDirs {
		files, err := filepath.Glob(filepath.Join(dir, "*.go"))
		if err != nil {
			t.Fatal(err)
		}
		for _, file := range files {
			if strings.HasSuffix(file, "_test.go") {
				continue
			}
			af, err := parser.ParseFile(fset, file, nil, parser.SkipObjectResolution)
			if err != nil {
				t.Fatal(err)
			}
			for _, decl := range af.Decls {
				gd, ok := decl.(*ast.GenDecl)
				if !ok || gd.Tok != token.CONST {
					continue
				}
				for _, spec := range gd.Specs {
					vs, ok := spec.(*ast.ValueSpec)
					if !ok {
						continue
					}
					for i, name := range vs.Names {
						if !strings.HasPrefix(name.Name, "Code") || i >= len(vs.Values) {
							continue
						}
						lit, ok := vs.Values[i].(*ast.BasicLit)
						if !ok || lit.Kind != token.STRING {
							continue
						}
						v, err := strconv.Unquote(lit.Value)
						if err != nil {
							t.Fatal(err)
						}
						emitted[v] = af.Name.Name + "." + name.Name
					}
				}
			}
		}
	}
	if len(emitted) < 5 {
		t.Fatalf("only %d feature problem codes found; scanner broken?", len(emitted))
	}
	for code, where := range emitted {
		doc := documented[code]
		for _, re := range patterns {
			doc = doc || re.MatchString(code)
		}
		_, pending := featurePending[code]
		switch {
		case !doc && !pending:
			t.Errorf("problem code %q (%s) is not documented in openapi.yaml components/responses", code, where)
		case doc && pending:
			t.Errorf("%q is now documented: remove it from featurePending", code)
		}
	}
}

// contractProblemCodes extracts backticked codes from openapi.yaml. Unlike
// the platform test (components/responses only), business codes are
// accepted where the contract documents them: in the response section or in
// the description of the operation/schema that triggers them (e.g.
// `cannot_modify_self` on UserUpdate). `<entity>_x` placeholders in
// components/responses become patterns.
func contractProblemCodes(t *testing.T, path string) (map[string]bool, []*regexp.Regexp) {
	t.Helper()
	f, err := os.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	tick := regexp.MustCompile("`([a-z][a-z0-9_<>]*)`")
	ph := regexp.MustCompile(`<[a-z_]+>`)
	codes := map[string]bool{}
	var patterns []*regexp.Regexp
	inComponents, inResponses := false, false
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 0, 64<<10), 1<<20)
	for sc.Scan() {
		line := sc.Text()
		switch {
		case strings.HasPrefix(line, "components:"):
			inComponents = true
			continue
		case len(line) > 0 && line[0] != ' ' && line[0] != '#':
			inComponents, inResponses = false, false
			continue
		case inComponents && strings.HasPrefix(line, "  ") && len(line) > 2 && line[2] != ' ':
			inResponses = strings.HasPrefix(line, "  responses:")
			continue
		}
		for _, m := range tick.FindAllStringSubmatch(line, -1) {
			if !inResponses && strings.Contains(m[1], "<") {
				continue
			}
			if strings.Contains(m[1], "<") {
				patterns = append(patterns, regexp.MustCompile("^"+ph.ReplaceAllString(regexp.QuoteMeta(m[1]), `[a-z0-9_]+`)+"$"))
				continue
			}
			codes[m[1]] = true
		}
	}
	if err := sc.Err(); err != nil {
		t.Fatal(err)
	}
	if len(codes) < 10 {
		t.Fatalf("only %d codes in openapi.yaml components/responses; extractor broken?", len(codes))
	}
	return codes, patterns
}
