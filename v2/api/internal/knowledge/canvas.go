package knowledge

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json/v2"
	"errors"
	"io"
	"log/slog"
	"slices"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/canvasdoc"
	"github.com/palemo/palemo/v2/api/internal/objectstore"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
)

const (
	CodeContentRejected = "document_content_rejected"
	CodeMediaUnknown    = "document_media_unknown"

	MaxCanvasBytes  = canvasdoc.MaxJSONBytes
	maxCanvasGroups = 2000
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
	if err := s.checkWritable(ctx, p, id, version); err != nil {
		return Item{}, err
	}
	c, err := checkCanvas(ctx, in.Content)
	if err != nil {
		return Item{}, err
	}
	return s.saveContent(ctx, p, id, version, c, in.Autosave, in.Logger)
}

func checkCanvas(ctx context.Context, data []byte) (content, error) {
	release, err := acquire(ctx, uploadSem)
	if err != nil {
		return content{}, err
	}
	defer release()
	c, err := canvasContent(data)
	if err != nil {
		return content{}, errContentRejected
	}
	return c, nil
}

func canvasContent(data []byte) (content, error) {
	checked, err := canvasdoc.Validate(data)
	if err != nil {
		return content{}, err
	}
	if len(checked.Groups) > maxCanvasGroups {
		return content{}, canvasdoc.ErrRejected
	}
	reading, text := canvasdoc.ReadingOf(checked.Document)
	encoded, err := json.Marshal(reading)
	if err != nil {
		return content{}, err
	}
	sum := sha256.Sum256(data)
	c := content{data: data, sum: sum[:], status: canvasdoc.StatusOK, text: text, reading: encoded,
		groups: slices.AppendSeq([]string{}, slices.Values(checked.Groups)), pictures: checked.Pictures}
	if reading.Truncated {
		c.status = canvasdoc.StatusPartial
	}
	return c, nil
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
	data, err := canvasdoc.Encode(canvasdoc.Empty())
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
