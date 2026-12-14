package server

import (
	"bufio"
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/palemo/palemo/v2/api/internal/audit"
)

// Audit entity-type parity (wave-4 follow-up): the contract enum
// AuditEntityType must be exactly the set of entity types the server
// records. The scan covers every non-test Go file under internal/ (and
// cmd/): each audit.Event literal must set EntityType to an audit.Entity*
// constant (a string literal or a variable fails, so a new value cannot slip
// past the enum), every Entity* constant must be used by some Event literal
// (no enum value the server never records), audit.EntityTypes must list
// exactly the constants, and the set must equal the contract enum.
// audit.Record also rejects unknown types at run time.
func TestAuditEntityTypesMatchContract(t *testing.T) {
	t.Parallel()
	consts := auditEntityConsts(t) // constant name → value
	used := map[string]bool{}      // constant names used in Event literals
	fset := token.NewFileSet()
	literals := 0
	for _, root := range []string{"..", "../../cmd"} {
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
			if !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
				return nil
			}
			af, err := parser.ParseFile(fset, path, nil, parser.SkipObjectResolution)
			if err != nil {
				return err
			}
			inAudit := af.Name.Name == "audit"
			ast.Inspect(af, func(n ast.Node) bool {
				cl, ok := n.(*ast.CompositeLit)
				if !ok || !isAuditEvent(cl.Type, inAudit) {
					return true
				}
				literals++
				hasType := false
				for _, el := range cl.Elts {
					kv, ok := el.(*ast.KeyValueExpr)
					if !ok {
						t.Errorf("%s: audit.Event literal must use keyed fields", fset.Position(cl.Pos()))
						continue
					}
					if k, ok := kv.Key.(*ast.Ident); !ok || k.Name != "EntityType" {
						continue
					}
					hasType = true
					name, ok := entityConstName(kv.Value, inAudit)
					if _, known := consts[name]; !ok || !known {
						t.Errorf("%s: audit.Event.EntityType must be an audit.Entity* constant (contract AuditEntityType), got %s",
							fset.Position(kv.Value.Pos()), exprString(kv.Value))
						continue
					}
					used[name] = true
				}
				if !hasType {
					t.Errorf("%s: audit.Event literal must set EntityType to an audit.Entity* constant", fset.Position(cl.Pos()))
				}
				return true
			})
			return nil
		})
		if err != nil {
			t.Fatal(err)
		}
	}
	if literals < 20 {
		t.Fatalf("only %d audit.Event literals found; scanner broken?", literals)
	}
	values := make([]string, 0, len(consts))
	for name, v := range consts {
		values = append(values, v)
		if !used[name] {
			t.Errorf("audit.%s (%q) is never recorded: remove it from audit and the contract enum", name, v)
		}
	}
	slices.Sort(values)
	listed := slices.Sorted(slices.Values(audit.EntityTypes))
	if !slices.Equal(values, listed) {
		t.Errorf("audit.EntityTypes = %v, want the Entity* constants %v", listed, values)
	}
	enum := contractEnum(t, specFile, "AuditEntityType")
	if !slices.Equal(values, enum) {
		t.Errorf("contract AuditEntityType enum = %v, server records %v", enum, values)
	}
}

func isAuditEvent(e ast.Expr, inAudit bool) bool {
	switch x := e.(type) {
	case *ast.SelectorExpr:
		id, ok := x.X.(*ast.Ident)
		return ok && id.Name == "audit" && x.Sel.Name == "Event"
	case *ast.Ident:
		return inAudit && x.Name == "Event"
	}
	return false
}

// entityConstName returns the Entity* constant name of audit.EntityX (or
// EntityX inside package audit).
func entityConstName(e ast.Expr, inAudit bool) (string, bool) {
	switch x := e.(type) {
	case *ast.SelectorExpr:
		id, ok := x.X.(*ast.Ident)
		if ok && id.Name == "audit" && strings.HasPrefix(x.Sel.Name, "Entity") {
			return x.Sel.Name, true
		}
	case *ast.Ident:
		if inAudit && strings.HasPrefix(x.Name, "Entity") {
			return x.Name, true
		}
	}
	return "", false
}

func exprString(e ast.Expr) string {
	switch x := e.(type) {
	case *ast.BasicLit:
		return x.Value
	case *ast.Ident:
		return x.Name
	case *ast.SelectorExpr:
		return exprString(x.X) + "." + x.Sel.Name
	}
	return "<expression>"
}

// auditEntityConsts parses internal/audit for `Entity* = "..."` constants.
func auditEntityConsts(t *testing.T) map[string]string {
	t.Helper()
	files, err := filepath.Glob("../audit/*.go")
	if err != nil {
		t.Fatal(err)
	}
	out := map[string]string{}
	fset := token.NewFileSet()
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
				for i, n := range vs.Names {
					if !strings.HasPrefix(n.Name, "Entity") || i >= len(vs.Values) {
						continue
					}
					lit, ok := vs.Values[i].(*ast.BasicLit)
					if !ok || lit.Kind != token.STRING {
						t.Fatalf("audit.%s must be a string literal constant", n.Name)
					}
					out[n.Name] = strings.Trim(lit.Value, "`\"")
				}
			}
		}
	}
	if len(out) < 5 {
		t.Fatalf("only %d audit.Entity* constants found; scanner broken?", len(out))
	}
	return out
}

// contractEnum returns the sorted enum values of components/schemas/<name>.
func contractEnum(t *testing.T, path, name string) []string {
	t.Helper()
	f, err := os.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	var out []string
	in, inEnum := false, false
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 0, 64<<10), 1<<20)
	for sc.Scan() {
		line := sc.Text()
		switch {
		case line == "    "+name+":":
			in = true
			continue
		case in && strings.HasPrefix(line, "    ") && len(line) > 4 && line[4] != ' ':
			in = false // next schema
		}
		if !in {
			continue
		}
		switch {
		case line == "      enum:":
			inEnum = true
		case inEnum && strings.HasPrefix(line, "        - "):
			out = append(out, strings.Trim(strings.TrimPrefix(line, "        - "), `"'`))
		case inEnum:
			inEnum = false
		}
	}
	if err := sc.Err(); err != nil {
		t.Fatal(err)
	}
	if len(out) == 0 {
		t.Fatalf("no enum for components/schemas/%s in %s", name, path)
	}
	slices.Sort(out)
	return out
}
