package taskfeed

import (
	"bytes"
	"context"
	"reflect"
	"slices"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/activity"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/collab"
	"github.com/palemo/palemo/v2/api/internal/platform/intconv"
	"github.com/palemo/palemo/v2/api/internal/platform/pagination"
)

const (
	DefaultLimit = 30
	MaxLimit     = 50
)

const (
	eventsReadPerItem = 4
	maxEventsRead     = 200
)

const (
	submitTaskAction   = "task.submit"
	submitReviewAction = "review.submit"
)

type Kind string

const (
	KindAll      Kind = ""
	KindComment  Kind = "comment"
	KindActivity Kind = "activity"
)

type TxRunner func(ctx context.Context, fn func(tx pgx.Tx) error) error

type Service struct {
	InTx TxRunner
}

type Item struct {
	At       time.Time
	Comment  *collab.Comment
	Activity *activity.Entry
	Count    int
}

type Page struct {
	Items      []Item
	NextCursor *string
	CanComment bool
}

func (s *Service) List(ctx context.Context, taskID uuid.UUID, kind Kind, cursor *string, limit int) (Page, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Page{}, err
	}
	filter := pagination.FilterHash("task_feed:created_at_desc_id_desc", pagination.Filters{"task_id": taskID.String(), "kind": string(kind)})
	cur, err := pagination.Decode(cursor, filter)
	if err != nil {
		return Page{}, err
	}
	if cur.Dir == pagination.Prev || !cur.IsZero() && len(cur.Values) != 1 {
		return Page{}, pagination.ErrInvalidCursor
	}
	before, err := pagination.TimeBound(cur.Values, pagination.Last)
	if err != nil {
		return Page{}, err
	}
	eventLimit := min(limit*eventsReadPerItem, maxEventsRead)
	var out Page
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		comments, mayComment, err := collab.TaskCommentsBefore(ctx, tx, p, taskID, before, cur.ID, intconv.SaturateInt32(limit+1))
		if err != nil {
			return err
		}
		if kind == KindActivity {
			comments = nil
		}
		var events []activity.Entry
		if kind != KindComment {
			events, err = activity.TaskEventsBefore(ctx, tx, p, taskID, before, cur.ID, intconv.SaturateInt32(eventLimit+1))
			if err != nil {
				return err
			}
		}
		m := merge(comments, limit, events, eventLimit, limit)
		shown := make([]activity.Entry, 0, len(m.items))
		for _, it := range m.items {
			if it.Activity != nil {
				shown = append(shown, *it.Activity)
			}
		}
		if err := activity.ResolveNames(ctx, tx, p, shown); err != nil {
			return err
		}
		next := 0
		for i := range m.items {
			if m.items[i].Activity != nil {
				m.items[i].Activity = &shown[next]
				next++
			}
		}
		out = Page{Items: m.items, CanComment: mayComment}
		if !m.more {
			return nil
		}
		encoded, err := pagination.Encode(pagination.Cursor{Dir: pagination.Next,
			Values: []string{m.lastAt.UTC().Format(time.RFC3339Nano)}, ID: m.lastID}, filter)
		if err != nil {
			return err
		}
		out.NextCursor = &encoded
		return nil
	})
	return out, err
}

type merged struct {
	items  []Item
	lastAt time.Time
	lastID uuid.UUID
	more   bool
}

func merge(comments []collab.Comment, commentWindow int, events []activity.Entry, eventWindow, limit int) merged {
	m := merged{items: make([]Item, 0, limit)}
	c, e := 0, 0
	for c < len(comments) || e < len(events) {
		takeComment := e >= len(events) ||
			c < len(comments) && isNewer(comments[c].CreatedAt, comments[c].ID, events[e].At, events[e].ID)
		if takeComment && c >= commentWindow || !takeComment && e >= eventWindow {
			m.more = true
			return m
		}
		if !takeComment && len(m.items) > 0 {
			last := &m.items[len(m.items)-1]
			if last.Activity != nil && isRepeat(*last.Activity, events[e]) {
				last.Count++
				m.lastAt, m.lastID = events[e].At, events[e].ID
				e++
				continue
			}
		}
		if len(m.items) == limit {
			m.more = true
			return m
		}
		if !takeComment && e+1 < len(events) && isSubmission(events[e], events[e+1]) &&
			(c >= len(comments) || !isNewer(comments[c].CreatedAt, comments[c].ID, events[e+1].At, events[e+1].ID)) {
			if e+1 >= eventWindow {
				m.more = true
				return m
			}
			submitted := e
			if events[e].Action != submitReviewAction {
				submitted = e + 1
			}
			m.items = append(m.items, Item{At: events[submitted].At, Activity: &events[submitted], Count: 1})
			m.lastAt, m.lastID = events[e+1].At, events[e+1].ID
			e += 2
			continue
		}
		if takeComment {
			m.items = append(m.items, Item{At: comments[c].CreatedAt, Comment: &comments[c], Count: 1})
			m.lastAt, m.lastID = comments[c].CreatedAt, comments[c].ID
			c++
			continue
		}
		m.items = append(m.items, Item{At: events[e].At, Activity: &events[e], Count: 1})
		m.lastAt, m.lastID = events[e].At, events[e].ID
		e++
	}
	return m
}

func isSubmission(a, b activity.Entry) bool {
	oneOfEach := a.Action == submitTaskAction && b.Action == submitReviewAction ||
		a.Action == submitReviewAction && b.Action == submitTaskAction
	sameTransaction := a.At.Equal(b.At)
	return oneOfEach && sameTransaction && sameActor(a.Actor, b.Actor)
}

func isNewer(at time.Time, id uuid.UUID, otherAt time.Time, otherID uuid.UUID) bool {
	if !at.Equal(otherAt) {
		return at.After(otherAt)
	}
	return bytes.Compare(id[:], otherID[:]) > 0
}

func isRepeat(newer, older activity.Entry) bool {
	return newer.Action == older.Action && newer.Entity.Type == older.Entity.Type && newer.Entity.ID == older.Entity.ID &&
		sameActor(newer.Actor, older.Actor) && slices.Equal(newer.Fields, older.Fields) &&
		reflect.DeepEqual(newer.Changes, older.Changes)
}

func sameActor(a, b *activity.Actor) bool {
	if a == nil || b == nil {
		return a == b
	}
	return a.ID == b.ID
}
