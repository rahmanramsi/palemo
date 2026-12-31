package drive

import (
	"context"
	"encoding/json/v2"
	"net/http"
	"slices"
	"sync"
	"time"

	"github.com/palemo/palemo/api/internal/loadtest/calls"
	"github.com/palemo/palemo/api/internal/loadtest/measure"
)

const fewLists = 2

type lane struct {
	status string
	common []string
}

type card struct {
	ID     string `json:"id"`
	Status string `json:"status"`
	Parent *struct {
		ID string `json:"id"`
	} `json:"parent"`
}

type laneCards struct {
	Status string `json:"status"`
	Items  []card `json:"items"`
}

type shownTask struct {
	Status   string  `json:"status"`
	Division string  `json:"division_id"`
	Archived *string `json:"archived_at"`
	ParentID *string `json:"parent_task_id"`
}

func (v *view) lane(status string, common ...string) request {
	query := append(slices.Clone(common), "status", status, "sort", "board", "limit", "50")
	if status == "done" {
		query = append(query, "archived", "false")
	} else {
		query = append(query, "open", "true")
	}
	r := v.get(listFresh, "listTasks", nil, query...)
	r.lane = &lane{status: status, common: common}
	return r
}

func (r request) listsTasks() bool {
	return r.Operation == "listTasks" || r.Operation == "listMyAssignedTasks"
}

func (t *tab) readLanes(ctx context.Context, lanes []request, cause string, scheduled time.Time) {
	r, statuses := lanes[0], make([]string, 0, len(lanes))
	if len(lanes) > 1 {
		for _, l := range lanes {
			statuses = append(statuses, l.lane.status)
		}
		c := calls.To("getTaskBoard", nil, calls.Lanes(statuses, append(slices.Clone(r.lane.common), "open", "true", "limit", "50")...)...)
		c.User = r.User
		r.Call = c
	}
	a := t.send(ctx, r, cause, scheduled, true)
	if a.status != http.StatusOK {
		return
	}
	var got struct {
		Lanes []laneCards `json:"lanes"`
		Items []card      `json:"items"`
	}
	if json.Unmarshal(a.body, &got) != nil {
		return
	}
	if len(lanes) == 1 {
		got.Lanes = []laneCards{{Status: lanes[0].lane.status, Items: got.Items}}
	}
	t.mu.Lock()
	defer t.mu.Unlock()
	for _, l := range lanes {
		for _, page := range got.Lanes {
			if page.Status == l.lane.status {
				t.cards[l.Path] = page.Items
			}
		}
	}
}

func holdsAny(cards []card, ids map[string]bool) bool {
	return slices.ContainsFunc(cards, func(c card) bool { return ids[c.ID] || c.Parent != nil && ids[c.Parent.ID] })
}

func (t *tab) taskLists(ids map[string]bool) (holders, others []request) {
	t.mu.Lock()
	defer t.mu.Unlock()
	asked := map[string]bool{}
	for _, r := range t.page {
		if !r.listsTasks() || asked[r.Path] {
			continue
		}
		asked[r.Path] = true
		cards, known := t.cards[r.Path]
		if r.lane == nil || !known || holdsAny(cards, ids) {
			holders = append(holders, r)
		} else {
			others = append(others, r)
		}
	}
	return holders, others
}

func (t *tab) reloadTaskLists(ctx context.Context, ids map[string]bool) {
	t.markStale(func(full string) bool {
		path, _ := split(full)
		return path == "/tasks" || path == "/me/assigned-tasks"
	})
	holders, others := t.taskLists(ids)
	reload := func(list []request) { t.fetchAll(ctx, list, measure.FromSignal, time.Now()) }
	if len(others) <= fewLists {
		reload(append(holders, others...))
		return
	}
	reload(holders)
	receivers, missing := map[string]bool{}, []string{}
	for id := range ids {
		if status := t.statusOnPage(holders, id); status != "" {
			receivers[status] = true
		} else {
			missing = append(missing, id)
		}
	}
	if len(missing)+1 >= len(others) {
		reload(others)
		return
	}
	var wg sync.WaitGroup
	statuses := make([]string, len(missing))
	for i, id := range missing {
		wg.Go(func() { statuses[i] = t.laneOf(ctx, id) })
	}
	wg.Wait()
	for _, status := range statuses {
		receivers[status] = true
	}
	reload(slices.DeleteFunc(others, func(r request) bool { return r.lane != nil && !receivers[r.lane.status] }))
}

func (t *tab) statusOnPage(lists []request, id string) string {
	t.mu.Lock()
	defer t.mu.Unlock()
	for _, r := range lists {
		for _, c := range t.cards[r.Path] {
			if c.ID == id {
				return c.Status
			}
		}
	}
	return ""
}

func (t *tab) laneOf(ctx context.Context, id string) string {
	t.mu.Lock()
	r, division := t.view.get(0, "getTask", map[string]string{"task_id": id}), t.view.divisionID()
	t.mu.Unlock()
	a := t.send(ctx, r, measure.FromSignal, time.Now(), true)
	var task shownTask
	if a.status != http.StatusOK || json.Unmarshal(a.body, &task) != nil || task.Division != division || task.ParentID != nil ||
		task.Status == "done" && task.Archived != nil {
		return ""
	}
	return task.Status
}
