package realtime

import (
	"encoding/json/jsontext"
	"encoding/json/v2"
	"errors"
	"slices"
	"strconv"
	"sync"
	"sync/atomic"
	"uuid"

	"github.com/palemo/palemo/api/internal/authz"
)

const (
	EventTaskChanged       = "task.changed"
	EventTaskComments      = "task.comments"
	EventTaskFiles         = "task.attachments"
	EventBoardChanged      = "board.changed"
	EventInboxChanged      = "inbox.changed"
	EventKnowledgeChanged  = "knowledge.changed"
	EventKnowledgeComments = "knowledge.comments"
	EventResync            = "resync"
	DefaultMaxPerUser      = 5
	DefaultMaxTotal        = 500
	connBuffer             = 16
	signalTask             = "task"
	signalComment          = "comment"
	signalAttachment       = "attachment"
	signalBoard            = "board"
	signalInbox            = "inbox"
	signalSession          = "session"
	signalAccess           = "access"
	signalKnowledge        = "knowledge"
	signalKnowledgeComment = "knowledge_comment"
	resyncDataEmptyObj     = "{}"
)

var ErrTooManyStreams = errors.New("realtime: too many open streams")

type Event struct {
	Name string
	Data string
}

type Signal struct {
	Kind       string
	TenantID   uuid.UUID
	DivisionID uuid.UUID
	Divisions  []uuid.UUID
	ID         uuid.UUID
	Users      []uuid.UUID
	UserID     uuid.UUID
	SessionID  uuid.UUID
}

type wireSignal struct {
	Kind       string         `json:"k"`
	TenantID   uuid.UUID      `json:"t"`
	DivisionID *uuid.UUID     `json:"d,omitempty"`
	Divisions  []uuid.UUID    `json:"ds,omitempty"`
	ID         *uuid.UUID     `json:"id,omitempty"`
	Users      jsontext.Value `json:"u,omitempty"`
	SessionID  *uuid.UUID     `json:"s,omitempty"`
}

func ParseSignal(payload string) (Signal, error) {
	var w wireSignal
	if err := json.Unmarshal([]byte(payload), &w); err != nil {
		return Signal{}, err
	}
	s := Signal{Kind: w.Kind, TenantID: w.TenantID, Divisions: w.Divisions}
	if w.DivisionID != nil {
		s.DivisionID = *w.DivisionID
	}
	if w.ID != nil {
		s.ID = *w.ID
	}
	if w.SessionID != nil {
		s.SessionID = *w.SessionID
	}
	if len(w.Users) > 0 {
		var many []uuid.UUID
		if err := json.Unmarshal(w.Users, &many); err == nil {
			s.Users = many
		} else {
			var one uuid.UUID
			if err := json.Unmarshal(w.Users, &one); err != nil {
				return Signal{}, err
			}
			s.UserID = one
		}
	}
	return s, nil
}

type Conn struct {
	TenantID  uuid.UUID
	UserID    uuid.UUID
	SessionID uuid.UUID
	principal atomic.Pointer[authz.Principal]
	events    chan Event
	resync    atomic.Bool
	recheck   chan struct{}
	closed    chan struct{}
	closeOnce sync.Once
}

func (c *Conn) Events() <-chan Event           { return c.events }
func (c *Conn) Closed() <-chan struct{}        { return c.closed }
func (c *Conn) AccessChanged() <-chan struct{} { return c.recheck }
func (c *Conn) TakeResync() bool               { return c.resync.Swap(false) }
func (c *Conn) SetPrincipal(p authz.Principal) { c.principal.Store(&p) }
func (c *Conn) close()                         { c.closeOnce.Do(func() { close(c.closed) }) }

func (c *Conn) holdDivisionSignalsUntilRecheck() {
	c.principal.Store(nil)
	select {
	case c.recheck <- struct{}{}:
	default:
	}
}

func (c *Conn) deliver(ev Event) {
	select {
	case c.events <- ev:
	default:
		c.resync.Store(true)
	}
}

func (c *Conn) wants(s Signal) (Event, bool) {
	if s.Kind == signalInbox {
		return Event{Name: EventInboxChanged, Data: resyncDataEmptyObj}, s.UserID == c.UserID
	}
	p := c.principal.Load()
	if p == nil {
		return Event{}, false
	}
	switch s.Kind {
	case signalTask, signalComment, signalAttachment, signalBoard:
		if !p.CanReadDivision(s.DivisionID) && !slices.Contains(s.Users, c.UserID) {
			return Event{}, false
		}
		name := EventTaskChanged
		switch s.Kind {
		case signalComment:
			name = EventTaskComments
		case signalAttachment:
			name = EventTaskFiles
		case signalBoard:
			name = EventBoardChanged
		}
		return Event{Name: name, Data: idData(s.ID)}, true
	case signalKnowledge, signalKnowledgeComment:
		if !slices.Contains(s.Users, c.UserID) && !slices.ContainsFunc(s.Divisions, p.CanReadDivision) {
			return Event{}, false
		}
		name := EventKnowledgeChanged
		if s.Kind == signalKnowledgeComment {
			name = EventKnowledgeComments
		}
		return Event{Name: name, Data: idData(s.ID)}, true
	}
	return Event{}, false
}

func idData(id uuid.UUID) string { return `{"id":` + strconv.Quote(id.String()) + `}` }

type userKey struct{ tenant, user uuid.UUID }

type Hub struct {
	MaxPerUser int
	MaxTotal   int
	mu         sync.RWMutex
	byTenant   map[uuid.UUID]map[*Conn]struct{}
	perUser    map[userKey]int
	total      int
}

func NewHub() *Hub {
	return &Hub{MaxPerUser: DefaultMaxPerUser, MaxTotal: DefaultMaxTotal,
		byTenant: map[uuid.UUID]map[*Conn]struct{}{}, perUser: map[userKey]int{}}
}

func (h *Hub) Register(p authz.Principal, sessionID uuid.UUID) (*Conn, error) {
	h.mu.Lock()
	defer h.mu.Unlock()
	k := userKey{p.TenantID, p.UserID}
	if h.total >= h.MaxTotal || h.perUser[k] >= h.MaxPerUser {
		return nil, ErrTooManyStreams
	}
	c := &Conn{TenantID: p.TenantID, UserID: p.UserID, SessionID: sessionID, events: make(chan Event, connBuffer),
		recheck: make(chan struct{}, 1), closed: make(chan struct{})}
	c.SetPrincipal(p)
	set := h.byTenant[p.TenantID]
	if set == nil {
		set = map[*Conn]struct{}{}
		h.byTenant[p.TenantID] = set
	}
	set[c] = struct{}{}
	h.perUser[k]++
	h.total++
	return c, nil
}

func (h *Hub) Unregister(c *Conn) {
	h.mu.Lock()
	defer h.mu.Unlock()
	set := h.byTenant[c.TenantID]
	if _, ok := set[c]; !ok {
		return
	}
	delete(set, c)
	if len(set) == 0 {
		delete(h.byTenant, c.TenantID)
	}
	k := userKey{c.TenantID, c.UserID}
	if h.perUser[k]--; h.perUser[k] <= 0 {
		delete(h.perUser, k)
	}
	h.total--
	c.close()
}

func (h *Hub) Count() int {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return h.total
}

func (h *Hub) Dispatch(s Signal) {
	h.mu.RLock()
	defer h.mu.RUnlock()
	for c := range h.byTenant[s.TenantID] {
		if s.Kind == signalSession {
			if c.SessionID == s.SessionID && c.UserID == s.UserID {
				c.close()
			}
			continue
		}
		if s.Kind == signalAccess {
			if c.UserID == s.UserID {
				c.holdDivisionSignalsUntilRecheck()
			}
			continue
		}
		if ev, ok := c.wants(s); ok {
			c.deliver(ev)
		}
	}
}

func (h *Hub) ResyncAll() {
	h.mu.RLock()
	defer h.mu.RUnlock()
	for _, set := range h.byTenant {
		for c := range set {
			c.deliver(Event{Name: EventResync, Data: resyncDataEmptyObj})
		}
	}
}

func (h *Hub) CloseAll() {
	h.mu.RLock()
	defer h.mu.RUnlock()
	for _, set := range h.byTenant {
		for c := range set {
			c.close()
		}
	}
}
