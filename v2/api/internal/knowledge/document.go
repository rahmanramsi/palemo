package knowledge

import (
	"bytes"
	"cmp"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json/v2"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"sync"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/canvasdoc"
	"github.com/palemo/palemo/v2/api/internal/docx"
	"github.com/palemo/palemo/v2/api/internal/objectstore"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
)

const mediaCanvas = "application/vnd.palemo.document+json"

const (
	CodeDocumentInvalid = "document_invalid"
	CodeDocumentUnsafe  = "document_unsafe"
)

const (
	uploadTransfers = 8
	uploadSlots     = 2
)

var (
	transferSem = make(chan struct{}, uploadTransfers)
	uploadSem   = make(chan struct{}, uploadSlots)
	uploaders   = &userLocks{m: map[userKey]*userLock{}}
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

type Document struct {
	VersionID        uuid.UUID
	VersionNumber    int32
	SizeBytes        int64
	SHA256           string
	ExtractionStatus string
	UpdatedAt        time.Time
	UpdatedBy        uuid.UUID
	Conversion       *Conversion
}

func documentOf(r q.GetKnowledgeRow) (*Document, error) {
	if r.DocUpdatedBy == nil || r.DocVersionID == nil {
		return nil, nil
	}
	d := &Document{
		VersionID: *r.DocVersionID, VersionNumber: r.DocVersionNumber.Int32, SizeBytes: r.DocSizeBytes.Int64, SHA256: hex.EncodeToString(r.DocSha256),
		ExtractionStatus: r.DocExtractionStatus.String, UpdatedAt: r.DocUpdatedAt.Time.UTC(), UpdatedBy: *r.DocUpdatedBy,
	}
	var err error
	d.Conversion, err = conversionOf(originalColumns{r.DocOriginalVersionID, r.DocOriginalMediaType, r.DocOriginalSizeBytes, r.DocOriginalSha256}, r.DocConversionLosses)
	return d, err
}

func readingOf(raw []byte) (*canvasdoc.Reading, error) {
	var rd canvasdoc.Reading
	if err := json.Unmarshal(raw, &rd); err != nil {
		return nil, fmt.Errorf("knowledge: stored reading: %w", err)
	}
	return &rd, nil
}

var (
	errDocumentInvalid = apperr.New(apperr.ErrValidation, CodeDocumentInvalid,
		"The document is not a readable .docx package.")
	errDocumentUnsafe = apperr.New(apperr.ErrValidation, CodeDocumentUnsafe,
		"The document declares a DTD or entities, or is too large when uncompressed.")
	errDocumentMedia = apperr.New(apperr.ErrUnsupportedMedia, httpx.CodeUnsupportedMedia,
		"Content-Type must be a .docx/.docm media type or application/octet-stream.")
)

type DocumentUpload struct {
	DeclaredMediaType string
	Body              io.Reader
	ContentLength     int64
	Logger            *slog.Logger
}

func (s *Service) PutDocument(ctx context.Context, id uuid.UUID, version int32, up DocumentUpload) (Item, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Item{}, err
	}
	if err := s.checkWritable(ctx, p, id, version); err != nil {
		return Item{}, err
	}
	staged, err := s.stageWord(ctx, p, id, up)
	if err != nil {
		return Item{}, err
	}
	return s.importDocument(ctx, p, id, version, staged)
}

func (s *Service) stageWord(ctx context.Context, p authz.Principal, id uuid.UUID, up DocumentUpload) (*stagedWord, error) {
	switch up.DeclaredMediaType {
	case docx.MediaDocx, docx.MediaDocm, "":
	default:
		return nil, errDocumentMedia
	}
	releaseUser, err := uploaders.acquire(ctx, userKey{p.TenantID, p.UserID})
	if err != nil {
		return nil, err
	}
	defer releaseUser()
	releaseTransfer, err := acquire(ctx, transferSem)
	if err != nil {
		return nil, err
	}
	defer releaseTransfer()
	data, err := readBody(up.Body, up.ContentLength, docx.MaxDocumentBytes)
	if err != nil {
		return nil, err
	}
	file, err := checkUpload(ctx, data)
	if err != nil {
		return nil, err
	}
	file.media = cmp.Or(file.media, up.DeclaredMediaType, docx.MediaDocx)
	return s.stageConverted(ctx, p, id, file, up.Logger)
}

type wordUpload struct {
	data  []byte
	media string
	sum   []byte
}

func checkUpload(ctx context.Context, data []byte) (wordUpload, error) {
	release, err := acquire(ctx, uploadSem)
	if err != nil {
		return wordUpload{}, err
	}
	defer release()
	media, err := docx.Check(ctx, data)
	switch {
	case errors.Is(err, docx.ErrInvalid):
		return wordUpload{}, errDocumentInvalid
	case errors.Is(err, docx.ErrUnsafe):
		return wordUpload{}, errDocumentUnsafe
	case errors.Is(err, docx.ErrTooLarge):
		return wordUpload{}, errNotConvertible
	case err != nil:
		return wordUpload{}, err
	}
	sum := sha256.Sum256(data)
	return wordUpload{data: data, media: media, sum: sum[:]}, nil
}

type txOutcome struct{ bodyDone bool }

func (o *txOutcome) track(fn func(pgx.Tx) error) func(pgx.Tx) error {
	return func(tx pgx.Tx) error {
		if err := fn(tx); err != nil {
			return err
		}
		o.bodyDone = true
		return nil
	}
}

func (o *txOutcome) rolledBack() bool { return !o.bodyDone }

func ObjectKey(tenantID, itemID, versionID uuid.UUID) string {
	return "tenants/" + tenantID.String() + "/knowledge/" + itemID.String() + "/versions/" + versionID.String()
}

func OriginalKey(tenantID, itemID, versionID uuid.UUID) string {
	return "tenants/" + tenantID.String() + "/knowledge/" + itemID.String() + "/originals/" + versionID.String()
}

var errNoObjectStore = errors.New("knowledge: object store is not configured")

func (s *Service) store() (objectstore.Store, error) {
	if s.Store == nil {
		return nil, errNoObjectStore
	}
	return s.Store, nil
}

const orphanDeleteTimeout = 15 * time.Second

func (s *Service) dropObject(ctx context.Context, key string, logger *slog.Logger) {
	if logger == nil {
		logger = s.Logger
	}
	if logger == nil {
		logger = slog.Default()
	}
	dctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), orphanDeleteTimeout)
	defer cancel()
	if err := s.Store.Delete(dctx, key); err != nil {
		logger.WarnContext(ctx, "knowledge: orphan document object not deleted; the cleanup job will retry",
			slog.String("error", err.Error()))
	}
}

func readBody(body io.Reader, contentLength, limit int64) ([]byte, error) {
	if body == nil {
		return nil, errDocumentInvalid
	}
	var buf bytes.Buffer
	if contentLength > 0 && contentLength <= limit {
		buf.Grow(int(contentLength) + bytes.MinRead)
	}
	if _, err := buf.ReadFrom(io.LimitReader(body, limit+1)); err != nil {
		return nil, err
	}
	if int64(buf.Len()) > limit {
		return nil, &http.MaxBytesError{Limit: limit}
	}
	if buf.Len() == 0 {
		return nil, errDocumentInvalid
	}
	return buf.Bytes(), nil
}

type StoredDocument struct {
	Title     string
	Version   int32
	Number    int32
	MediaType string
	Size      int64
	Body      io.ReadCloser
}

func (s *Service) requireRead(ctx context.Context, qq *q.Queries, p authz.Principal, id uuid.UUID) error {
	_, err := s.readAccess(ctx, qq, p, id)
	return err
}

func (s *Service) readAccess(ctx context.Context, qq *q.Queries, p authz.Principal, id uuid.UUID) (authz.Resource, error) {
	a, err := qq.GetKnowledgeAccess(ctx, q.GetKnowledgeAccessParams{TenantID: p.TenantID, ID: id})
	if err != nil {
		return authz.Resource{}, notFoundIfNoRows(err)
	}
	shares, err := loadShares(ctx, qq, p.TenantID, id)
	if err != nil {
		return authz.Resource{}, err
	}
	res, err := resourceFor(ctx, qq, p, a.DivisionID, a.AuthorID, a.Status, shares)
	if err != nil {
		return res, err
	}
	return res, authz.Require(ctx, authz.ActionKnowledgeRead, res)
}

func (s *Service) GetDocument(ctx context.Context, id uuid.UUID) (StoredDocument, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return StoredDocument{}, err
	}
	missing := ""
	for range openAttempts {
		d, err := s.documentHead(ctx, p, id)
		if err != nil {
			return StoredDocument{}, err
		}
		if d.ObjectKey == missing && d.FromWorking {
			s.logLostSession(ctx, id, "")
			if d.VersionID == nil {
				return StoredDocument{}, apperr.ErrNotFound
			}
			return s.GetDocumentVersionFile(ctx, id, *d.VersionID)
		}
		out, err := s.exportStored(ctx, p, id, d.ObjectKey, StoredDocument{Title: d.Title, Version: d.Version, Number: d.VersionNumber, Size: d.SizeBytes},
			d.threads, everyThread)
		if !errors.Is(err, errObjectMissing) {
			return out, err
		}
		missing = d.ObjectKey
	}
	return StoredDocument{}, errObjectMissing
}

type documentHead struct {
	q.GetKnowledgeDocumentHeadRow
	threads []threadRow
}

func (s *Service) documentHead(ctx context.Context, p authz.Principal, id uuid.UUID) (documentHead, error) {
	var d documentHead
	err := s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		err := s.requireRead(ctx, qq, p, id)
		if err != nil {
			return err
		}
		d.GetKnowledgeDocumentHeadRow, err = qq.GetKnowledgeDocumentHead(ctx, q.GetKnowledgeDocumentHeadParams{TenantID: p.TenantID, ItemID: id})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		d.threads, err = commentsForExport(ctx, qq, p.TenantID, id)
		return err
	})
	return d, err
}

const (
	streamMax   = 30 * time.Minute
	openTimeout = 10 * time.Second
)

var errOpenTimeout = fmt.Errorf("knowledge: opening the document object took too long: %w", context.DeadlineExceeded)

func openStream(ctx context.Context, store objectstore.Store, key string, size int64) (io.ReadCloser, error) {
	bodyCtxOutlivesHandlerDeadline, cancel := context.WithTimeout(context.WithoutCancel(ctx), streamMax)
	openTimer := time.AfterFunc(openTimeout, cancel)
	stopOnRequestEnd := context.AfterFunc(ctx, cancel)
	body, err := store.Open(bodyCtxOutlivesHandlerDeadline, key, size)
	timerDisarmed := openTimer.Stop()
	requestLinkDisarmed := stopOnRequestEnd()
	openedInTime := timerDisarmed && requestLinkDisarmed
	if err == nil && !openedInTime {
		_ = body.Close()
		err = errOpenTimeout
	}
	if err != nil {
		cancel()
		switch {
		case errors.Is(err, objectstore.ErrNotFound):
			return nil, errObjectMissing
		case !openedInTime:
			return nil, errOpenTimeout
		}
		return nil, err
	}
	return &cancelOnClose{ReadCloser: body, cancel: cancel}, nil
}

var errObjectMissing = errors.New("knowledge: document object is missing from the object store")

type cancelOnClose struct {
	io.ReadCloser
	cancel context.CancelFunc
}

func (c *cancelOnClose) Close() error {
	err := c.ReadCloser.Close()
	c.cancel()
	return err
}
