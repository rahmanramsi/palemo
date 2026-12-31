package idempotency

import (
	"bytes"
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"reflect"
	"strings"
	"time"

	"encoding/json/jsontext"
	"encoding/json/v2"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/db"
	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/platform/httpx"
	"github.com/palemo/palemo/api/internal/platform/intconv"
)

const (
	CodeInProgress = "idempotency_in_progress"
	CodeKeyReused  = "idempotency_key_reused"
)

const DefaultTTL = 24 * time.Hour

var (
	errInProgress = apperr.New(apperr.ErrConflict, CodeInProgress,
		"A request with this Idempotency-Key is still being processed. Retry later.")
	errAccessChanged = apperr.New(apperr.ErrForbidden, authz.CodeForbidden,
		"Your access changed after this request was first sent.")
	errKeyReused = apperr.New(apperr.ErrValidation, CodeKeyReused,
		"This Idempotency-Key was already used with a different request.")
)

var replayedHeaders = []string{"Content-Type", "Location", "ETag"}

type HandlerFunc = func(ctx context.Context, w http.ResponseWriter, r *http.Request, request any) (any, error)

type Service struct {
	Pool   db.Beginner
	TTL    time.Duration
	Logger *slog.Logger
	Now    func() time.Time
}

type txKey struct{}

func TxFrom(ctx context.Context) (pgx.Tx, bool) {
	tx, ok := ctx.Value(txKey{}).(pgx.Tx)
	return tx, ok
}

type commitHooksKey struct{}

type commitHooks struct{ run []func() }

func AfterCommit(ctx context.Context, fn func()) {
	if hooks, ok := ctx.Value(commitHooksKey{}).(*commitHooks); ok {
		hooks.run = append(hooks.run, fn)
		return
	}
	fn()
}

func (s *Service) Middleware() func(f HandlerFunc, operation string) HandlerFunc {
	return func(f HandlerFunc, operation string) HandlerFunc {
		return func(ctx context.Context, w http.ResponseWriter, r *http.Request, request any) (any, error) {
			key, ok := keyOf(request)
			if !ok {
				return f(ctx, w, r, request)
			}
			if err := ValidKey(key); err != nil {
				return nil, err
			}
			if isPreSessionOperationEnforcingIdempotencyItself(ctx, operation) {
				return f(ctx, w, r, request)
			}
			if StreamedBodyOperations[operation] {
				d := &Deferred{s: s, w: w, r: r, request: withoutRawBody(request), operation: operation, key: key}
				return f(context.WithValue(ctx, deferredKey{}, d), w, r, request)
			}
			return s.do(ctx, w, r, request, operation, key, f)
		}
	}
}

func isPreSessionOperationEnforcingIdempotencyItself(ctx context.Context, operation string) bool {
	if _, ok := authz.PrincipalFrom(ctx); ok {
		return false
	}
	_, pol, known := authz.ByStrictName(operation)
	return known && pol.Auth == authz.AuthNone
}

type rolledBackNonSuccessResponse struct{ rec *recorder }

func (rolledBackNonSuccessResponse) Error() string {
	return "idempotency: non-success response, rolled back"
}

func (s *Service) do(ctx context.Context, w http.ResponseWriter, r *http.Request, request any, operation, key string, f HandlerFunc) (any, error) {
	if _, err := authz.MustPrincipal(ctx); err != nil {
		return nil, err
	}
	request, raw, err := bufferRawBody(request)
	if err != nil {
		return nil, err
	}
	var digest []byte
	if raw != nil {
		sum := sha256.Sum256(raw)
		digest = sum[:]
	}
	fp, err := fingerprint(r, request, digest)
	if err != nil {
		return nil, err
	}
	_, err = s.run(ctx, w, r, operation, key, fp, func(ctx context.Context) (any, error) { return f(ctx, w, r, request) })
	return nil, err
}

var StreamedBodyOperations = map[string]bool{"CreateTaskAttachment": true, "CreateKpiCheckinEvidenceFile": true, "CreateKpiEvidenceUpload": true,
	"AddKnowledgeDocumentMedia": true, "ImportKnowledge": true}

type deferredKey struct{}

type Deferred struct {
	s         *Service
	w         http.ResponseWriter
	r         *http.Request
	request   any
	operation string
	key       string
}

func DeferredFrom(ctx context.Context) (*Deferred, bool) {
	d, ok := ctx.Value(deferredKey{}).(*Deferred)
	return d, ok
}

func (d *Deferred) Run(ctx context.Context, contentSHA256 []byte, fn func(ctx context.Context) (any, error)) (replayed bool, err error) {
	fp, err := fingerprint(d.r, d.request, contentSHA256)
	if err != nil {
		return false, err
	}
	return d.s.run(ctx, d.w, d.r, d.operation, d.key, fp, fn)
}

func (s *Service) run(ctx context.Context, w http.ResponseWriter, r *http.Request, operation, key string, fp []byte,
	f func(ctx context.Context) (any, error)) (replayed bool, err error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return false, err
	}
	ttl := s.TTL
	if ttl <= 0 {
		ttl = DefaultTTL
	}
	now := time.Now
	if s.Now != nil {
		now = s.Now
	}
	route := r.Pattern
	var out *recorder
	hooks := &commitHooks{}

	err = db.InTenantTx(ctx, s.Pool, p.TenantID, func(tx pgx.Tx) error {
		qq := q.New(tx)
		n, err := qq.ClaimIdempotencyKey(ctx, q.ClaimIdempotencyKeyParams{
			TenantID: p.TenantID, ActorID: p.UserID, Key: key,
			Method: r.Method, Route: route, RequestFingerprint: fp,
			ExpiresAt: pgtype.Timestamptz{Time: now().Add(ttl), Valid: true},
		})
		if err != nil {
			if isLockTimeout(err) {
				return errInProgress
			}
			return fmt.Errorf("idempotency: claim: %w", err)
		}
		liveKeyAlreadyClaimed := n == 0
		if liveKeyAlreadyClaimed {
			row, err := qq.LockIdempotencyKey(ctx, q.LockIdempotencyKeyParams{TenantID: p.TenantID, ActorID: p.UserID, Key: key})
			if err != nil {
				if isLockTimeout(err) {
					return errInProgress
				}
				return fmt.Errorf("idempotency: lock: %w", err)
			}
			if row.Method != r.Method || row.Route != route || !bytes.Equal(row.RequestFingerprint, fp) {
				return errKeyReused
			}
			if row.Status != "completed" || !row.ResponseStatus.Valid {
				return errInProgress
			}
			out = &recorder{header: http.Header{}, status: int(row.ResponseStatus.Int16)}
			if len(row.ResponseHeaders) > 0 {
				var hs map[string]string
				if err := json.Unmarshal(row.ResponseHeaders, &hs); err != nil {
					return fmt.Errorf("idempotency: stored headers: %w", err)
				}
				kept, err := stillHolds(p, hs[storedRights])
				if err != nil {
					return fmt.Errorf("idempotency: stored rights: %w", err)
				}
				if !kept {
					return errAccessChanged
				}
				for _, k := range replayedHeaders {
					if v := hs[k]; v != "" {
						out.header.Set(k, v)
					}
				}
			}
			out.body.Write(row.ResponseBody)
			replayed = true
			return nil
		}

		resp, err := f(context.WithValue(context.WithValue(ctx, txKey{}, tx), commitHooksKey{}, hooks))
		if err != nil {
			return err
		}
		rec, err := render(resp, operation)
		if err != nil {
			return err
		}
		if rec.status >= 400 {
			return rolledBackNonSuccessResponse{rec: rec}
		}
		held, err := rightsOf(p)
		if err != nil {
			return err
		}
		hs := map[string]string{storedRights: held}
		for _, h := range replayedHeaders {
			if v := rec.header.Get(h); v != "" {
				hs[h] = v
			}
		}
		hb, err := json.Marshal(hs, json.Deterministic(true))
		if err != nil {
			return err
		}
		status := intconv.SaturateInt16(rec.status)
		if _, err := qq.CompleteIdempotencyKey(ctx, q.CompleteIdempotencyKeyParams{
			ResponseStatus: status, ResponseHeaders: hb, ResponseBody: rec.body.Bytes(),
			TenantID: p.TenantID, ActorID: p.UserID, Key: key,
		}); err != nil {
			return fmt.Errorf("idempotency: complete: %w", err)
		}
		out = rec
		return nil
	})
	if st, ok := errors.AsType[rolledBackNonSuccessResponse](err); ok {
		out, err, hooks.run = st.rec, nil, nil
	}
	if err != nil {
		return false, err
	}
	for _, fn := range hooks.run {
		fn()
	}
	out.writeTo(w)
	return replayed, nil
}

const (
	MinKeyLen = 8
	MaxKeyLen = 255
)

func ValidKey(key string) error {
	ok := len(key) >= MinKeyLen && len(key) <= MaxKeyLen
	for i := 0; ok && i < len(key); i++ {
		ok = key[i] >= 0x21 && key[i] <= 0x7E
	}
	if ok {
		return nil
	}
	const msg = "Idempotency-Key must be 8 to 255 printable ASCII characters without spaces."
	e := apperr.New(apperr.ErrBadRequest, httpx.CodeInvalidParameter, msg)
	e.Fields = []apperr.FieldError{{Field: "Idempotency-Key", Code: httpx.CodeInvalidParameter, Message: msg}}
	return e
}

func keyOf(request any) (string, bool) {
	v := reflect.ValueOf(request)
	if v.Kind() == reflect.Pointer {
		v = v.Elem()
	}
	if v.Kind() != reflect.Struct {
		return "", false
	}
	params := v.FieldByName("Params")
	if !params.IsValid() || params.Kind() != reflect.Struct {
		return "", false
	}
	k := params.FieldByName("IdempotencyKey")
	if !k.IsValid() || k.Kind() != reflect.String {
		return "", false
	}
	return k.String(), true
}

func fingerprint(r *http.Request, request any, rawBodySHA256 []byte) ([]byte, error) {
	body, err := json.Marshal(withoutRawBody(request), httpx.MarshalOptions, json.Deterministic(true), jsontext.AllowInvalidUTF8(true))
	if err != nil {
		return nil, fmt.Errorf("idempotency: fingerprint: %w", err)
	}
	h := sha256.New()
	h.Write([]byte(r.Method + "\n" + r.Pattern + "\n" + r.URL.EscapedPath() + "\n"))
	h.Write(body)
	if rawBodySHA256 != nil {
		h.Write([]byte("\nraw:"))
		h.Write(rawBodySHA256)
	}
	return h.Sum(nil), nil
}

func rawBodyField(request any) (cp reflect.Value, field reflect.Value, ok bool) {
	v := reflect.ValueOf(request)
	if !v.IsValid() || v.Kind() != reflect.Struct {
		return reflect.Value{}, reflect.Value{}, false
	}
	f, found := v.Type().FieldByName("Body")
	if !found || f.Type != reflect.TypeFor[io.Reader]() {
		return reflect.Value{}, reflect.Value{}, false
	}
	cp = reflect.New(v.Type()).Elem()
	cp.Set(v)
	return cp, cp.FieldByIndex(f.Index), true
}

func bufferRawBody(request any) (any, []byte, error) {
	cp, field, ok := rawBodyField(request)
	if !ok || field.IsNil() {
		return request, nil, nil
	}
	rd, _ := field.Interface().(io.Reader)
	raw, err := io.ReadAll(rd)
	if err != nil {
		return nil, nil, err
	}
	field.Set(reflect.ValueOf(io.Reader(bytes.NewReader(raw))))
	return cp.Interface(), raw, nil
}

func withoutRawBody(request any) any {
	cp, field, ok := rawBodyField(request)
	if !ok {
		return request
	}
	field.Set(reflect.Zero(field.Type()))
	return cp.Interface()
}

func render(resp any, operation string) (*recorder, error) {
	rec := &recorder{header: http.Header{}}
	if resp == nil {
		return nil, errors.New("idempotency: handler returned no response")
	}
	m := reflect.ValueOf(resp).MethodByName("Visit" + operation + "Response")
	if !m.IsValid() {
		return nil, fmt.Errorf("idempotency: %T has no Visit%sResponse", resp, operation)
	}
	out := m.Call([]reflect.Value{reflect.ValueOf(http.ResponseWriter(rec))})
	if err, _ := out[0].Interface().(error); err != nil {
		return nil, err
	}
	if rec.status == 0 {
		rec.status = http.StatusOK
	}
	return rec, nil
}

const pgLockNotAvailable = "55P03"

func isLockTimeout(err error) bool {
	pg, ok := errors.AsType[*pgconn.PgError](err)
	return ok && pg.Code == pgLockNotAvailable
}

type recorder struct {
	header http.Header
	status int
	body   bytes.Buffer
}

func (r *recorder) Header() http.Header { return r.header }
func (r *recorder) WriteHeader(code int) {
	if r.status == 0 {
		r.status = code
	}
}
func (r *recorder) Write(b []byte) (int, error) {
	if r.status == 0 {
		r.status = http.StatusOK
	}
	return r.body.Write(b)
}

func (r *recorder) writeTo(w http.ResponseWriter) {
	h := w.Header()
	for k, vs := range r.header {
		isStoredRequestsID := strings.EqualFold(k, "X-Request-Id")
		if isStoredRequestsID {
			continue
		}
		h[k] = vs
	}
	w.WriteHeader(r.status)
	_, _ = w.Write(r.body.Bytes())
}
