package drive

import (
	"encoding/json/v2"
	"strings"
	"time"
)

const (
	firstFlush     = 250 * time.Millisecond
	flushGap       = 3 * time.Second
	searchFlushGap = 8 * time.Second
	signalSpread   = 3 * time.Second
	resyncSpread   = 8 * time.Second
	hiddenSpread   = 30 * time.Second
	ownChange      = 3 * time.Second
	reviewsGap     = 30 * time.Second
	projectsGap    = 60 * time.Second
	knowledgeGap   = 15 * time.Second

	myReviews = "/me/reviews"
	inbox     = "/me/notifications"
	snoozes   = "/me/snoozes"
)

type batch struct {
	all, live, inbox                                          bool
	tasks, comments, attachments, boards, items, itemComments map[string]bool
}

func newBatch() batch {
	return batch{tasks: map[string]bool{}, comments: map[string]bool{}, attachments: map[string]bool{}, boards: map[string]bool{},
		items: map[string]bool{}, itemComments: map[string]bool{}}
}

func (b *batch) add(event, data string) bool {
	switch event {
	case "resync":
		b.all = true
		return true
	case "poll":
		b.live = true
		return true
	case "inbox.changed":
		b.inbox = true
		return true
	}
	target := map[string]map[string]bool{"task.changed": b.tasks, "task.comments": b.comments, "task.attachments": b.attachments,
		"board.changed": b.boards, "knowledge.changed": b.items, "knowledge.comments": b.itemComments}[event]
	id := eventID(data)
	if target == nil || id == "" {
		return false
	}
	target[id] = true
	return true
}

func eventID(data string) string {
	var v struct {
		ID string `json:"id"`
	}
	if err := json.Unmarshal([]byte(data), &v); err != nil {
		return ""
	}
	return v.ID
}

func split(full string) (path, query string) {
	path, query, _ = strings.Cut(full, "?")
	return path, query
}

func under(path, prefix string) bool { return path == prefix || strings.HasPrefix(path, prefix+"/") }

func hasSuffixOf(path, prefix string, ids map[string]bool, exact []string, nested []string) bool {
	rest, ok := strings.CutPrefix(path, prefix)
	if !ok {
		return false
	}
	id, tail, _ := strings.Cut(rest, "/")
	if !ids[id] {
		return false
	}
	for _, e := range exact {
		if tail == e {
			return true
		}
	}
	for _, n := range nested {
		if under(tail, n) {
			return true
		}
	}
	return false
}

func (b *batch) matches(full string) bool {
	path, _ := split(full)
	if b.all || (b.inbox || len(b.comments) > 0) && path == myReviews {
		return true
	}
	if b.live {
		for _, prefix := range []string{"/tasks", "/me/assigned-tasks", inbox, snoozes, myReviews, "/knowledge", "/me/shared-knowledge", "/me/recent-knowledge"} {
			if under(path, prefix) {
				return true
			}
		}
	}
	if b.inbox && (under(path, inbox) || under(path, snoozes)) {
		return true
	}
	if (b.live || b.inbox) && path == "/me" {
		return true
	}
	if len(b.tasks) > 0 && path == myReviews {
		return true
	}
	return hasSuffixOf(path, "/tasks/", b.tasks, []string{"", "activity", "feed", "follow"}, []string{"followers"}) ||
		hasSuffixOf(path, "/tasks/", b.comments, []string{"feed"}, []string{"comments"}) ||
		hasSuffixOf(path, "/tasks/", b.attachments, []string{"feed"}, []string{"attachments"}) ||
		hasSuffixOf(path, "/projects/", b.boards, []string{"", "board-columns"}, nil) ||
		hasSuffixOf(path, "/knowledge/", b.items, []string{"", "activity"}, []string{"document/versions"}) ||
		hasSuffixOf(path, "/knowledge/", b.itemComments, []string{"activity"}, []string{"comments"})
}

func showsProjectCounts(full string) bool {
	path, query := split(full)
	if path == "/projects" {
		return strings.Contains(query, "fields=compact")
	}
	rest, ok := strings.CutPrefix(path, "/projects/")
	return ok && !strings.Contains(rest, "/")
}

func showsReviewCounts(full string) bool {
	path, _ := split(full)
	return path == "/me" || path == inbox+"/unread-count"
}

func showsKnowledgeLists(full string) bool {
	path, _ := split(full)
	return path == "/knowledge" || path == "/me/shared-knowledge" || path == "/me/recent-knowledge" || path == "/me/pins"
}

func showsOpenCounts(full string) bool {
	path, query := split(full)
	return path == "/people" && strings.Contains(query, "division_id=") && !strings.Contains(query, "purpose=")
}

func searchesTasks(full string) bool {
	path, query := split(full)
	return path == "/tasks" && strings.Contains("&"+query, "&q=")
}

func flushDelay(sinceLast time.Duration, searching bool, share float64) time.Duration {
	gap := flushGap
	if searching {
		gap = searchFlushGap
	}
	return max(firstFlush+spread(signalSpread, share), gap-sinceLast)
}

func resyncDelay(visible bool, share float64) time.Duration {
	if visible {
		return firstFlush + spread(resyncSpread, share)
	}
	return firstFlush + spread(hiddenSpread, share)
}

func spread(over time.Duration, share float64) time.Duration {
	return time.Duration(share * float64(over))
}

func aroundMean(mean time.Duration, share float64) time.Duration {
	return spread(mean, 0.75+share/2)
}
