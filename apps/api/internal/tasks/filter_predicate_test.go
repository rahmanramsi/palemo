package tasks

import (
	"os"
	"regexp"
	"strings"
	"testing"
)

func TestFilteredListsShareOnePredicate(t *testing.T) {
	src, err := os.ReadFile("../../db/queries/task_filters.sql")
	if err != nil {
		t.Fatal(err)
	}
	keyset := regexp.MustCompile(`(?m)^\s+AND \(.*\) [<>] \(@`)
	queries := regexp.MustCompile(`(?m)^-- name: `).Split(string(src), -1)
	var want, wantName string
	seen := 0
	for _, body := range queries {
		name, _, _ := strings.Cut(body, " ")
		if !strings.HasPrefix(name, "ListTasksFiltered") {
			continue
		}
		i := strings.Index(body, "    WHERE t.tenant_id = @tenant_id\n")
		if i < 0 {
			t.Fatalf("%s: no filter predicate", name)
		}
		pred := body[i:]
		if loc := keyset.FindStringIndex(pred); loc != nil {
			pred = pred[:loc[0]]
		} else {
			t.Fatalf("%s: no keyset bound", name)
		}
		pred = strings.TrimSpace(pred)
		seen++
		if want == "" {
			want, wantName = pred, name
			continue
		}
		if pred != want {
			t.Fatalf("%s filters differently from %s", name, wantName)
		}
	}
	if seen < 14 {
		t.Fatalf("checked %d filtered queries, want every list", seen)
	}
}
