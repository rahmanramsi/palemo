package drive

import (
	"context"
	"encoding/json/v2"
	"fmt"
	"net/http"
	"time"
	"uuid"

	"github.com/palemo/palemo/api/internal/loadtest/calls"
	"github.com/palemo/palemo/api/internal/loadtest/dataset"
)

const (
	repeatEvery   = 100
	uploadBytes   = 24 << 20
	heavyPause    = 5 * time.Second
	csvLine       = "2026-01-01,laporan bulanan,12345,selesai\n"
	uploadsPerTab = 15
)

var movedTo = []string{"todo", "in_progress", "blocked"}
var priorities = []string{"low", "normal", "high", "urgent"}

func body(values map[string]any) string {
	raw, err := json.Marshal(values)
	if err != nil {
		panic(err)
	}
	return string(raw)
}

func (t *tab) change(operation string, values map[string]string, content map[string]any, query ...string) request {
	c := calls.To(operation, values, query...)
	c.User = t.view.user
	if content != nil {
		c.Body = body(content)
	}
	c.RepeatKey = uuid.NewV7().String()
	return request{Call: c}
}

func createdID(a answer) (uuid.UUID, bool) {
	var v struct {
		ID uuid.UUID `json:"id"`
	}
	if a.status != http.StatusCreated || json.Unmarshal(a.body, &v) != nil {
		return uuid.Nil(), false
	}
	return v.ID, true
}

func (t *tab) write(ctx context.Context, kind string, scheduled time.Time) {
	t.mu.Lock()
	v := t.view
	division := v.divisionID()
	task, hasTask := v.ownTask()
	n := v.rng.IntN(1 << 20)
	var review, submitted uuid.UUID
	reviews, submits := false, false
	if kind == "submit" {
		if v.role == dataset.RoleStaff {
			submitted, submits = v.reviewable()
		} else if len(v.work.Reviews) > 0 {
			review, reviews = v.work.Reviews[0], true
			v.work.Reviews = v.work.Reviews[1:]
		}
	}
	t.mu.Unlock()
	values := map[string]string{"task_id": task.String()}
	switch {
	case reviews:
		t.commit(ctx, t.change("decideReview", map[string]string{"review_id": review.String()}, map[string]any{"decision": "approve"}), "", scheduled)
	case submits:
		t.commit(ctx, t.change("submitTask", map[string]string{"task_id": submitted.String()}, map[string]any{}), submitted.String(), scheduled)
	case kind == "read_inbox" && hasTask:
		t.commit(ctx, t.change("markMyNotificationsRead", nil, map[string]any{"subject_ids": []string{task.String()}}), "", scheduled)
	case kind == "timer" && hasTask:
		if n%2 == 0 {
			t.commit(ctx, t.change("startTimer", nil, map[string]any{"task_id": task.String()}), "", scheduled)
		} else {
			t.commit(ctx, t.change("stopTimer", nil, nil), "", scheduled)
		}
	case kind == "checkin" && len(v.work.KPIs) > 0:
		kpi := v.work.KPIs[n%len(v.work.KPIs)]
		start := v.data.Today().Format("2006-01") + "-01"
		t.commit(ctx, t.change("upsertKpiCheckin", map[string]string{"kpi_id": kpi.String()}, map[string]any{"period_start": start, "value": n % 10}), "", scheduled)
	case kind == "move" && hasTask:
		t.commit(ctx, t.change("moveTask", values, map[string]any{"status": movedTo[n%len(movedTo)]}), task.String(), scheduled)
	case kind == "update" && hasTask:
		t.update(ctx, task, priorities[n%len(priorities)], scheduled)
	case kind == "create" || !hasTask:
		a := t.commit(ctx, t.change("createTask", nil, map[string]any{"division_id": division, "title": fmt.Sprintf("Tugas baru %d", n),
			"assignee_ids": []string{v.data.Users[v.user].ID.String()}}), "", scheduled)
		if id, ok := createdID(a); ok {
			t.run.remember("tasks", id)
		}
	default:
		a := t.commit(ctx, t.change("createTaskComment", values, map[string]any{"body": fmt.Sprintf("Komentar %d", n)}), task.String(), scheduled)
		if id, ok := createdID(a); ok {
			t.run.remember("task_comments", id)
		}
	}
}

func (t *tab) commit(ctx context.Context, r request, task string, scheduled time.Time) answer {
	if task != "" {
		t.run.writing(task)
	}
	t.changing(1)
	a := t.send(ctx, r, "", scheduled, true)
	t.changing(-1)
	if task != "" {
		t.run.written(task, a.status < http.StatusMultipleChoices && a.status > 0)
	}
	if r.Method() == http.MethodPost && t.run.writes.Add(1)%repeatEvery == 0 && a.status > 0 && a.status < http.StatusMultipleChoices {
		again, err := t.run.exchange(ctx, r, t.session(), true)
		if err == nil && ctx.Err() == nil && (again.status != a.status || string(again.body) != string(a.body)) {
			t.run.problem("a repeated %s with the same key answered %d, not the first answer %d", r.Operation, again.status, a.status)
		}
		t.run.repeats.Add(1)
	}
	return a
}

func (t *tab) changing(by int) {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.writing += by
	if by > 0 {
		t.wroteAt = time.Now()
	}
}

func (t *tab) changedHere() bool {
	t.mu.Lock()
	defer t.mu.Unlock()
	return t.writing > 0 || time.Since(t.wroteAt) < ownChange
}

func (t *tab) update(ctx context.Context, task uuid.UUID, priority string, scheduled time.Time) {
	values := map[string]string{"task_id": task.String()}
	t.mu.Lock()
	read := t.view.get(0, "getTask", values)
	t.mu.Unlock()
	current := t.send(ctx, read, "", scheduled, false)
	if current.status != http.StatusOK {
		return
	}
	r := t.change("updateTask", values, map[string]any{"priority": priority})
	r.IfMatch = current.header.Get("ETag")
	t.commit(ctx, r, task.String(), time.Now())
}

func (run *Run) upload(ctx context.Context, t *tab, n int) {
	t.mu.Lock()
	tasks := t.view.work.Division
	t.mu.Unlock()
	content := csvContent()
	for round := 0; ctx.Err() == nil && round < uploadsPerTab; round++ {
		task := t.view.data.Tasks[tasks[(n*uploadsPerTab+round)%len(tasks)]].ID
		r := t.change("createTaskAttachment", map[string]string{"task_id": task.String()}, nil, "name", "lampiran.csv")
		r.Body = content
		t.send(ctx, r, "", time.Now(), false)
		sleep(ctx, heavyPause)
	}
}

func csvContent() string {
	out := make([]byte, 0, uploadBytes)
	for len(out)+len(csvLine) <= uploadBytes {
		out = append(out, csvLine...)
	}
	return string(out)
}

func (run *Run) repeat(ctx context.Context, t *tab, next func() request) {
	for ctx.Err() == nil {
		t.send(ctx, next(), "", time.Now(), false)
		sleep(ctx, heavyPause)
	}
}
