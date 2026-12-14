package httpx

import (
	"context"
	"errors"
	"io"
	"net/http"
	"time"
)

// Large responses (knowledge documents up to 50 MiB, the 25–127 MB editor
// wasm) do not fit the server-wide WriteTimeout on slow links. Instead of a
// longer fixed deadline, the write deadline rolls forward while the client
// keeps reading: before each read of the body (at most once per second) it
// moves to now+ProgressIdle, never beyond start+ProgressMax. A client that
// stops reading for ProgressIdle is cut off; a slow but steady one finishes.
const (
	ProgressIdle = 30 * time.Second
	ProgressMax  = 30 * time.Minute
)

// ProgressReader wraps a response body and extends the connection write
// deadline as the body is read (see ProgressIdle). Seek is forwarded when
// the wrapped reader supports it (http.ServeContent).
type ProgressReader struct {
	r    io.Reader
	rc   *http.ResponseController
	end  time.Time
	last time.Time
}

// NewProgressReader wraps body for a response written to w.
func NewProgressReader(w http.ResponseWriter, body io.Reader) *ProgressReader {
	return &ProgressReader{r: body, rc: http.NewResponseController(w), end: time.Now().Add(ProgressMax)}
}

func (p *ProgressReader) Read(b []byte) (int, error) {
	if now := time.Now(); now.Sub(p.last) >= time.Second {
		p.last = now
		d := now.Add(ProgressIdle)
		if d.After(p.end) {
			d = p.end
		}
		_ = p.rc.SetWriteDeadline(d) // unsupported writer: the server default applies
	}
	return p.r.Read(b)
}

// Seek forwards to the wrapped reader.
func (p *ProgressReader) Seek(offset int64, whence int) (int64, error) {
	s, ok := p.r.(io.Seeker)
	if !ok {
		return 0, errors.New("httpx: body is not seekable")
	}
	return s.Seek(offset, whence)
}

// Close closes the wrapped reader when it is an io.Closer.
func (p *ProgressReader) Close() error {
	if c, ok := p.r.(io.Closer); ok {
		return c.Close()
	}
	return nil
}

type responseWriterKey struct{}

// WithResponseWriter stores w in ctx for handlers that stream a large body
// through ProgressBody (strict handlers do not see the ResponseWriter).
func WithResponseWriter(ctx context.Context, w http.ResponseWriter) context.Context {
	return context.WithValue(ctx, responseWriterKey{}, w)
}

// ProgressBody wraps body in a ProgressReader when ctx carries the response
// writer (WithResponseWriter); otherwise body is returned unchanged.
func ProgressBody(ctx context.Context, body io.ReadCloser) io.ReadCloser {
	w, ok := ctx.Value(responseWriterKey{}).(http.ResponseWriter)
	if !ok {
		return body
	}
	return NewProgressReader(w, body)
}
