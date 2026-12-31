package httpx

import (
	"context"
	"errors"
	"io"
	"net/http"
	"time"
)

const (
	ProgressIdle = 30 * time.Second
	ProgressMax  = 30 * time.Minute
)

const deadlineExtendInterval = time.Second

type ProgressReader struct {
	r    io.Reader
	rc   *http.ResponseController
	end  time.Time
	last time.Time
}

func NewProgressReader(w http.ResponseWriter, body io.Reader) *ProgressReader {
	return &ProgressReader{r: body, rc: http.NewResponseController(w), end: time.Now().Add(ProgressMax)}
}

func (p *ProgressReader) Read(b []byte) (int, error) {
	if now := time.Now(); now.Sub(p.last) >= deadlineExtendInterval {
		p.last = now
		d := now.Add(ProgressIdle)
		if d.After(p.end) {
			d = p.end
		}
		_ = p.rc.SetWriteDeadline(d)
	}
	return p.r.Read(b)
}

func (p *ProgressReader) Seek(offset int64, whence int) (int64, error) {
	s, ok := p.r.(io.Seeker)
	if !ok {
		return 0, errors.New("httpx: body is not seekable")
	}
	return s.Seek(offset, whence)
}

func (p *ProgressReader) Close() error {
	if c, ok := p.r.(io.Closer); ok {
		return c.Close()
	}
	return nil
}

type responseWriterKey struct{}

func WithResponseWriter(ctx context.Context, w http.ResponseWriter) context.Context {
	return context.WithValue(ctx, responseWriterKey{}, w)
}

func ProgressBody(ctx context.Context, body io.ReadCloser) io.ReadCloser {
	w, ok := ctx.Value(responseWriterKey{}).(http.ResponseWriter)
	if !ok {
		return body
	}
	return NewProgressReader(w, body)
}
