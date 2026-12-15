package knowledge

import (
	"bytes"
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

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/docx"
	"github.com/palemo/palemo/v2/api/internal/objectstore"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/platform/intconv"
)

const (
	FormatMarkdown = "markdown"
	FormatDocx     = "docx"
)

const (
	CodeDocumentInvalid = "document_invalid"
	CodeDocumentUnsafe  = "document_unsafe"
)

const (
	uploadTransfers = 8
	uploadSlots     = 2
	documentChunk   = 512 << 10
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
	MediaType        string
	SizeBytes        int64
	SHA256           string
	ExtractionStatus string
	UpdatedAt        time.Time
	UpdatedBy        uuid.UUID
}

func documentOf(r q.GetKnowledgeRow) (*Document, *docx.Reading) {
	if !r.DocMediaType.Valid || r.DocUpdatedBy == nil || r.DocVersionID == nil {
		return nil, nil
	}
	d := &Document{
		VersionID: *r.DocVersionID, VersionNumber: r.DocVersionNumber.Int32,
		MediaType: r.DocMediaType.String, SizeBytes: r.DocSizeBytes.Int64, SHA256: hex.EncodeToString(r.DocSha256),
		ExtractionStatus: r.DocExtractionStatus.String, UpdatedAt: r.DocUpdatedAt.Time.UTC(), UpdatedBy: *r.DocUpdatedBy,
	}
	return d, readingOf(r.DocReading, d.ExtractionStatus)
}

func readingOf(raw []byte, status string) *docx.Reading {
	if len(raw) == 0 || status == docx.StatusFailed {
		return nil
	}
	var rd docx.Reading
	if err := json.Unmarshal(raw, &rd); err != nil {
		return nil
	}
	return &rd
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
	Autosave          bool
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
	switch up.DeclaredMediaType {
	case docx.MediaDocx, docx.MediaDocm, "":
	default:
		return Item{}, errDocumentMedia
	}
	if err := s.InTx(ctx, func(tx pgx.Tx) error {
		cur, _, err := lockForWrite(ctx, q.New(tx), p, id)
		if err != nil {
			return err
		}
		if cur.Version != version {
			return errVersionMismatch
		}
		return nil
	}); err != nil {
		return Item{}, err
	}

	releaseUser, err := uploaders.acquire(ctx, userKey{p.TenantID, p.UserID})
	if err != nil {
		return Item{}, err
	}
	defer releaseUser()
	releaseTransfer, err := acquire(ctx, transferSem)
	if err != nil {
		return Item{}, err
	}
	defer releaseTransfer()
	data, err := readBody(up.Body, up.ContentLength)
	if err != nil {
		return Item{}, err
	}
	res, err := inspectUpload(ctx, data)
	if err != nil {
		return Item{}, err
	}
	if res.Err != nil && up.Logger != nil {
		up.Logger.InfoContext(ctx, "knowledge document stored without extraction",
			slog.String("knowledge_id", id.String()), slog.String("error", res.Err.Error()))
	}
	media := res.MediaType
	if media == "" {
		media = up.DeclaredMediaType
	}
	if media == "" {
		media = docx.MediaDocx
	}
	if up.Autosave {
		return s.saveWorking(ctx, p, id, version, data, media, res, up.Logger)
	}
	reading, sum := res.reading, res.sum
	sumHex := hex.EncodeToString(sum[:])
	store, err := s.store()
	if err != nil {
		return Item{}, err
	}
	versionID := uuid.NewV7()
	key := ObjectKey(p.TenantID, id, versionID)
	if err := store.Put(ctx, key, bytes.NewReader(data), int64(len(data)), media); err != nil {
		return Item{}, err
	}

	var out Item
	var number int32
	var tx txOutcome
	var promo promotion
	err = s.InTx(ctx, tx.track(func(tx pgx.Tx) error {
		qq := q.New(tx)
		cur, _, err := lockForWrite(ctx, qq, p, id)
		if err != nil {
			return err
		}
		if cur.Version != version {
			return errVersionMismatch
		}
		if promo, err = s.promoteWorking(ctx, tx, p, id, nil); err != nil {
			return err
		}
		before := audit.Fields{"version": cur.Version}
		prev, err := qq.GetKnowledgeDocumentMeta(ctx, q.GetKnowledgeDocumentMetaParams{TenantID: p.TenantID, ItemID: id})
		firstDocument := errors.Is(err, pgx.ErrNoRows)
		switch {
		case err == nil:
			before["media_type"], before["size_bytes"], before["sha256"], before["extraction_status"] =
				prev.MediaType, prev.SizeBytes, prev.Sha256Hex, prev.ExtractionStatus
			before["version_id"], before["version_number"] = prev.VersionID.String(), prev.VersionNumber
		case !errors.Is(err, pgx.ErrNoRows):
			return err
		}
		ins, err := qq.InsertKnowledgeDocumentVersion(ctx, q.InsertKnowledgeDocumentVersionParams{
			TenantID: p.TenantID, ID: versionID, ItemID: id, ObjectKey: key, MediaType: media,
			SizeBytes: int64(len(data)), Sha256: sum[:], ExtractionStatus: res.Status, Reading: reading,
			DocumentText: res.Text, CreatedBy: p.UserID, Comments: res.comments, OpenCommentCount: res.openComments,
		})
		if err != nil {
			return err
		}
		number = ins.Number
		if err := qq.SetKnowledgeDocumentCurrentVersion(ctx, q.SetKnowledgeDocumentCurrentVersionParams{
			TenantID: p.TenantID, ItemID: id, VersionID: versionID, UpdatedBy: p.UserID,
		}); err != nil {
			return err
		}
		if _, err := qq.SetKnowledgeDocumentText(ctx, q.SetKnowledgeDocumentTextParams{
			DocumentText: res.Text, TenantID: p.TenantID, ID: id, Version: version, FirstDocument: firstDocument,
			OpenCommentCount: res.openComments,
		}); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return errVersionMismatch
			}
			return err
		}
		if out, err = loadDetail(ctx, qq, p, id); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Event{Action: "knowledge_item.put_document", EntityType: audit.EntityKnowledgeItem,
			EntityID: id, Before: before, After: audit.Fields{"media_type": media, "size_bytes": len(data),
				"sha256": sumHex, "extraction_status": res.Status, "version": out.Version,
				"display_version": out.DisplayVersion(), "version_id": versionID.String(), "version_number": number}})
	}))
	if err != nil {
		if tx.rolledBack() {
			s.dropObject(ctx, key, up.Logger)
			promo.rollback(ctx, s)
		}
		return Item{}, err
	}
	promo.committed(ctx, s)
	return out, nil
}

type inspected struct {
	docx.Result
	reading      []byte
	comments     []byte
	openComments int32
	sum          [sha256.Size]byte
}

func inspectUpload(ctx context.Context, data []byte) (inspected, error) {
	release, err := acquire(ctx, uploadSem)
	if err != nil {
		return inspected{}, err
	}
	defer release()
	res, err := docx.Inspect(ctx, data)
	switch {
	case errors.Is(err, docx.ErrInvalid):
		return inspected{}, errDocumentInvalid
	case errors.Is(err, docx.ErrUnsafe):
		return inspected{}, errDocumentUnsafe
	case err != nil:
		return inspected{}, err
	}
	out := inspected{Result: res, sum: sha256.Sum256(data)}
	if len(res.Comments) > 0 {
		if out.comments, err = json.Marshal(res.Comments); err != nil {
			return inspected{}, err
		}
		out.openComments = intconv.SaturateInt32(min(docx.OpenComments(res.Comments), docx.MaxComments))
	}
	if res.Reading != nil {
		if out.reading, err = json.Marshal(res.Reading); err != nil {
			return inspected{}, err
		}
	}
	return out, nil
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

func readBody(body io.Reader, contentLength int64) ([]byte, error) {
	if body == nil {
		return nil, errDocumentInvalid
	}
	var buf bytes.Buffer
	if contentLength > 0 && contentLength <= docx.MaxDocumentBytes {
		buf.Grow(int(contentLength) + bytes.MinRead)
	}
	if _, err := buf.ReadFrom(io.LimitReader(body, docx.MaxDocumentBytes+1)); err != nil {
		return nil, err
	}
	if buf.Len() > docx.MaxDocumentBytes {
		return nil, &http.MaxBytesError{Limit: docx.MaxDocumentBytes}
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
	a, err := qq.GetKnowledgeAccess(ctx, q.GetKnowledgeAccessParams{TenantID: p.TenantID, ID: id})
	if err != nil {
		return notFoundIfNoRows(err)
	}
	shares, err := loadShares(ctx, qq, p.TenantID, id)
	if err != nil {
		return err
	}
	res, err := resourceFor(ctx, qq, p, a.DivisionID, a.AuthorID, a.Status, shares)
	if err != nil {
		return err
	}
	return authz.Require(ctx, authz.ActionKnowledgeRead, res)
}

func (s *Service) GetDocument(ctx context.Context, id uuid.UUID) (StoredDocument, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return StoredDocument{}, err
	}
	store, err := s.store()
	if err != nil {
		return StoredDocument{}, err
	}
	var out StoredDocument
	var key string
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := s.requireRead(ctx, qq, p, id); err != nil {
			return err
		}
		d, err := qq.GetKnowledgeDocumentHead(ctx, q.GetKnowledgeDocumentHeadParams{TenantID: p.TenantID, ItemID: id})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		out = StoredDocument{Title: d.Title, Version: d.Version, Number: d.VersionNumber, MediaType: d.MediaType, Size: d.SizeBytes}
		key = d.ObjectKey
		return nil
	})
	if err != nil {
		return StoredDocument{}, err
	}
	if out.Body, err = openStream(ctx, store, key, out.Size); err != nil {
		return StoredDocument{}, err
	}
	return out, nil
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
