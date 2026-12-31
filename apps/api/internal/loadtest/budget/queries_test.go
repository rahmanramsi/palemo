package budget_test

import (
	"fmt"
	"maps"
	"net/http"
	"net/http/httptest"
	"os"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/loadtest/budget"
	"github.com/palemo/palemo/api/internal/loadtest/calls"
	"github.com/palemo/palemo/api/internal/loadtest/dataset"
	"github.com/palemo/palemo/api/internal/loadtest/harness"
	"github.com/palemo/palemo/api/internal/platform/testdb"
)

const (
	fewRows  = 3
	manyRows = 50
)

func plan(rows int) *dataset.Data {
	return dataset.Plan(dataset.Spec{Seed: "budget", Now: time.Now(), Shape: dataset.Rows(rows)})
}

type measured struct {
	status     int
	size       int
	statements []string
	nested     int
	body       string
}

type world struct {
	data    *dataset.Data
	handler http.Handler
}

func newWorld(t *testing.T, rows int) *world {
	t.Helper()
	d := testdb.New(t)
	w := &world{data: plan(rows)}
	conn, err := pgx.ConnectConfig(t.Context(), d.Owner.Config().ConnConfig)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = conn.Close(t.Context()) }()
	if err := dataset.Write(t.Context(), conn, w.data); err != nil {
		t.Fatal(err)
	}
	if err := w.data.WriteSessions(t.Context(), conn, time.Now(), 1); err != nil {
		t.Fatal(err)
	}
	store := harness.NewMemoryStore()
	if _, err := w.data.Upload(t.Context(), store); err != nil {
		t.Fatal(err)
	}
	pool, err := harness.Pool(t.Context(), d.AppURL(), &budget.Tracer{}, nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	if w.handler, err = harness.Handler(t.Context(), pool, store); err != nil {
		t.Fatal(err)
	}
	return w
}

func (w *world) send(t *testing.T, c calls.Call) measured {
	t.Helper()
	r, err := c.Request("http://palemo.test", w.data.SessionToken(c.User, 0))
	if err != nil {
		t.Fatal(err)
	}
	ctx, statements := budget.WithStatements(t.Context())
	recorder := httptest.NewRecorder()
	w.handler.ServeHTTP(recorder, r.WithContext(ctx))
	dependOnRows := slices.DeleteFunc(statements.List(), isSessionTouchDueOncePerMinute)
	return measured{status: recorder.Code, size: recorder.Body.Len(), statements: dependOnRows, nested: statements.Nested(), body: recorder.Body.String()}
}

func isSessionTouchDueOncePerMinute(sql string) bool {
	return strings.HasPrefix(strings.TrimSpace(sql), "UPDATE sessions\nSET last_seen_at")
}

func all(d *dataset.Data) []calls.Call { return append(calls.Reads(d), calls.Writes(d)...) }

func TestStaticEveryOperationHasABudget(t *testing.T) {
	b, err := budget.Load()
	if err != nil {
		t.Fatal(err)
	}
	for _, problem := range b.Problems(authz.Policies, all(plan(fewRows))) {
		t.Error(problem)
	}
}

func TestStaticNewOperationWithoutABudgetFails(t *testing.T) {
	b, err := budget.Load()
	if err != nil {
		t.Fatal(err)
	}
	policies := maps.Clone(authz.Policies)
	policies["listSomethingNew"] = authz.Policy{Pattern: "GET /something"}
	policies["changeSomethingNew"] = authz.Policy{Pattern: "POST /something"}
	problems := strings.Join(b.Problems(policies, all(plan(fewRows))), "\n")
	for _, want := range []string{"listSomethingNew has no request", "changeSomethingNew has no request"} {
		if !strings.Contains(problems, want) {
			t.Errorf("problems lack %q:\n%s", want, problems)
		}
	}
}

func TestQueryCountDoesNotGrowWithRows(t *testing.T) {
	t.Parallel()
	b, err := budget.Load()
	if err != nil {
		t.Fatal(err)
	}
	few, many := newWorld(t, fewRows), newWorld(t, manyRows)
	fewCalls, manyCalls := all(few.data), all(many.data)
	var report strings.Builder
	for i, c := range fewCalls {
		small, large := few.send(t, c), many.send(t, manyCalls[i])
		limit, _ := b.Limit(c.Key())
		fmt.Fprintf(&report, "%s\t%d\t%d\t%d\t%d\t%d\n", c.Key(), small.status, len(small.statements), len(large.statements), small.size, large.size)
		if small.status >= 300 || large.status >= 300 {
			t.Errorf("%s: status %d with few rows, %d with many: %.300s %.300s", c.Key(), small.status, large.status, small.body, large.body)
			continue
		}
		if small.nested+large.nested > 0 {
			t.Errorf("%s: asks the pool for a second connection while holding one; enough of these at once block every request", c.Key())
		}
		if c.Grows && large.size <= small.size {
			t.Errorf("%s: %d bytes with %d rows and %d bytes with %d rows; the request does not reach the larger data", c.Key(), small.size, fewRows, large.size, manyRows)
		}
		if len(small.statements) != len(large.statements) {
			t.Errorf("%s: %d queries with %d rows but %d with %d rows; repeated:\n%s", c.Key(), len(small.statements), fewRows, len(large.statements), manyRows,
				strings.Join(budget.Repeated(small.statements, large.statements), "\n---\n"))
		}
		if most := max(len(small.statements), len(large.statements)); most > limit.Queries {
			t.Errorf("%s: %d queries, budget %d", c.Key(), most, limit.Queries)
		}
	}
	if path := os.Getenv("BUDGET_REPORT"); path != "" {
		if err := os.WriteFile(path, []byte(report.String()), 0o600); err != nil {
			t.Fatal(err)
		}
	}
}

func TestQueryPerRowIsCaught(t *testing.T) {
	small := []string{"SELECT tasks", "SELECT user"}
	large := []string{"SELECT tasks", "SELECT user", "SELECT user", "SELECT user"}
	if got := budget.Repeated(small, large); !slices.Equal(got, []string{"SELECT user"}) {
		t.Fatalf("repeated = %q", got)
	}
}
