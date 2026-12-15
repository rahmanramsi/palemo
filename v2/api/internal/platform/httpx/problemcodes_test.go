package httpx_test

import (
	"bufio"
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"testing"
)

var problemCodeDirs = []string{
	".",
	"../health",
	"../ratelimit",
	"../pagination",
	"../middleware",
	"../../api/apicodec",
}

var pendingContract = map[string]string{}

func TestEveryEmittedProblemCodeIsDocumentedInContract(t *testing.T) {
	t.Parallel()
	documented, patterns := contractCodes(t, filepath.Join("..", "..", "..", "openapi.yaml"))
	if len(documented) < 10 {
		t.Fatalf("only %d codes found in openapi.yaml components/responses; extractor broken?", len(documented))
	}
	isDocumented := func(code string) bool {
		if documented[code] {
			return true
		}
		for _, re := range patterns {
			if re.MatchString(code) {
				return true
			}
		}
		return false
	}

	emitted := serverCodes(t)
	if len(emitted) < 10 {
		t.Fatalf("only %d server codes found; scanner broken?", len(emitted))
	}
	var missing []string
	for code, where := range emitted {
		_, pending := pendingContract[code]
		switch doc := isDocumented(code); {
		case !doc && !pending:
			missing = append(missing, code+" ("+where+")")
		case doc && pending:
			t.Errorf("%q is now documented in openapi.yaml: remove it from pendingContract", code)
		}
	}
	sort.Strings(missing)
	for _, m := range missing {
		t.Errorf("problem code not documented in openapi.yaml components/responses: %s", m)
	}
}

var backticked = regexp.MustCompile("`([a-z][a-z0-9_<>]*)`")

func contractCodes(t *testing.T, path string) (map[string]bool, []*regexp.Regexp) {
	t.Helper()
	f, err := os.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()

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
		if !inResponses {
			continue
		}
		for _, m := range backticked.FindAllStringSubmatch(line, -1) {
			c := m[1]
			if strings.Contains(c, "<") {
				expr := regexp.MustCompile(`<[a-z_]+>`).ReplaceAllString(regexp.QuoteMeta(c), `[a-z0-9_]+`)
				patterns = append(patterns, regexp.MustCompile("^"+expr+"$"))
				continue
			}
			codes[c] = true
		}
	}
	if err := sc.Err(); err != nil {
		t.Fatal(err)
	}
	return codes, patterns
}

func serverCodes(t *testing.T) map[string]string {
	t.Helper()
	out := map[string]string{}
	fset := token.NewFileSet()
	for _, dir := range problemCodeDirs {
		matches, err := filepath.Glob(filepath.Join(dir, "*.go"))
		if err != nil {
			t.Fatal(err)
		}
		for _, file := range matches {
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
						out[v] = af.Name.Name + "." + name.Name
					}
				}
			}
		}
	}
	return out
}
