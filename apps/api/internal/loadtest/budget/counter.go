package budget

import (
	"context"
	"strings"
	"sync"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Statements struct {
	mu     sync.Mutex
	list   []string
	held   int
	nested int
}

func (s *Statements) add(sql string) {
	if s == nil || transactionControl(sql) || jobQueueWakeUp(sql) {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.list = append(s.list, sql)
}

func (s *Statements) List() []string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return append([]string(nil), s.list...)
}

func (s *Statements) Nested() int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.nested
}

func (s *Statements) hold(change int) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if change > 0 && s.held > 0 {
		s.nested++
	}
	s.held += change
}

func transactionControl(sql string) bool {
	word, _, _ := strings.Cut(strings.ToLower(strings.TrimSpace(sql)), " ")
	switch word {
	case "begin", "commit", "rollback", "savepoint", "release":
		return true
	}
	return false
}

func jobQueueWakeUp(sql string) bool { return strings.Contains(sql, "topic_to_notify") }

type statementsKey struct{}

func WithStatements(ctx context.Context) (context.Context, *Statements) {
	s := &Statements{}
	return context.WithValue(ctx, statementsKey{}, s), s
}

func statementsFrom(ctx context.Context) *Statements {
	s, _ := ctx.Value(statementsKey{}).(*Statements)
	return s
}

type Tracer struct{ holders sync.Map }

func (t *Tracer) TraceAcquireStart(ctx context.Context, _ *pgxpool.Pool, _ pgxpool.TraceAcquireStartData) context.Context {
	return ctx
}

func (t *Tracer) TraceAcquireEnd(ctx context.Context, _ *pgxpool.Pool, data pgxpool.TraceAcquireEndData) {
	if s := statementsFrom(ctx); s != nil && data.Conn != nil {
		s.hold(1)
		t.holders.Store(data.Conn, s)
	}
}

func (t *Tracer) TraceRelease(_ *pgxpool.Pool, data pgxpool.TraceReleaseData) {
	if s, ok := t.holders.LoadAndDelete(data.Conn); ok {
		if statements, ok := s.(*Statements); ok {
			statements.hold(-1)
		}
	}
}

func (*Tracer) TraceQueryStart(ctx context.Context, _ *pgx.Conn, data pgx.TraceQueryStartData) context.Context {
	statementsFrom(ctx).add(data.SQL)
	return ctx
}

func (*Tracer) TraceQueryEnd(context.Context, *pgx.Conn, pgx.TraceQueryEndData) {}

func (*Tracer) TraceBatchStart(ctx context.Context, _ *pgx.Conn, data pgx.TraceBatchStartData) context.Context {
	for _, item := range data.Batch.QueuedQueries {
		statementsFrom(ctx).add(item.SQL)
	}
	return ctx
}

func (*Tracer) TraceBatchQuery(context.Context, *pgx.Conn, pgx.TraceBatchQueryData) {}

func (*Tracer) TraceBatchEnd(context.Context, *pgx.Conn, pgx.TraceBatchEndData) {}

func (*Tracer) TraceCopyFromStart(ctx context.Context, _ *pgx.Conn, data pgx.TraceCopyFromStartData) context.Context {
	statementsFrom(ctx).add("copy " + data.TableName.Sanitize())
	return ctx
}

func (*Tracer) TraceCopyFromEnd(context.Context, *pgx.Conn, pgx.TraceCopyFromEndData) {}

func Repeated(small, large []string) []string {
	count := map[string]int{}
	for _, sql := range small {
		count[sql]--
	}
	for _, sql := range large {
		count[sql]++
	}
	var out []string
	for _, sql := range large {
		if count[sql] > 0 {
			out = append(out, sql)
			count[sql] = 0
		}
	}
	return out
}
