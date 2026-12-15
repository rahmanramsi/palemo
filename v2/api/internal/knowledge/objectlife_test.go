package knowledge

import (
	"context"
	"errors"
	"io"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/objectstore"
)

func TestTxOutcomeSeparatesRollbackFromCommitFailure(t *testing.T) {
	t.Parallel()
	bodyErr := errors.New("body")
	var failed txOutcome
	if err := failed.track(func(pgx.Tx) error { return bodyErr })(nil); !errors.Is(err, bodyErr) || !failed.rolledBack() {
		t.Fatalf("body error: %v rolledBack=%v", err, failed.rolledBack())
	}
	var committing txOutcome
	run := func(fn func(pgx.Tx) error) error {
		if err := fn(nil); err != nil {
			return err
		}
		return errors.New("commit tx: connection reset")
	}
	if err := run(committing.track(func(pgx.Tx) error { return nil })); err == nil || committing.rolledBack() {
		t.Fatalf("commit error must keep the object: %v rolledBack=%v", err, committing.rolledBack())
	}
}

type slowOpen struct {
	objectstore.Store
	wait time.Duration
}

func (s slowOpen) Open(ctx context.Context, _ string, _ int64) (io.ReadCloser, error) {
	select {
	case <-time.After(s.wait):
	case <-ctx.Done():
		return nil, ctx.Err()
	}
	return io.NopCloser(&ctxReader{ctx: ctx, r: strings.NewReader("document")}), nil
}

type ctxReader struct {
	ctx context.Context
	r   io.Reader
}

func (c *ctxReader) Read(b []byte) (int, error) {
	if err := c.ctx.Err(); err != nil {
		return 0, err
	}
	return c.r.Read(b)
}

func TestOpenStreamIsBoundedByTheRequestButOutlivesIt(t *testing.T) {
	t.Parallel()
	ctx, cancel := context.WithTimeout(context.Background(), 100*time.Millisecond)
	defer cancel()
	start := time.Now()
	if _, err := openStream(ctx, slowOpen{wait: time.Minute}, "k", 8); !errors.Is(err, context.DeadlineExceeded) {
		t.Fatalf("hung open: %v", err)
	}
	if d := time.Since(start); d > 5*time.Second {
		t.Fatalf("hung open returned after %v", d)
	}

	reqCtx, endRequest := context.WithCancel(context.Background())
	body, err := openStream(reqCtx, slowOpen{}, "k", 8)
	if err != nil {
		t.Fatal(err)
	}
	endRequest()
	got, err := io.ReadAll(body)
	_ = body.Close()
	if err != nil || string(got) != "document" {
		t.Fatalf("stream after the handler returned: %q %v", got, err)
	}
}
