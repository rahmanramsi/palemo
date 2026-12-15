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
	"github.com/palemo/palemo/v2/api/internal/objectstore"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
)

const (
	MediaVersionLen = 16
	mediaSlots      = 4
	mediaUserSlots  = 2
	mediaPage       = 1 << 20
)

var (
	mediaSem   = make(chan struct{}, mediaSlots)
	mediaUsers = &userLocks{m: map[userKey]*userLock{}, slots: mediaUserSlots}
)

func MediaVersion(sha256Hex string) string {
	if len(sha256Hex) < MediaVersionLen {
		return sha256Hex
	}
	return sha256Hex[:MediaVersionLen]
}

type Media struct {
	MediaType string
	Bytes     []byte
}

func (s *Service) GetDocumentMedia(ctx context.Context, id uuid.UUID, name, v string) (Media, error) {
	if !docx.ValidMediaName(name) || len(v) != MediaVersionLen {
		return Media{}, apperr.ErrNotFound
	}
	return s.media(ctx, name, func(ctx context.Context, tx pgx.Tx, p authz.Principal) (mediaHead, error) {
		h, err := q.New(tx).GetKnowledgeDocumentMediaHead(ctx, q.GetKnowledgeDocumentMediaHeadParams{
			Name: name, TenantID: p.TenantID, ItemID: id})
		if err != nil {
			return mediaHead{}, notFoundIfNoRows(err)
		}
		if !h.Referenced || MediaVersion(hex.EncodeToString(h.Sha256)) != v {
			return mediaHead{}, apperr.ErrNotFound
		}
		return mediaHead{key: h.ObjectKey, size: h.SizeBytes}, nil
	}, id)
}

func (s *Service) GetDocumentVersionMedia(ctx context.Context, id, versionID uuid.UUID, name string) (Media, error) {
	if !docx.ValidMediaName(name) {
		return Media{}, apperr.ErrNotFound
	}
	return s.media(ctx, name, func(ctx context.Context, tx pgx.Tx, p authz.Principal) (mediaHead, error) {
		h, err := q.New(tx).GetKnowledgeDocumentVersionMediaHead(ctx, q.GetKnowledgeDocumentVersionMediaHeadParams{
			Name: name, TenantID: p.TenantID, ItemID: id, ID: versionID})
		if err != nil {
			return mediaHead{}, notFoundIfNoRows(err)
		}
		if !h.Referenced {
			return mediaHead{}, apperr.ErrNotFound
		}
		return mediaHead{key: h.ObjectKey, size: h.SizeBytes}, nil
	}, id)
}

type mediaHead struct {
	key  string
	size int64
}

func (s *Service) media(ctx context.Context, name string, head func(context.Context, pgx.Tx, authz.Principal) (mediaHead, error), id uuid.UUID) (Media, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Media{}, err
	}
	store, err := s.store()
	if err != nil {
		return Media{}, err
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
	var h mediaHead
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		if err := s.requireRead(ctx, q.New(tx), p, id); err != nil {
			return err
		}
		h, err = head(ctx, tx, p)
		return err
	})
	if err != nil {
		return Media{}, err
	}
	ra := &rangeReaderAt{size: h.size, fetch: func(off, length int64) ([]byte, error) {
		return store.ReadRange(ctx, h.key, off, length)
	}}
	b, ct, err := docx.ReadMedia(ctx, ra, h.size, name)
	switch {
	case ra.err != nil:
		return Media{}, ra.err
	case errors.Is(err, docx.ErrMediaNotFound), errors.Is(err, docx.ErrInvalid):
		return Media{}, apperr.ErrNotFound
	case err != nil:
		return Media{}, err
	}
	return Media{MediaType: ct, Bytes: b}, nil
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
			start := pos - pos%mediaPage
			length := min(int64(mediaPage), r.size-start)
			chunk, err := r.fetch(start, length)
			switch {
			case errors.Is(err, objectstore.ErrNotFound):
				r.err = errObjectMissing
				return n, r.err
			case err != nil:
				r.err = err
				return n, err
			case int64(len(chunk)) != length:
				r.err = errObjectMissing
				return n, r.err
			}
			r.pageOff, r.page = start, chunk
		}
		n += copy(b[n:], r.page[pos-r.pageOff:])
	}
	return n, nil
}
