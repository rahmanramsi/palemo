package realtime_test

import (
	"errors"
	"slices"
	"testing"
	"uuid"

	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/realtime"
)

func staff(tenant, division uuid.UUID) authz.Principal {
	return authz.Principal{TenantID: tenant, UserID: uuid.NewV7(), Memberships: []authz.Membership{{DivisionID: division, Role: authz.DivisionRoleStaff}}}
}

func drain(c *realtime.Conn) []realtime.Event {
	var out []realtime.Event
	for {
		select {
		case ev := <-c.Events():
			out = append(out, ev)
		default:
			return out
		}
	}
}

func TestHubRoutesSignalsByTenantDivisionAndRecipient(t *testing.T) {
	hub := realtime.NewHub()
	tenantA, tenantB := uuid.NewV7(), uuid.NewV7()
	divA, divB := uuid.NewV7(), uuid.NewV7()
	a, _ := hub.Register(staff(tenantA, divA), uuid.NewV7())
	other, _ := hub.Register(staff(tenantA, divB), uuid.NewV7())
	foreign, _ := hub.Register(staff(tenantB, divA), uuid.NewV7())
	task := uuid.NewV7()

	hub.Dispatch(realtime.Signal{Kind: "task", TenantID: tenantA, DivisionID: divA, ID: task})
	if evs := drain(a); len(evs) != 1 || evs[0].Name != realtime.EventTaskChanged || evs[0].Data != `{"id":"`+task.String()+`"}` {
		t.Fatalf("division reader got %+v", evs)
	}
	if evs := drain(other); len(evs) != 0 {
		t.Fatalf("reader of another division got %+v", evs)
	}
	if evs := drain(foreign); len(evs) != 0 {
		t.Fatalf("other tenant got %+v", evs)
	}

	hub.Dispatch(realtime.Signal{Kind: "comment", TenantID: tenantA, DivisionID: divA, ID: task, Users: []uuid.UUID{other.UserID}})
	if evs := drain(other); len(evs) != 1 || evs[0].Name != realtime.EventTaskComments {
		t.Fatalf("involved reviewer got %+v", evs)
	}
	drain(a)

	hub.Dispatch(realtime.Signal{Kind: "inbox", TenantID: tenantA, UserID: a.UserID})
	if evs := drain(a); len(evs) != 1 || evs[0].Name != realtime.EventInboxChanged {
		t.Fatalf("recipient got %+v", evs)
	}
	if evs := drain(other); len(evs) != 0 {
		t.Fatalf("non-recipient got %+v", evs)
	}
	hub.Dispatch(realtime.Signal{Kind: "inbox", TenantID: tenantB, UserID: a.UserID})
	if evs := drain(a); len(evs) != 0 {
		t.Fatalf("inbox signal of another tenant delivered: %+v", evs)
	}
}

func TestHubDeliversKnowledgeOnlyToReaders(t *testing.T) {
	hub := realtime.NewHub()
	tenant, divA, divB := uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	author, _ := hub.Register(staff(tenant, divA), uuid.NewV7())
	reader, _ := hub.Register(staff(tenant, divB), uuid.NewV7())
	boss := authz.Principal{TenantID: tenant, UserID: uuid.NewV7(), TenantRole: authz.TenantRoleAdmin}
	admin, _ := hub.Register(boss, uuid.NewV7())
	foreign, _ := hub.Register(staff(uuid.NewV7(), divA), uuid.NewV7())
	item := uuid.NewV7()
	send := func(signal string, want ...*realtime.Conn) {
		t.Helper()
		s, err := realtime.ParseSignal(signal)
		if err != nil {
			t.Fatal(err)
		}
		hub.Dispatch(s)
		for _, c := range []*realtime.Conn{author, reader, admin, foreign} {
			evs := drain(c)
			if slices.Contains(want, c) != (len(evs) == 1) || len(evs) == 1 && evs[0].Data != `{"id":"`+item.String()+`"}` {
				t.Errorf("%s: %s got %+v", signal, c.UserID, evs)
			}
		}
	}
	head := `","t":"` + tenant.String() + `","id":"` + item.String() + `"`
	for _, kind := range []string{"knowledge", "knowledge_comment"} {
		start := `{"k":"` + kind + head
		send(start+`,"u":["`+author.UserID.String()+`"]}`, author)
		send(start+`,"ds":["`+divA.String()+`"]}`, author, admin)
		send(start+`,"ds":["`+divB.String()+`"],"u":["`+author.UserID.String()+`"]}`, author, reader, admin)
		send(start + `}`)
	}
}

func TestHubReadsAccessAgainOnlyForTheUserWhoLostIt(t *testing.T) {
	hub := realtime.NewHub()
	tenant, div := uuid.NewV7(), uuid.NewV7()
	removed, _ := hub.Register(staff(tenant, div), uuid.NewV7())
	colleague, _ := hub.Register(staff(tenant, div), uuid.NewV7())
	mustRecheck := func(c *realtime.Conn) bool {
		select {
		case <-c.AccessChanged():
			return true
		default:
			return false
		}
	}
	task := realtime.Signal{Kind: "task", TenantID: tenant, DivisionID: div, ID: uuid.NewV7()}
	hub.Dispatch(realtime.Signal{Kind: "access", TenantID: tenant, UserID: removed.UserID})
	hub.Dispatch(task)
	if evs := drain(removed); len(evs) != 0 {
		t.Fatalf("signals before the access was read again: %+v", evs)
	}
	if evs := drain(colleague); len(evs) != 1 {
		t.Fatalf("colleague got %+v", evs)
	}
	if !mustRecheck(removed) || mustRecheck(colleague) {
		t.Fatal("only the user whose access changed must be read again")
	}
	removed.SetPrincipal(staff(tenant, uuid.NewV7()))
	hub.Dispatch(task)
	if evs := drain(removed); len(evs) != 0 {
		t.Fatalf("signals of the division after removal: %+v", evs)
	}
	hub.Dispatch(realtime.Signal{Kind: "access", TenantID: uuid.NewV7(), UserID: removed.UserID})
	if mustRecheck(removed) {
		t.Fatal("access signal of another tenant delivered")
	}
}

func TestHubBackpressureMarksResyncInsteadOfBlocking(t *testing.T) {
	hub := realtime.NewHub()
	tenant, div := uuid.NewV7(), uuid.NewV7()
	c, _ := hub.Register(staff(tenant, div), uuid.NewV7())
	for range 100 {
		hub.Dispatch(realtime.Signal{Kind: "task", TenantID: tenant, DivisionID: div, ID: uuid.NewV7()})
	}
	if n := len(drain(c)); n == 0 || n >= 100 {
		t.Fatalf("buffered %d events", n)
	}
	if !c.TakeResync() || c.TakeResync() {
		t.Fatal("overflow did not mark a single resync")
	}
	hub.ResyncAll()
	if evs := drain(c); len(evs) != 1 || evs[0].Name != realtime.EventResync {
		t.Fatalf("resync all = %+v", evs)
	}
}

func TestHubLimitsAndSessionClose(t *testing.T) {
	hub := realtime.NewHub()
	hub.MaxPerUser, hub.MaxTotal = 2, 3
	tenant, div := uuid.NewV7(), uuid.NewV7()
	p := staff(tenant, div)
	session := uuid.NewV7()
	c1, err1 := hub.Register(p, session)
	c2, err2 := hub.Register(p, uuid.NewV7())
	if err1 != nil || err2 != nil {
		t.Fatal(err1, err2)
	}
	if _, err := hub.Register(p, uuid.NewV7()); !errors.Is(err, realtime.ErrTooManyStreams) {
		t.Fatalf("third stream for one user: %v", err)
	}
	if _, err := hub.Register(staff(tenant, div), uuid.NewV7()); err != nil {
		t.Fatal(err)
	}
	if _, err := hub.Register(staff(tenant, div), uuid.NewV7()); !errors.Is(err, realtime.ErrTooManyStreams) {
		t.Fatalf("process limit: %v", err)
	}
	hub.Dispatch(realtime.Signal{Kind: "session", TenantID: tenant, UserID: p.UserID, SessionID: session})
	select {
	case <-c1.Closed():
	default:
		t.Fatal("revoked session stream still open")
	}
	select {
	case <-c2.Closed():
		t.Fatal("other session closed")
	default:
	}
	hub.Unregister(c1)
	if hub.Count() != 2 {
		t.Fatalf("count = %d", hub.Count())
	}
}

func TestParseSignal(t *testing.T) {
	tenant, div, task, user := uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	s, err := realtime.ParseSignal(`{"k":"task","t":"` + tenant.String() + `","d":"` + div.String() + `","id":"` + task.String() + `","u":["` + user.String() + `"]}`)
	if err != nil || s.TenantID != tenant || s.DivisionID != div || s.ID != task || len(s.Users) != 1 || s.Users[0] != user {
		t.Fatalf("task signal = %+v %v", s, err)
	}
	s, err = realtime.ParseSignal(`{"k":"inbox","t":"` + tenant.String() + `","u":"` + user.String() + `"}`)
	if err != nil || s.UserID != user {
		t.Fatalf("inbox signal = %+v %v", s, err)
	}
	if _, err := realtime.ParseSignal(`not json`); err == nil {
		t.Fatal("garbage accepted")
	}
}
