package knowledge

import (
	"context"
	"encoding/hex"
	"errors"
	"io"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/docx"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
)

// Pictures of the reading view (getKnowledgeDocumentMedia).
const (
	// MediaVersionLen is the length of the `v` fingerprint (hex digits of
	// the document sha256) in KnowledgeReadingImage.src.
	MediaVersionLen = 16
	// mediaSlots bounds pictures read at once (each holds ≤ 20 MiB plus one
	// page); others wait within their request deadline.
	mediaSlots = 4
	// mediaUserSlots bounds one user's pictures in flight, so a single
	// user cannot hold every mediaSlots slot (other users' pictures would
	// wait until their deadline).
	mediaUserSlots = 2
	// mediaPage is the slice of the stored package fetched per query while
	// the ZIP is read (directory, local header, picture bytes).
	mediaPage = 1 << 20
)

var (
	mediaSem   = make(chan struct{}, mediaSlots)
	mediaUsers = &userLocks{m: map[userKey]*userLock{}, slots: mediaUserSlots}
)

// MediaVersion is the `v` of a picture URL for a document digest (hex).
func MediaVersion(sha256Hex string) string {
	if len(sha256Hex) < MediaVersionLen {
		return sha256Hex
	}
	return sha256Hex[:MediaVersionLen]
}

// Media is one picture of a stored document.
type Media struct {
	MediaType string // image/png | image/jpeg | image/gif | image/webp (sniffed)
	Bytes     []byte
}

// GetDocumentMedia returns picture name of the item's document. 404
// (apperr.ErrNotFound) when the caller may not read the item (same rule
// as GetKnowledge), the item is deleted or of another tenant, it has no
// document, v is not the current document's fingerprint, or name is not a
// picture referenced by the reading view that is a PNG/JPEG/GIF/WebP of
// at most docx.MaxMediaBytes. Only the ZIP directory and the picture's
// entry are read from the database, in mediaPage slices pinned to the
// digest, inside one short transaction.
func (s *Service) GetDocumentMedia(ctx context.Context, id uuid.UUID, name, v string) (Media, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Media{}, err
	}
	if !docx.ValidMediaName(name) || len(v) != MediaVersionLen {
		return Media{}, apperr.ErrNotFound
	}
	releaseUser, err := mediaUsers.acquire(ctx, userKey{p.TenantID, p.UserID})
	if err != nil {
		return Media{}, err
	}
	defer releaseUser()
	release, err := acquire(ctx, mediaSem)
	if err != nil {
		return Media{}, err
	}
	defer release()
	var out Media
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
		h, err := qq.GetKnowledgeDocumentMediaHead(ctx, q.GetKnowledgeDocumentMediaHeadParams{
			Name: name, TenantID: p.TenantID, ItemID: id})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if !h.Referenced || MediaVersion(hex.EncodeToString(h.Sha256)) != v {
			return apperr.ErrNotFound
		}
		ra := &dbReaderAt{size: h.SizeBytes, fetch: func(start, length int32) ([]byte, error) {
			return q.New(tx).GetKnowledgeDocumentChunk(ctx, q.GetKnowledgeDocumentChunkParams{
				Start: start, Length: length, TenantID: p.TenantID, ItemID: id, Sha256: h.Sha256})
		}}
		b, ct, err := docx.ReadMedia(ctx, ra, h.SizeBytes, name)
		switch {
		case ra.err != nil: // database error (or the document changed: 404)
			return ra.err
		case errors.Is(err, docx.ErrMediaNotFound), errors.Is(err, docx.ErrInvalid):
			return apperr.ErrNotFound
		case err != nil:
			return err
		}
		out = Media{MediaType: ct, Bytes: b}
		return nil
	})
	return out, err
}

// dbReaderAt reads the stored package of one item in mediaPage slices
// (fetch = GetKnowledgeDocumentChunk, pinned to the digest), caching the
// last page. It holds a closure over the transaction, never a *q.Queries
// (neither as a field nor captured): a heap-allocated q.Queries or one
// reachable from an interface value puts the type's method table (incl.
// the dev-login query name) into production builds
// (TestProductionBinaryHasNoDevLogin).
type dbReaderAt struct {
	size  int64
	fetch func(start, length int32) ([]byte, error) // 1-based start

	pageOff int64
	page    []byte
	err     error // first database error (sticky)
}

func (r *dbReaderAt) ReadAt(b []byte, off int64) (int, error) {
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
			start := pos - pos%mediaPage
			length := min(int64(mediaPage), r.size-start)
			chunk, err := r.fetch(int32(start+1), int32(length)) //nolint:gosec // ≤ docx.MaxDocumentBytes
			switch {
			case errors.Is(err, pgx.ErrNoRows) || (err == nil && int64(len(chunk)) != length):
				r.err = apperr.ErrNotFound // replaced or deleted meanwhile
				return n, r.err
			case err != nil:
				r.err = err
				return n, err
			}
			r.pageOff, r.page = start, chunk
		}
		n += copy(b[n:], r.page[pos-r.pageOff:])
	}
	return n, nil
}
