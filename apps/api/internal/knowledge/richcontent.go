package knowledge

import (
	"bytes"
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"slices"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/objectstore"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/richdoc"
)

const (
	CodeContentRejected = "document_content_rejected"
	CodeMediaUnknown    = "document_media_unknown"

	MaxContentBytes  = richdoc.MaxJSONBytes
	maxCommentGroups = 2000
)

var (
	errContentRejected = apperr.New(apperr.ErrValidation, CodeContentRejected,
		"The document has an element, a property or an amount that is not allowed.")
	errMediaUnknown = apperr.New(apperr.ErrValidation, CodeMediaUnknown,
		"The document names a picture that is not stored for this item.")
)

type ContentSave struct {
	Autosave bool
	Content  []byte
	Logger   *slog.Logger
}

func (s *Service) PutContent(ctx context.Context, id uuid.UUID, version int32, in ContentSave) (Item, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Item{}, err
	}
	if _, err := s.checkWritable(ctx, p, id, version); err != nil {
		return Item{}, err
	}
	c, err := checkContent(ctx, in.Content)
	if err != nil {
		return Item{}, err
	}
	return s.saveContent(ctx, p, id, version, c, in.Autosave, in.Logger)
}

func checkContent(ctx context.Context, data []byte) (content, error) {
	release, err := acquire(ctx, uploadSem)
	if err != nil {
		return content{}, err
	}
	defer release()
	c, err := richContent(data)
	if err != nil {
		return content{}, errContentRejected
	}
	return c, nil
}

func richContent(data []byte) (content, error) {
	checked, err := richdoc.Validate(data)
	if err != nil {
		return content{}, err
	}
	if len(checked.Groups) > maxCommentGroups {
		return content{}, richdoc.ErrRejected
	}
	sum := sha256.Sum256(data)
	return content{data: data, sum: sum[:], text: richdoc.Text(checked.Document),
		groups: slices.AppendSeq([]string{}, slices.Values(checked.Groups)), pictures: checked.Pictures}, nil
}

func requirePictures(ctx context.Context, qq *q.Queries, tenant, item uuid.UUID, names []string) error {
	if len(names) == 0 {
		return nil
	}
	rows, err := qq.ListKnowledgeMediaByNames(ctx, q.ListKnowledgeMediaByNamesParams{TenantID: tenant, ItemID: item, Names: names})
	if err != nil {
		return err
	}
	if len(rows) != len(names) {
		return errMediaUnknown
	}
	return nil
}

type StoredContent struct {
	ItemVersion   int32
	VersionID     *uuid.UUID
	VersionNumber *int32
	Conversion    *Conversion
	Size          int64
	Body          io.ReadCloser
}

const openAttempts = 3

func (s *Service) GetContent(ctx context.Context, id uuid.UUID) (StoredContent, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return StoredContent{}, err
	}
	missing := ""
	for range openAttempts {
		h, err := s.contentHead(ctx, p, id)
		if err != nil {
			return StoredContent{}, err
		}
		if h.FromWorking && h.ObjectKey == missing {
			s.logLostSession(ctx, id, "")
			if h.VersionID != nil {
				return s.GetVersionContent(ctx, id, *h.VersionID)
			}
			return emptyContent(h.Version)
		}
		out, err := s.openContent(ctx, h)
		if !errors.Is(err, errObjectMissing) {
			return out, err
		}
		missing = h.ObjectKey
	}
	return StoredContent{}, errObjectMissing
}

func (s *Service) contentHead(ctx context.Context, p authz.Principal, id uuid.UUID) (q.GetKnowledgeContentHeadRow, error) {
	var h q.GetKnowledgeContentHeadRow
	err := s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		err := s.requireRead(ctx, qq, p, id)
		if err != nil {
			return err
		}
		h, err = qq.GetKnowledgeContentHead(ctx, q.GetKnowledgeContentHeadParams{TenantID: p.TenantID, ItemID: id})
		return notFoundIfNoRows(err)
	})
	return h, err
}

func emptyContent(version int32) (StoredContent, error) {
	data, err := richdoc.Encode(richdoc.Empty())
	return StoredContent{ItemVersion: version, Size: int64(len(data)), Body: io.NopCloser(bytes.NewReader(data))}, err
}

func (s *Service) openContent(ctx context.Context, h q.GetKnowledgeContentHeadRow) (StoredContent, error) {
	store, err := s.store()
	if err != nil {
		return StoredContent{}, err
	}
	out := StoredContent{ItemVersion: h.Version, Size: h.SizeBytes}
	if !h.FromWorking {
		out.VersionID, out.VersionNumber = h.VersionID, int4Ptr(h.VersionNumber)
		if out.Conversion, err = conversionOf(originalColumns{h.OriginalVersionID, h.OriginalMediaType, h.OriginalSizeBytes, h.OriginalSha256}, h.ConversionLosses); err != nil {
			return StoredContent{}, err
		}
	}
	if out.Body, err = openStream(ctx, store, h.ObjectKey, h.SizeBytes); err != nil {
		return StoredContent{}, err
	}
	return out, nil
}

func (s *Service) GetVersionContent(ctx context.Context, id, versionID uuid.UUID) (StoredContent, error) {
	_, h, err := s.versionHead(ctx, id, versionID)
	if err != nil {
		return StoredContent{}, err
	}
	store, err := s.store()
	if err != nil {
		return StoredContent{}, err
	}
	out := StoredContent{ItemVersion: h.Version, VersionID: &h.VersionID, VersionNumber: &h.VersionNumber, Size: h.SizeBytes}
	if out.Conversion, err = conversionOf(originalColumns{h.OriginalVersionID, h.OriginalMediaType, h.OriginalSizeBytes, h.OriginalSha256}, h.ConversionLosses); err != nil {
		return StoredContent{}, err
	}
	out.Body, err = openStream(ctx, store, h.ObjectKey, h.SizeBytes)
	return out, err
}

func readDocument(ctx context.Context, store objectstore.Store, key string, size int64) (richdoc.Document, error) {
	release, err := acquire(ctx, uploadSem)
	if err != nil {
		return richdoc.Document{}, err
	}
	defer release()
	raw, err := readObject(ctx, store, key, size)
	if err != nil {
		return richdoc.Document{}, err
	}
	checked, err := richdoc.Validate(raw)
	if err != nil {
		return richdoc.Document{}, fmt.Errorf("knowledge: stored content: %w", err)
	}
	return checked.Document, nil
}

func readObject(ctx context.Context, store objectstore.Store, key string, size int64) ([]byte, error) {
	body, err := openStream(ctx, store, key, size)
	if err != nil {
		return nil, err
	}
	defer body.Close()
	data := make([]byte, size)
	if _, err := io.ReadFull(body, data); err != nil {
		return nil, err
	}
	return data, nil
}
