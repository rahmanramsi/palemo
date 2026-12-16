package files

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"sync"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/objectstore"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/config"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/platform/jobs"
)

const (
	PurposeTaskAttachment = "task_attachment"
	PurposeKpiEvidence    = "kpi_evidence"

	StatusPending   = "pending"
	StatusAvailable = "available"
	StatusBlocked   = "blocked"

	CodeTypeNotAllowed = "file_type_not_allowed"
	CodeQuotaExceeded  = "storage_quota_exceeded"
	CodeNotReady       = "file_not_ready"

	ObjectPrefix = "files/"

	uploadSlots     = 8
	uploadUserSlots = 2
	readPage        = 1 << 20
)

var (
	ErrTypeRejected = apperr.New(apperr.ErrUnsupportedMedia, CodeTypeNotAllowed,
		"Allowed: JPEG, PNG, WebP, PDF, DOCX, XLSX, PPTX, CSV; the content must match the extension.")
	ErrQuotaExceeded = apperr.New(apperr.ErrConflict, CodeQuotaExceeded,
		"The organization's file storage quota would be exceeded.")
	ErrNotReady = apperr.New(apperr.ErrConflict, CodeNotReady, "The file is still being scanned.")
	errLength   = apperr.New(apperr.ErrLengthRequired, httpx.CodeLengthRequired, "Content-Length is required.")
	errShort    = apperr.New(apperr.ErrBadRequest, httpx.CodeInvalidParameter, "The body is shorter than Content-Length.")
)

type Service struct {
	Store  objectstore.Store
	Limits config.Upload
	Jobs   *jobs.Client
	Logger *slog.Logger
}

func (s *Service) limits() config.Upload {
	l := s.Limits
	if l.MaxBytes <= 0 {
		l.MaxBytes = config.DefaultUploadMaxBytes
	}
	if l.TenantQuota <= 0 {
		l.TenantQuota = config.DefaultUploadTenantQuota
	}
	return l
}

func (s *Service) MaxBytes() int64 { return s.limits().MaxBytes }

func (s *Service) Scanning() bool { return s.Limits.ClamdAddr != "" }

func (s *Service) store() (objectstore.Store, error) {
	if s == nil || s.Store == nil {
		return nil, apperr.New(apperr.ErrUnavailable, httpx.CodeUnavailable, "File storage is not configured.")
	}
	return s.Store, nil
}

func ObjectKey(tenantID, id uuid.UUID) string {
	return ObjectPrefix + tenantID.String() + "/" + id.String()
}

type Staged struct {
	ID        uuid.UUID
	Key       string
	Name      string
	MediaType string
	Size      int64
	SHA256    [32]byte
}

func (st Staged) SHA256Hex() string { return hex.EncodeToString(st.SHA256[:]) }

type Upload struct {
	Name          string
	Body          io.Reader
	ContentLength int64
}

func (s *Service) Stage(ctx context.Context, p authz.Principal, up Upload) (Staged, error) {
	store, err := s.store()
	if err != nil {
		return Staged{}, err
	}
	if up.Body == nil || up.ContentLength < 0 {
		return Staged{}, errLength
	}
	if up.ContentLength == 0 {
		return Staged{}, ErrTypeRejected
	}
	if up.ContentLength > s.limits().MaxBytes {
		return Staged{}, &http.MaxBytesError{Limit: s.limits().MaxBytes}
	}
	name := SanitizeName(up.Name)
	f, ok := formatOf(name)
	if name == "" || !ok {
		return Staged{}, ErrTypeRejected
	}
	head := make([]byte, min(int64(HeadBytes), up.ContentLength))
	if _, err := io.ReadFull(up.Body, head); err != nil {
		return Staged{}, readErr(err)
	}
	if !sniff(f, head) {
		return Staged{}, ErrTypeRejected
	}
	releaseUser, err := uploaders.acquire(ctx, userKey{p.TenantID, p.UserID})
	if err != nil {
		return Staged{}, err
	}
	defer releaseUser()
	release, err := acquire(ctx, uploadSem)
	if err != nil {
		return Staged{}, err
	}
	defer release()

	st := Staged{ID: uuid.NewV7(), Name: name, MediaType: f.media, Size: up.ContentLength}
	st.Key = ObjectKey(p.TenantID, st.ID)
	h := sha256.New()
	var guard *textGuard
	sinks := []io.Writer{h}
	if f.media == MediaCSV {
		guard = &textGuard{}
		sinks = append(sinks, guard)
	}
	counted := &countingReader{r: io.MultiReader(bytes.NewReader(head), io.LimitReader(up.Body, up.ContentLength-int64(len(head))))}
	body := io.TeeReader(counted, io.MultiWriter(sinks...))
	if err := store.Put(ctx, st.Key, body, up.ContentLength, f.media); err != nil {
		s.Discard(ctx, st)
		if counted.err != nil {
			return Staged{}, readErr(counted.err)
		}
		return Staged{}, err
	}
	if counted.n != up.ContentLength {
		s.Discard(ctx, st)
		return Staged{}, errShort
	}
	copy(st.SHA256[:], h.Sum(nil))
	if guard != nil && !guard.ok() {
		s.Discard(ctx, st)
		return Staged{}, ErrTypeRejected
	}
	if f.mainPart != "" {
		ra := &rangeReaderAt{size: st.Size, fetch: func(off, length int64) ([]byte, error) {
			return store.ReadRange(ctx, st.Key, off, length)
		}}
		err := checkPackage(f, ra, st.Size)
		if ra.err != nil {
			s.Discard(ctx, st)
			return Staged{}, ra.err
		}
		if err != nil {
			s.Discard(ctx, st)
			return Staged{}, ErrTypeRejected
		}
	}
	return st, nil
}

func readErr(err error) error {
	if mbe, ok := errors.AsType[*http.MaxBytesError](err); ok {
		return mbe
	}
	if errors.Is(err, io.ErrUnexpectedEOF) || errors.Is(err, io.EOF) {
		return errShort
	}
	return err
}

func (s *Service) Discard(ctx context.Context, st Staged) {
	if s == nil || s.Store == nil || st.Key == "" {
		return
	}
	dctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), objectstore.OpTimeout)
	defer cancel()
	if err := s.Store.Delete(dctx, st.Key); err != nil && s.Logger != nil {
		s.Logger.WarnContext(ctx, "staged file not removed; the orphan cleanup will retry", slog.String("error", err.Error()))
	}
}

func (s *Service) Commit(ctx context.Context, tx pgx.Tx, p authz.Principal, st Staged, purpose string) (string, error) {
	qq := q.New(tx)
	if _, err := qq.ReserveFileQuota(ctx, q.ReserveFileQuotaParams{TenantID: p.TenantID, SizeBytes: st.Size,
		Quota: s.limits().TenantQuota}); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return "", ErrQuotaExceeded
		}
		return "", err
	}
	status := StatusAvailable
	if s.Scanning() {
		status = StatusPending
	}
	if err := qq.InsertStoredFile(ctx, q.InsertStoredFileParams{ID: st.ID, TenantID: p.TenantID, Purpose: purpose,
		ObjectKey: st.Key, MediaType: st.MediaType, SizeBytes: st.Size, Sha256: st.SHA256[:], DisplayName: st.Name,
		Status: status, CreatedBy: p.UserID}); err != nil {
		return "", err
	}
	if status == StatusPending {
		if _, _, err := jobs.Enqueue(ctx, s.Jobs, tx, ScanArgs{TenantID: p.TenantID, FileID: st.ID}, nil); err != nil {
			return "", fmt.Errorf("files: enqueue scan: %w", err)
		}
	}
	return status, nil
}

func Release(ctx context.Context, tx pgx.Tx, tenantID, fileID uuid.UUID, by *uuid.UUID) error {
	return q.New(tx).SoftDeleteStoredFile(ctx, q.SoftDeleteStoredFileParams{TenantID: tenantID, ID: fileID, DeletedBy: by})
}

type Download struct {
	Name      string
	MediaType string
	Size      int64
	Body      io.ReadCloser
}

type Head struct {
	Key       string
	Size      int64
	MediaType string
	Name      string
	Status    string
}

func (s *Service) Open(ctx context.Context, h Head) (Download, error) {
	store, err := s.store()
	if err != nil {
		return Download{}, err
	}
	if h.Status != StatusAvailable {
		return Download{}, ErrNotReady
	}
	body, err := store.Open(ctx, h.Key, h.Size)
	if errors.Is(err, objectstore.ErrNotFound) {
		return Download{}, apperr.ErrNotFound
	}
	if err != nil {
		return Download{}, err
	}
	return Download{Name: h.Name, MediaType: h.MediaType, Size: h.Size, Body: body}, nil
}

type countingReader struct {
	r   io.Reader
	n   int64
	err error
}

func (c *countingReader) Read(b []byte) (int, error) {
	n, err := c.r.Read(b)
	c.n += int64(n)
	if err != nil && !errors.Is(err, io.EOF) {
		c.err = err
	}
	return n, err
}

type rangeReaderAt struct {
	size  int64
	fetch func(off, length int64) ([]byte, error)

	pageOff int64
	page    []byte
	err     error
}

func (r *rangeReaderAt) ReadAt(b []byte, off int64) (int, error) {
	if r.err != nil {
		return 0, r.err
	}
	if off < 0 {
		return 0, io.ErrUnexpectedEOF
	}
	n := 0
	for n < len(b) {
		pos := off + int64(n)
		if pos >= r.size {
			return n, io.EOF
		}
		if r.page == nil || pos < r.pageOff || pos >= r.pageOff+int64(len(r.page)) {
			start := pos - pos%readPage
			length := min(int64(readPage), r.size-start)
			chunk, err := r.fetch(start, length)
			if err != nil {
				r.err = err
				return n, err
			}
			if int64(len(chunk)) != length {
				r.err = errors.New("files: stored object is shorter than expected")
				return n, r.err
			}
			r.pageOff, r.page = start, chunk
		}
		n += copy(b[n:], r.page[pos-r.pageOff:])
	}
	return n, nil
}

var (
	uploadSem = make(chan struct{}, uploadSlots)
	uploaders = &userLocks{m: map[userKey]*userLock{}, slots: uploadUserSlots}
)

func acquire(ctx context.Context, sem chan struct{}) (func(), error) {
	select {
	case sem <- struct{}{}:
		return func() { <-sem }, nil
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}

type userKey struct{ tenant, user uuid.UUID }

type userLock struct {
	ch   chan struct{}
	refs int
}

type userLocks struct {
	mu    sync.Mutex
	m     map[userKey]*userLock
	slots int
}

func (l *userLocks) acquire(ctx context.Context, k userKey) (func(), error) {
	l.mu.Lock()
	u := l.m[k]
	if u == nil {
		u = &userLock{ch: make(chan struct{}, max(l.slots, 1))}
		l.m[k] = u
	}
	u.refs++
	l.mu.Unlock()
	drop := func() {
		l.mu.Lock()
		if u.refs--; u.refs == 0 {
			delete(l.m, k)
		}
		l.mu.Unlock()
	}
	select {
	case u.ch <- struct{}{}:
		return func() { <-u.ch; drop() }, nil
	case <-ctx.Done():
		drop()
		return nil, ctx.Err()
	}
}
