package knowledge

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json/v2"
	"errors"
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
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
)

// Content formats (contract KnowledgeFormat; DB CHECK).
const (
	FormatMarkdown = "markdown"
	FormatDocx     = "docx"
)

// Problem codes of putKnowledgeDocument (openapi.yaml UnprocessableEntity).
const (
	CodeDocumentInvalid = "document_invalid"
	CodeDocumentUnsafe  = "document_unsafe"
)

// Upload concurrency (memory and fairness). Receiving a body holds up to
// 50 MiB while the client sends it (network time); validating and writing it
// holds about 3× the body (the body, pgx's bytea encoding and the protocol
// buffer). So:
//   - one upload at a time per user (others wait within their deadline), so
//     one principal cannot hold every transfer slot with slow bodies;
//   - at most uploadTransfers bodies are received at once;
//   - at most uploadSlots are validated and written at once; these slots are
//     taken only after the body has arrived, so slow clients never hold them.
//
// Worst case ≈ 8 × 50 MiB + 2 × 100 MiB. Downloads are streamed in chunks
// (documentChunk) and hold no slot. Waiting is bounded by the request
// deadline (503 timeout).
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

// userLocks bounds concurrent work per user (slots per user, 0 = 1:
// uploads are serialized); entries are dropped when unused.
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

// Document is the metadata of a stored document (contract KnowledgeDocument).
type Document struct {
	MediaType        string
	SizeBytes        int64
	SHA256           string // lowercase hex
	ExtractionStatus string
	UpdatedAt        time.Time
	UpdatedBy        uuid.UUID
}

// documentOf maps the LEFT JOINed document columns of GetKnowledge.
func documentOf(r q.GetKnowledgeRow) (*Document, *docx.Reading) {
	if !r.DocMediaType.Valid || r.DocUpdatedBy == nil {
		return nil, nil
	}
	d := &Document{
		MediaType: r.DocMediaType.String, SizeBytes: r.DocSizeBytes.Int64, SHA256: hex.EncodeToString(r.DocSha256),
		ExtractionStatus: r.DocExtractionStatus.String, UpdatedAt: r.DocUpdatedAt.Time.UTC(), UpdatedBy: *r.DocUpdatedBy,
	}
	if len(r.DocReading) == 0 || d.ExtractionStatus == docx.StatusFailed {
		return d, nil
	}
	var rd docx.Reading
	if err := json.Unmarshal(r.DocReading, &rd); err != nil {
		return d, nil // written by this package; unreadable → no reading view
	}
	return d, &rd
}

var (
	errDocumentInvalid = apperr.New(apperr.ErrValidation, CodeDocumentInvalid,
		"The document is not a readable .docx package.")
	errDocumentUnsafe = apperr.New(apperr.ErrValidation, CodeDocumentUnsafe,
		"The document declares a DTD or entities, or is too large when uncompressed.")
	errDocumentMedia = apperr.New(apperr.ErrUnsupportedMedia, httpx.CodeUnsupportedMedia,
		"Content-Type must be a .docx/.docm media type or application/octet-stream.")
)

// DocumentUpload is a putKnowledgeDocument request. DeclaredMediaType is
// docx.MediaDocx, docx.MediaDocm or "" (application/octet-stream).
type DocumentUpload struct {
	DeclaredMediaType string
	Body              io.Reader
	ContentLength     int64 // -1 when unknown
	Logger            *slog.Logger
}

// PutDocument stores or replaces an item's document (write permission as
// updateKnowledge, If-Match version). Order: authorize and check the version
// in a short transaction (404/403/412 before any body byte is read), read
// the body (≤ docx.MaxDocumentBytes; the transport already enforces it →
// 413), validate and extract outside any transaction, then lock, re-check
// the version and write document, search text and version bump with the
// audit event in one transaction. The content is never audited.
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
	release, err := acquire(ctx, uploadSem)
	if err != nil {
		return Item{}, err
	}
	defer release()
	res, err := docx.Inspect(ctx, data)
	switch {
	case errors.Is(err, docx.ErrInvalid):
		return Item{}, errDocumentInvalid
	case errors.Is(err, docx.ErrUnsafe):
		return Item{}, errDocumentUnsafe
	case err != nil:
		return Item{}, err // context deadline / cancellation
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
	var reading []byte
	if res.Reading != nil {
		if reading, err = json.Marshal(res.Reading); err != nil {
			return Item{}, err
		}
	}
	sum := sha256.Sum256(data)
	sumHex := hex.EncodeToString(sum[:])

	var out Item
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		cur, _, err := lockForWrite(ctx, qq, p, id)
		if err != nil {
			return err
		}
		if cur.Version != version {
			return errVersionMismatch
		}
		before := audit.Fields{"version": cur.Version}
		prev, err := qq.GetKnowledgeDocumentMeta(ctx, q.GetKnowledgeDocumentMetaParams{TenantID: p.TenantID, ItemID: id})
		firstDocument := errors.Is(err, pgx.ErrNoRows)
		switch {
		case err == nil:
			before["media_type"], before["size_bytes"], before["sha256"], before["extraction_status"] =
				prev.MediaType, prev.SizeBytes, prev.Sha256Hex, prev.ExtractionStatus
		case !errors.Is(err, pgx.ErrNoRows):
			return err
		}
		if err := qq.UpsertKnowledgeDocument(ctx, q.UpsertKnowledgeDocumentParams{
			TenantID: p.TenantID, ItemID: id, MediaType: media, Content: data, SizeBytes: int64(len(data)),
			Sha256: sum[:], ExtractionStatus: res.Status, Reading: reading, UpdatedBy: p.UserID,
		}); err != nil {
			return err
		}
		if _, err := qq.SetKnowledgeDocumentText(ctx, q.SetKnowledgeDocumentTextParams{
			DocumentText: res.Text, TenantID: p.TenantID, ID: id, Version: version, FirstDocument: firstDocument,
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
				"display_version": out.DisplayVersion()}})
	})
	return out, err
}

// readBody reads the whole upload. The transport limits the body to
// docx.MaxDocumentBytes (*http.MaxBytesError → 413); the LimitReader is a
// second bound so this function never holds more than that.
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
		return nil, &http.MaxBytesError{Limit: docx.MaxDocumentBytes} // 413
	}
	if buf.Len() == 0 {
		return nil, errDocumentInvalid
	}
	return buf.Bytes(), nil
}

// StoredDocument is a document download. Body streams the bytes from the
// database in chunks; the caller must Close it.
type StoredDocument struct {
	Title     string
	Version   int32
	MediaType string
	Size      int64
	Body      io.ReadCloser
}

// errDocumentChanged aborts a streamed download whose document was replaced
// or deleted after the download started (the client sees a short body).
var errDocumentChanged = errors.New("knowledge: document changed during download")

// GetDocument authorizes the download (same visibility as GetKnowledge; 404
// when unreadable or without a document) and returns a body that reads the
// stored bytes in documentChunk slices, each in its own short tenant
// transaction pinned to the digest read here. No transaction or connection
// is held while the client reads, and memory per download is one chunk.
func (s *Service) GetDocument(ctx context.Context, id uuid.UUID) (StoredDocument, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return StoredDocument{}, err
	}
	var out StoredDocument
	var sum []byte
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		a, err := qq.GetKnowledgeAccess(ctx, q.GetKnowledgeAccessParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		shares, err := loadShares(ctx, qq, p.TenantID, id)
		if err != nil {
			return err
		}
		res, err := resourceFor(ctx, qq, p, a.DivisionID, a.AuthorID, shares)
		if err != nil {
			return err
		}
		if err := authz.Require(ctx, authz.ActionKnowledgeRead, res); err != nil {
			return err
		}
		d, err := qq.GetKnowledgeDocumentHead(ctx, q.GetKnowledgeDocumentHeadParams{TenantID: p.TenantID, ItemID: id})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		out = StoredDocument{Title: d.Title, Version: d.Version, MediaType: d.MediaType, Size: d.SizeBytes}
		sum = d.Sha256
		return nil
	})
	if err != nil {
		return StoredDocument{}, err
	}
	out.Body = &chunkReader{
		// The body is read after the handler returns (request deadline
		// over): keep the principal, drop the cancellation; each chunk has
		// its own deadline.
		ctx: context.WithoutCancel(ctx), inTx: s.InTx,
		tenant: p.TenantID, item: id, sum: sum, size: out.Size,
	}
	return out, nil
}

// chunkTimeout bounds one chunk query.
const chunkTimeout = 15 * time.Second

// chunkReader reads a stored document in documentChunk slices.
type chunkReader struct {
	ctx    context.Context
	inTx   TxRunner
	tenant uuid.UUID
	item   uuid.UUID
	sum    []byte
	size   int64
	off    int64 // bytes fetched so far
	buf    []byte
	closed bool
}

func (c *chunkReader) Read(b []byte) (int, error) {
	if c.closed {
		return 0, io.ErrClosedPipe
	}
	if len(c.buf) == 0 {
		if c.off >= c.size {
			return 0, io.EOF
		}
		if err := c.fetch(); err != nil {
			return 0, err
		}
	}
	n := copy(b, c.buf)
	c.buf = c.buf[n:]
	return n, nil
}

func (c *chunkReader) fetch() error {
	n := min(int64(documentChunk), c.size-c.off)
	ctx, cancel := context.WithTimeout(c.ctx, chunkTimeout)
	defer cancel()
	var chunk []byte
	err := c.inTx(ctx, func(tx pgx.Tx) error {
		var err error
		chunk, err = q.New(tx).GetKnowledgeDocumentChunk(ctx, q.GetKnowledgeDocumentChunkParams{
			Start: int32(c.off + 1), Length: int32(n), //nolint:gosec // ≤ docx.MaxDocumentBytes
			TenantID: c.tenant, ItemID: c.item, Sha256: c.sum,
		})
		return err
	})
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return errDocumentChanged
	case err != nil:
		return err
	case int64(len(chunk)) != n:
		return errDocumentChanged
	}
	c.off += n
	c.buf = chunk
	return nil
}

func (c *chunkReader) Close() error {
	c.closed, c.buf = true, nil
	return nil
}
