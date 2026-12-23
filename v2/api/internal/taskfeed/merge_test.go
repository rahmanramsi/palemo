package taskfeed

import (
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/activity"
	"github.com/palemo/palemo/v2/api/internal/collab"
)

var start = time.Date(2026, 12, 23, 9, 0, 0, 0, time.UTC)

func at(minute int) time.Time { return start.Add(time.Duration(minute) * time.Minute) }

func comment(minute int) collab.Comment { return collab.Comment{ID: uuid.New(), CreatedAt: at(minute)} }

func event(minute int, actor *activity.Actor, fields ...string) activity.Entry {
	return activity.Entry{ID: uuid.New(), At: at(minute), Actor: actor, Action: "task.update", Fields: fields, Changes: []activity.Change{}}
}

func TestMergeKeepsNewestFirstAcrossBothSources(t *testing.T) {
	t.Parallel()
	a := &activity.Actor{ID: uuid.New()}
	m := merge([]collab.Comment{comment(9), comment(4)}, 10,
		[]activity.Entry{event(7, a, "title"), event(5, a, "due_date"), event(1, a, "title")}, 10, 10)
	want := []int{9, 7, 5, 4, 1}
	if len(m.items) != len(want) || m.more {
		t.Fatalf("items = %d, more = %v", len(m.items), m.more)
	}
	for i, minute := range want {
		if !m.items[i].At.Equal(at(minute)) {
			t.Errorf("item %d at %v, want minute %d", i, m.items[i].At, minute)
		}
	}
}

func TestMergeBreaksTimestampTiesById(t *testing.T) {
	t.Parallel()
	c, e := comment(3), event(3, nil, "title")
	c.ID, e.ID = uuid.MustParse("00000000-0000-4000-8000-000000000001"), uuid.MustParse("00000000-0000-4000-8000-000000000002")
	m := merge([]collab.Comment{c}, 5, []activity.Entry{e}, 5, 5)
	if m.items[0].Activity == nil || m.items[1].Comment == nil {
		t.Fatal("a tie must follow the same id order as the database")
	}
}

func TestMergeCollapsesOnlyConsecutiveIdenticalEvents(t *testing.T) {
	t.Parallel()
	a, b := &activity.Actor{ID: uuid.New()}, &activity.Actor{ID: uuid.New()}
	m := merge([]collab.Comment{comment(6)}, 10, []activity.Entry{
		event(9, a, "description"), event(8, a, "description"), event(7, a, "description"),
		event(5, a, "description"), event(4, b, "description"), event(3, b, "title"),
	}, 10, 10)
	counts := make([]int, 0, len(m.items))
	for _, it := range m.items {
		counts = append(counts, it.Count)
	}
	want := []int{3, 1, 1, 1, 1}
	if len(counts) != len(want) {
		t.Fatalf("counts = %v, want %v", counts, want)
	}
	for i := range want {
		if counts[i] != want[i] {
			t.Fatalf("counts = %v, want %v", counts, want)
		}
	}
}

func TestMergeDoesNotCollapseDifferentValues(t *testing.T) {
	t.Parallel()
	a := &activity.Actor{ID: uuid.New()}
	first, second := event(2, a, "status"), event(1, a, "status")
	first.Changes = []activity.Change{{Field: "status", Before: "in_progress", After: "todo"}}
	second.Changes = []activity.Change{{Field: "status", Before: "todo", After: "in_progress"}}
	if m := merge(nil, 5, []activity.Entry{first, second}, 5, 5); len(m.items) != 2 {
		t.Fatalf("items = %d, want 2", len(m.items))
	}
}

func TestMergeStopsAtTheWindowOfEachSource(t *testing.T) {
	t.Parallel()
	a := &activity.Actor{ID: uuid.New()}
	events := []activity.Entry{event(9, a, "description"), event(8, a, "description"), event(7, a, "description")}
	m := merge([]collab.Comment{comment(1)}, 5, events, 2, 5)
	if len(m.items) != 1 || m.items[0].Count != 2 || !m.more || m.lastID != events[1].ID {
		t.Fatalf("merge = %+v", m)
	}
}

func TestMergeFinishesARunAtTheLimit(t *testing.T) {
	t.Parallel()
	a := &activity.Actor{ID: uuid.New()}
	events := []activity.Entry{event(9, a, "title"), event(8, a, "description"), event(7, a, "description"), event(6, a, "title")}
	m := merge(nil, 2, events, 8, 2)
	if len(m.items) != 2 || m.items[1].Count != 2 || !m.more || m.lastID != events[2].ID {
		t.Fatalf("merge = %+v", m)
	}
}

func submission(minute int, actor *activity.Actor) []activity.Entry {
	task, review := event(minute, actor, "status"), event(minute, actor)
	task.Action, review.Action = submitTaskAction, submitReviewAction
	return []activity.Entry{task, review}
}

func TestMergeShowsOneRowPerSubmission(t *testing.T) {
	t.Parallel()
	a, b := &activity.Actor{ID: uuid.New()}, &activity.Actor{ID: uuid.New()}
	first, second := submission(8, a), submission(3, a)
	reversed := []activity.Entry{second[1], second[0]}
	events := slices.Concat([]activity.Entry{event(9, b, "title")}, first, []activity.Entry{event(6, a, "title")}, reversed)
	m := merge(nil, 10, events, 10, 10)
	if len(m.items) != 4 || m.more {
		t.Fatalf("items = %d, more = %v", len(m.items), m.more)
	}
	for i, want := range map[int]uuid.UUID{1: first[1].ID, 3: second[1].ID} {
		if got := m.items[i].Activity; got.ID != want || m.items[i].Count != 1 {
			t.Errorf("item %d = %s ×%d, want the review submission", i, got.Action, m.items[i].Count)
		}
	}
	if m.lastID != second[0].ID {
		t.Error("the cursor must point past both events of the last submission")
	}
}

func TestMergeKeepsEventsThatAreNotOneSubmission(t *testing.T) {
	t.Parallel()
	a, b := &activity.Actor{ID: uuid.New()}, &activity.Actor{ID: uuid.New()}
	otherTime, otherActor := submission(8, a), submission(8, a)
	otherTime[1].At = at(7)
	otherActor[1].Actor = b
	move := submission(8, a)
	move[0].Action = "task.move"
	for name, events := range map[string][]activity.Entry{"other time": otherTime, "other person": otherActor, "plain move": move} {
		if m := merge(nil, 5, events, 5, 5); len(m.items) != 2 {
			t.Errorf("%s: items = %d, want 2", name, len(m.items))
		}
	}
}

func TestMergeNeverSplitsASubmissionAcrossPages(t *testing.T) {
	t.Parallel()
	a := &activity.Actor{ID: uuid.New()}
	events := append([]activity.Entry{event(9, a, "title")}, submission(8, a)...)
	atWindow := merge(nil, 5, events, 2, 5)
	if len(atWindow.items) != 1 || !atWindow.more || atWindow.lastID != events[0].ID {
		t.Fatalf("window: %+v", atWindow)
	}
	atLimit := merge(nil, 5, events, 5, 1)
	if len(atLimit.items) != 1 || !atLimit.more || atLimit.lastID != events[0].ID {
		t.Fatalf("limit: %+v", atLimit)
	}
	next := merge(nil, 5, events[1:], 5, 1)
	if len(next.items) != 1 || next.more || next.items[0].Activity.Action != submitReviewAction {
		t.Fatalf("next page: %+v", next)
	}
}
