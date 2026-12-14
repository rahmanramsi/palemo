// Package idempotency implements the Idempotency-Key protocol (PLAN §2a/§2c,
// draft-ietf-httpapi-idempotency-key-header) for every operation whose
// contract declares the Idempotency-Key header parameter.
//
// Everything happens in ONE tenant transaction: claim the key, run the
// handler (mutation + audit through the ambient transaction, see TxFrom),
// render the response, store it with the key, commit. A key can therefore
// never stay "processing" after a crash or rollback.
//
//   - Same key, same fingerprint, completed → the stored status, headers
//     (Content-Type, Location, ETag) and body are replayed.
//   - Same key, different method/route/payload → 422 idempotency_key_reused.
//   - Same key still being processed by another transaction → the claim
//     waits up to lock_timeout (2 s), then 409 idempotency_in_progress.
//   - Handler error or a 4xx/5xx response → rollback; nothing is stored, so
//     the client may retry with the same key.
//
// The fingerprint is SHA-256 of method, route pattern, request path and the
// canonical JSON of the decoded request object (path params, headers such as
// If-Match, and body).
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

	"encoding/json/v2"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
)

// Problem codes (openapi.yaml Conflict / UnprocessableEntity).
const (
	CodeInProgress = "idempotency_in_progress"
	CodeKeyReused  = "idempotency_key_reused"
)

// DefaultTTL is how long a key is kept (contract: 24 h).
const DefaultTTL = 24 * time.Hour

var (
	errInProgress = apperr.New(apperr.ErrConflict, CodeInProgress,
		"A request with this Idempotency-Key is still being processed. Retry later.")
	errKeyReused = apperr.New(apperr.ErrValidation, CodeKeyReused,
		"This Idempotency-Key was already used with a different request.")
)

// replayedHeaders are stored with the response and replayed.
var replayedHeaders = []string{"Content-Type", "Location", "ETag"}

// HandlerFunc has the signature of gen.StrictHandlerFunc (a type alias), so
// Middleware is assignable to gen.StrictMiddlewareFunc without importing gen.
type HandlerFunc = func(ctx context.Context, w http.ResponseWriter, r *http.Request, request any) (any, error)

// Service runs the protocol.
type Service struct {
	Pool   db.Beginner
	TTL    time.Duration // DefaultTTL when 0
	Logger *slog.Logger
	Now    func() time.Time // time.Now when nil
}

type txKey struct{}

// TxFrom returns the ambient transaction opened by the middleware for an
// idempotent operation. Handlers must run their mutation and audit in it
// (handlers.Deps.InTx does this automatically).
func TxFrom(ctx context.Context) (pgx.Tx, bool) {
	tx, ok := ctx.Value(txKey{}).(pgx.Tx)
	return tx, ok
}

// Middleware returns the strict middleware. Operations without an
// Idempotency-Key parameter pass through untouched.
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
			// Pre-session operations (policy AuthNone, e.g. the Ecopa workspace
			// onboarding) have no (tenant, actor) scope: the key is validated
			// here and the handler enforces idempotency itself.
			if _, ok := authz.PrincipalFrom(ctx); !ok {
				if _, pol, known := authz.ByStrictName(operation); known && pol.Auth == authz.AuthNone {
					return f(ctx, w, r, request)
				}
			}
			return s.do(ctx, w, r, request, operation, key, f)
		}
	}
}

// stopped carries a non-2xx response produced inside the transaction: the
// transaction is rolled back and the response is still sent.
type stopped struct{ rec *recorder }

func (stopped) Error() string { return "idempotency: non-success response, rolled back" }

func (s *Service) do(ctx context.Context, w http.ResponseWriter, r *http.Request, request any, operation, key string, f HandlerFunc) (any, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return nil, err
	}
	request, raw, err := bufferRawBody(request)
	if err != nil {
		return nil, err
	}
	fp, err := fingerprint(r, request, raw)
	if err != nil {
		return nil, err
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
		if n == 0 { // a live key exists (claim locked it)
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
				for k, v := range hs {
					out.header.Set(k, v)
				}
			}
			out.body.Write(row.ResponseBody)
			return nil
		}

		resp, err := f(context.WithValue(ctx, txKey{}, tx), w, r, request)
		if err != nil {
			return err
		}
		rec, err := render(resp, operation)
		if err != nil {
			return err
		}
		if rec.status >= 400 {
			return stopped{rec: rec}
		}
		hs := map[string]string{}
		for _, h := range replayedHeaders {
			if v := rec.header.Get(h); v != "" {
				hs[h] = v
			}
		}
		hb, err := json.Marshal(hs, json.Deterministic(true))
		if err != nil {
			return err
		}
		status := int16(rec.status) //nolint:gosec // HTTP status codes fit in int16
		if _, err := qq.CompleteIdempotencyKey(ctx, q.CompleteIdempotencyKeyParams{
			ResponseStatus: status, ResponseHeaders: hb, ResponseBody: rec.body.Bytes(),
			TenantID: p.TenantID, ActorID: p.UserID, Key: key,
		}); err != nil {
			return fmt.Errorf("idempotency: complete: %w", err)
		}
		out = rec
		return nil
	})
	if st, ok := errors.AsType[stopped](err); ok {
		out, err = st.rec, nil
	}
	if err != nil {
		return nil, err
	}
	out.writeTo(w)
	return nil, nil // response already written; the strict handler writes nothing
}

// keyOf returns request.Params.IdempotencyKey when the operation declares it.
// Key limits from openapi.yaml components/parameters/IdempotencyKey (the
// generated binder does not enforce them).
const (
	MinKeyLen = 8
	MaxKeyLen = 255
)

// ValidKey checks the contract: 8..255 bytes, each printable ASCII
// (0x21..0x7E). Failure is 400 invalid_parameter naming the header, before
// any database work.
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

func fingerprint(r *http.Request, request any, raw []byte) ([]byte, error) {
	body, err := json.Marshal(withoutRawBody(request), httpx.MarshalOptions, json.Deterministic(true))
	if err != nil {
		return nil, fmt.Errorf("idempotency: fingerprint: %w", err)
	}
	h := sha256.New()
	h.Write([]byte(r.Method + "\n" + r.Pattern + "\n" + r.URL.EscapedPath() + "\n"))
	h.Write(body)
	if raw != nil {
		// Raw (non-JSON) bodies, e.g. the Excel import: the bytes are part of
		// the payload, so the same key with another file → 422 key reused.
		sum := sha256.Sum256(raw)
		h.Write([]byte("\nraw:"))
		h.Write(sum[:])
	}
	return h.Sum(nil), nil
}

// rawBodyField returns the settable copy of a generated request object and
// its `Body io.Reader` field when the operation has a raw (non-JSON) request
// body (oapi-codegen strict server: `Body io.Reader`); ok false otherwise.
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

// bufferRawBody reads a raw request body once (bounded by the route's body
// limit installed before the strict handler: *http.MaxBytesError → 413) and
// returns a request object whose Body replays the bytes for the handler.
// JSON operations are returned unchanged with raw nil.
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

// withoutRawBody blanks a raw Body for JSON fingerprinting (it is hashed
// separately from the buffered bytes).
func withoutRawBody(request any) any {
	cp, field, ok := rawBodyField(request)
	if !ok {
		return request
	}
	field.Set(reflect.Zero(field.Type()))
	return cp.Interface()
}

// render visits a generated response object (Visit<Operation>Response) into
// a recorder.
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

func isLockTimeout(err error) bool {
	pg, ok := errors.AsType[*pgconn.PgError](err)
	return ok && pg.Code == "55P03"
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
		if strings.EqualFold(k, "X-Request-Id") { // keep this request's id
			continue
		}
		h[k] = vs
	}
	w.WriteHeader(r.status)
	_, _ = w.Write(r.body.Bytes())
}
