package server

import (
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"maps"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"testing"
)

const auditLabelsFile = "../../../web/src/features/audit/labels.ts"

func TestEveryAuditActionHasLabel(t *testing.T) {
	t.Parallel()
	src := parseAuditSource(t, "..", "../../cmd")
	recorded := src.recordedActions(t)
	if len(recorded) < 60 {
		t.Fatalf("only %d audit actions found; scanner broken?", len(recorded))
	}
	labels := auditActionLabels(t)
	if len(labels) < 60 {
		t.Fatalf("only %d audit action labels found in %s; scanner broken?", len(labels), auditLabelsFile)
	}
	for _, action := range slices.Sorted(maps.Keys(recorded)) {
		if !labels[action] {
			t.Errorf("%s: audit action %q has no label: add it to actionLabels in apps/web/src/features/audit/labels.ts with its Indonesian translation",
				recorded[action], action)
		}
	}
}

func TestAuditActionScannerFollowsIndirectActions(t *testing.T) {
	t.Parallel()
	const source = `package sample
const Named = "a.const"
var byEvent = map[string]string{"x": "a.map_one", "y": "a.map_two"}
func record(action string) { audit.Record(audit.Event{Action: action}) }
func wrap(action string) { record(action) }
func callers() {
	record("a.direct")
	wrap(Named)
	record(byEvent[name])
}
func local(on bool) {
	action, n := "a.off", 1
	if on { action = "a.on" }
	audit.RecordMany([]audit.Event{{Action: action}, {Action: "a.elided"}})
}
`
	src := &auditSource{fset: token.NewFileSet(), packages: map[string]*auditPackage{}}
	src.add(t, "sample/sample.go", source)
	got := slices.Sorted(maps.Keys(src.recordedActions(t)))
	want := []string{"a.const", "a.direct", "a.elided", "a.map_one", "a.map_two", "a.off", "a.on"}
	if !slices.Equal(got, want) {
		t.Errorf("actions = %v, want %v", got, want)
	}
	for _, body := range []string{
		`func f(name string) { audit.Record(audit.Event{Action: "a." + name}) }`,
		`func f(name string) { audit.Record(audit.Event{Action: name}) }`,
		`func f() { audit.Record(audit.Event{EntityType: "a"}) }`,
	} {
		src := &auditSource{fset: token.NewFileSet(), packages: map[string]*auditPackage{}}
		src.add(t, "sample/sample.go", "package sample\n"+body)
		if _, problems := src.scan(); len(problems) == 0 {
			t.Errorf("no problem reported for %s", body)
		}
	}
}

type auditPackage struct {
	name   string
	files  []*ast.File
	values map[string]ast.Expr
}

type auditSource struct {
	fset     *token.FileSet
	packages map[string]*auditPackage
}

func parseAuditSource(t *testing.T, roots ...string) *auditSource {
	t.Helper()
	src := &auditSource{fset: token.NewFileSet(), packages: map[string]*auditPackage{}}
	for _, root := range roots {
		err := filepath.WalkDir(root, func(path string, d os.DirEntry, err error) error {
			if err != nil {
				return err
			}
			if d.IsDir() {
				if n := d.Name(); n == "gen" || n == "q" || n == "testdata" {
					return filepath.SkipDir
				}
				return nil
			}
			if strings.HasSuffix(path, ".go") && !strings.HasSuffix(path, "_test.go") {
				src.add(t, path, nil)
			}
			return nil
		})
		if err != nil {
			t.Fatal(err)
		}
	}
	return src
}

func (s *auditSource) add(t *testing.T, path string, content any) {
	t.Helper()
	file, err := parser.ParseFile(s.fset, path, content, parser.SkipObjectResolution)
	if err != nil {
		t.Fatal(err)
	}
	dir := filepath.Dir(path)
	pkg := s.packages[dir]
	if pkg == nil {
		pkg = &auditPackage{name: file.Name.Name, values: map[string]ast.Expr{}}
		s.packages[dir] = pkg
	}
	pkg.files = append(pkg.files, file)
	for _, decl := range file.Decls {
		gd, ok := decl.(*ast.GenDecl)
		if !ok {
			continue
		}
		for _, spec := range gd.Specs {
			vs, ok := spec.(*ast.ValueSpec)
			if !ok || len(vs.Names) != len(vs.Values) {
				continue
			}
			for i, name := range vs.Names {
				pkg.values[name.Name] = vs.Values[i]
			}
		}
	}
}

func (s *auditSource) recordedActions(t *testing.T) map[string]token.Position {
	t.Helper()
	actions, problems := s.scan()
	for _, p := range problems {
		t.Error(p)
	}
	return actions
}

func (s *auditSource) scan() (map[string]token.Position, []string) {
	actions := map[string]token.Position{}
	var problems []string
	for _, pkg := range s.packages {
		inAudit := pkg.name == "audit"
		for _, file := range pkg.files {
			for _, decl := range file.Decls {
				fn, _ := decl.(*ast.FuncDecl)
				for _, event := range auditEventLiterals(decl, inAudit) {
					pos := s.fset.Position(event.Pos())
					value := fieldValue(event, "Action")
					if value == nil {
						problems = append(problems, fmt.Sprintf("%s: audit.Event literal must set Action", pos))
						continue
					}
					found, err := s.resolve(pkg, fn, value, map[string]bool{})
					if err != nil {
						problems = append(problems, fmt.Sprintf("%s: audit.Event.Action must resolve to string constants: %v", pos, err))
						continue
					}
					for _, action := range found {
						actions[action] = pos
					}
				}
			}
		}
	}
	slices.Sort(problems)
	return actions, problems
}

func auditEventLiterals(root ast.Node, inAudit bool) []*ast.CompositeLit {
	var out []*ast.CompositeLit
	ast.Inspect(root, func(n ast.Node) bool {
		cl, ok := n.(*ast.CompositeLit)
		if !ok {
			return true
		}
		if isAuditEvent(cl.Type, inAudit) {
			out = append(out, cl)
		}
		var elem ast.Expr
		switch x := cl.Type.(type) {
		case *ast.ArrayType:
			elem = x.Elt
		case *ast.MapType:
			elem = x.Value
		}
		if elem == nil || !isAuditEvent(elem, inAudit) {
			return true
		}
		for _, el := range cl.Elts {
			if kv, ok := el.(*ast.KeyValueExpr); ok {
				el = kv.Value
			}
			if elided, ok := el.(*ast.CompositeLit); ok && elided.Type == nil {
				out = append(out, elided)
			}
		}
		return true
	})
	return out
}

func fieldValue(cl *ast.CompositeLit, field string) ast.Expr {
	for _, el := range cl.Elts {
		if kv, ok := el.(*ast.KeyValueExpr); ok {
			if k, ok := kv.Key.(*ast.Ident); ok && k.Name == field {
				return kv.Value
			}
		}
	}
	return nil
}

func (s *auditSource) resolve(pkg *auditPackage, fn *ast.FuncDecl, e ast.Expr, visiting map[string]bool) ([]string, error) {
	switch x := e.(type) {
	case *ast.BasicLit:
		if x.Kind == token.STRING {
			v, err := strconv.Unquote(x.Value)
			return []string{v}, err
		}
	case *ast.ParenExpr:
		return s.resolve(pkg, fn, x.X, visiting)
	case *ast.SelectorExpr:
		if id, ok := x.X.(*ast.Ident); ok {
			for _, other := range s.packages {
				if v := other.values[x.Sel.Name]; other.name == id.Name && v != nil {
					return s.resolve(other, nil, v, visiting)
				}
			}
		}
	case *ast.IndexExpr:
		if id, ok := x.X.(*ast.Ident); ok {
			if table, ok := pkg.values[id.Name].(*ast.CompositeLit); ok {
				return s.resolveTable(pkg, table, visiting)
			}
		}
	case *ast.Ident:
		return s.resolveName(pkg, fn, x.Name, visiting)
	}
	return nil, fmt.Errorf("%s: cannot follow %s", s.fset.Position(e.Pos()), exprString(e))
}

func (s *auditSource) resolveTable(pkg *auditPackage, table *ast.CompositeLit, visiting map[string]bool) ([]string, error) {
	var out []string
	for _, el := range table.Elts {
		if kv, ok := el.(*ast.KeyValueExpr); ok {
			el = kv.Value
		}
		found, err := s.resolve(pkg, nil, el, visiting)
		if err != nil {
			return nil, err
		}
		out = append(out, found...)
	}
	return out, nil
}

func (s *auditSource) resolveName(pkg *auditPackage, fn *ast.FuncDecl, name string, visiting map[string]bool) ([]string, error) {
	var out []string
	if fn != nil {
		key := pkg.name + "." + fn.Name.Name + "." + name
		if visiting[key] {
			return nil, nil
		}
		visiting[key] = true
		defer delete(visiting, key)
		assigned, err := assignedValues(fn, name)
		if err != nil {
			return nil, err
		}
		for _, value := range assigned {
			found, err := s.resolve(pkg, fn, value, visiting)
			if err != nil {
				return nil, err
			}
			out = append(out, found...)
		}
		if index := parameterIndex(fn.Type, name); index >= 0 {
			found, err := s.resolveArguments(pkg, fn, index, visiting)
			if err != nil {
				return nil, err
			}
			out = append(out, found...)
		}
	}
	if len(out) > 0 {
		return out, nil
	}
	if value := pkg.values[name]; value != nil {
		return s.resolve(pkg, nil, value, visiting)
	}
	return nil, fmt.Errorf("no string constant found for %s", name)
}

func (s *auditSource) resolveArguments(pkg *auditPackage, fn *ast.FuncDecl, index int, visiting map[string]bool) ([]string, error) {
	if fn.Name.IsExported() {
		return nil, fmt.Errorf("exported %s takes the action as a parameter; callers in other packages are not followed", fn.Name.Name)
	}
	var out []string
	var failed error
	for _, file := range pkg.files {
		for _, decl := range file.Decls {
			caller, _ := decl.(*ast.FuncDecl)
			ast.Inspect(decl, func(n ast.Node) bool {
				call, ok := n.(*ast.CallExpr)
				if !ok || failed != nil || calledName(call) != fn.Name.Name || index >= len(call.Args) {
					return true
				}
				found, err := s.resolve(pkg, caller, call.Args[index], visiting)
				if err != nil {
					failed = err
					return false
				}
				out = append(out, found...)
				return true
			})
		}
	}
	if failed == nil && len(out) == 0 {
		return nil, fmt.Errorf("no call of %s found", fn.Name.Name)
	}
	return out, failed
}

func calledName(call *ast.CallExpr) string {
	switch x := call.Fun.(type) {
	case *ast.Ident:
		return x.Name
	case *ast.SelectorExpr:
		return x.Sel.Name
	}
	return ""
}

func parameterIndex(ft *ast.FuncType, name string) int {
	index := 0
	for _, field := range ft.Params.List {
		for _, n := range field.Names {
			if n.Name == name {
				return index
			}
			index++
		}
	}
	return -1
}

func assignedValues(fn *ast.FuncDecl, name string) ([]ast.Expr, error) {
	var out []ast.Expr
	var failed error
	collect := func(names, values []ast.Expr) {
		for i, n := range names {
			if id, ok := n.(*ast.Ident); !ok || id.Name != name {
				continue
			}
			switch {
			case len(names) == len(values):
				out = append(out, values[i])
			case len(values) > 0:
				failed = fmt.Errorf("%s in %s comes from a call with several results", name, fn.Name.Name)
			}
		}
	}
	ast.Inspect(fn, func(n ast.Node) bool {
		switch x := n.(type) {
		case *ast.AssignStmt:
			collect(x.Lhs, x.Rhs)
		case *ast.ValueSpec:
			names := make([]ast.Expr, len(x.Names))
			for i, id := range x.Names {
				names[i] = id
			}
			collect(names, x.Values)
		case *ast.RangeStmt:
			for _, v := range []ast.Expr{x.Key, x.Value} {
				if id, ok := v.(*ast.Ident); ok && id.Name == name {
					failed = fmt.Errorf("%s in %s is a range variable", name, fn.Name.Name)
				}
			}
		case *ast.FuncLit:
			if parameterIndex(x.Type, name) >= 0 {
				failed = fmt.Errorf("%s in %s is a parameter of a function literal", name, fn.Name.Name)
			}
		}
		return true
	})
	return out, failed
}

func auditActionLabels(t *testing.T) map[string]bool {
	t.Helper()
	src, err := os.ReadFile(auditLabelsFile)
	if err != nil {
		t.Fatal(err)
	}
	out := map[string]bool{}
	for _, m := range regexp.MustCompile("(?m)^\\s+\"([a-z_]+\\.[a-z_]+)\":\\s*msg`[^`]+`").FindAllSubmatch(src, -1) {
		out[string(m[1])] = true
	}
	return out
}
