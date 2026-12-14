package server

import (
	"bufio"
	"go/ast"
	"go/parser"
	"go/token"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"testing"
)

// TestFieldErrorCodesDocumented is the parity guard for errors[].code
// (ProblemFieldError.code): every string literal the server passes as a
// field-error code — ValidationError.Add(field, "<code>", msg) or
// FieldError{Code: "<code>"} — must be listed in the ProblemFieldError.code
// description of openapi.yaml. Problem-level codes (Code* constants) are
// covered by TestFeatureProblemCodesDocumented and the platform test.
func TestFieldErrorCodesDocumented(t *testing.T) {
	t.Parallel()
	documented := fieldErrorCodes(t, specFile)
	emitted := map[string]string{}
	fset := token.NewFileSet()
	err := filepath.WalkDir("..", func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() {
			if d.Name() == "gen" || d.Name() == "testdata" {
				return filepath.SkipDir
			}
			return nil
		}
		if !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
			return nil
		}
		af, err := parser.ParseFile(fset, path, nil, parser.SkipObjectResolution)
		if err != nil {
			return err
		}
		ast.Inspect(af, func(n ast.Node) bool {
			switch x := n.(type) {
			case *ast.CallExpr:
				sel, ok := x.Fun.(*ast.SelectorExpr)
				if !ok || sel.Sel.Name != "Add" || len(x.Args) != 3 {
					return true
				}
				if s, ok := strLit(x.Args[1]); ok {
					emitted[s] = fset.Position(x.Pos()).String()
				}
			case *ast.KeyValueExpr:
				if k, ok := x.Key.(*ast.Ident); ok && k.Name == "Code" {
					if s, ok := strLit(x.Value); ok && isFieldErrorLit(af, x) {
						emitted[s] = fset.Position(x.Pos()).String()
					}
				}
			}
			return true
		})
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(emitted) < 5 {
		t.Fatalf("only %d field-error codes found; scanner broken?", len(emitted))
	}
	var missing []string
	for code, where := range emitted {
		if !documented[code] {
			missing = append(missing, code+" ("+where+")")
		}
	}
	sort.Strings(missing)
	for _, m := range missing {
		t.Errorf("field-error code not documented in openapi.yaml ProblemFieldError.code: %s", m)
	}
}

var snakeCode = regexp.MustCompile(`^[a-z][a-z0-9_]*$`)

func strLit(e ast.Expr) (string, bool) {
	lit, ok := e.(*ast.BasicLit)
	if !ok || lit.Kind != token.STRING {
		return "", false
	}
	s, err := strconv.Unquote(lit.Value)
	if err != nil || !snakeCode.MatchString(s) {
		return "", false
	}
	return s, true
}

// isFieldErrorLit reports whether kv sits in a FieldError composite literal.
func isFieldErrorLit(af *ast.File, kv *ast.KeyValueExpr) bool {
	found := false
	ast.Inspect(af, func(n ast.Node) bool {
		cl, ok := n.(*ast.CompositeLit)
		if !ok || found {
			return !found
		}
		for _, el := range cl.Elts {
			if el == kv {
				name := ""
				switch t := cl.Type.(type) {
				case *ast.SelectorExpr:
					name = t.Sel.Name
				case *ast.Ident:
					name = t.Name
				case nil:
					name = "FieldError" // element of []apperr.FieldError{{...}}
				}
				found = name == "FieldError"
			}
		}
		return !found
	})
	return found
}

// fieldErrorCodes extracts the backticked codes from the description of
// components/schemas/ProblemFieldError.
func fieldErrorCodes(t *testing.T, path string) map[string]bool {
	t.Helper()
	f, err := os.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	tick := regexp.MustCompile("`([a-z][a-z0-9_]*)`")
	codes := map[string]bool{}
	in := false
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 0, 64<<10), 1<<20)
	for sc.Scan() {
		line := sc.Text()
		if strings.HasPrefix(line, "    ") && !strings.HasPrefix(line, "     ") {
			in = strings.TrimSpace(line) == "ProblemFieldError:"
			continue
		}
		if in {
			for _, m := range tick.FindAllStringSubmatch(line, -1) {
				codes[m[1]] = true
			}
		}
	}
	if err := sc.Err(); err != nil {
		t.Fatal(err)
	}
	if len(codes) < 5 {
		t.Fatalf("only %d codes in ProblemFieldError; extractor broken?", len(codes))
	}
	return codes
}
