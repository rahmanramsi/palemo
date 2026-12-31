package server_test

import (
	"net/http"
	"strings"
	"testing"
)

func TestDeeplyNestedMarkdownIsRefused(t *testing.T) {
	t.Parallel()
	w := newSubtaskWorld(t)
	c, task := w.f.cookie, w.parent.ID.String()
	deep, allowed := strings.Repeat(">", 51)+"a", strings.Repeat(">", 50)+"a"
	for name, r := range map[string]struct {
		method, path, field, body string
	}{
		"comment":             {http.MethodPost, "/api/v1/tasks/" + task + "/comments", "body", `{"body":"%"}`},
		"task description":    {http.MethodPatch, "/api/v1/tasks/" + task, "description", `{"description":"%"}`},
		"new task":            {http.MethodPost, "/api/v1/tasks", "description", `{"division_id":"` + w.div.String() + `","title":"A","description":"%"}`},
		"project description": {http.MethodPatch, "/api/v1/projects/" + w.project.String(), "description", `{"description":"%"}`},
		"submission note":     {http.MethodPost, "/api/v1/tasks/" + task + "/submit", "notes", `{"notes":"%"}`},
	} {
		send := func(text string) *http.Request {
			out := withIdemKey(req(r.method, r.path, c, strings.Replace(r.body, "%", text, 1)))
			out.Header.Set("If-Match", `"1"`)
			return out
		}
		t.Run(name, func(t *testing.T) {
			wantProblemField(t, do(w.h, send(deep)), http.StatusUnprocessableEntity, "validation_failed", r.field)
		})
		if name == "comment" {
			mustStatus(t, do(w.h, send(allowed)), http.StatusCreated)
		}
	}
}
