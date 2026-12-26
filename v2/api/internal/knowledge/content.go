package knowledge

import (
	"bytes"
	"context"
	"encoding/hex"
	"errors"
	"log/slog"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
)

func (s *Service) checkWritable(ctx context.Context, p authz.Principal, id uuid.UUID, version int32) error {
	var cur q.LockKnowledgeRow
	err := s.InTx(ctx, func(tx pgx.Tx) error {
		var err error
		cur, _, err = lockForWrite(ctx, q.New(tx), p, id)
		return err
	})
	if err != nil {
		return err
	}
	if cur.Version != version {
		return errVersionMismatch
	}
	return nil
}

func (s *Service) RequireContentWrite(ctx context.Context, id uuid.UUID) error {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return err
	}
	return s.InTx(ctx, func(tx pgx.Tx) error {
		_, _, err := lockForWrite(ctx, q.New(tx), p, id)
		return err
	})
}

type content struct {
	data     []byte
	sum      []byte
	status   string
	text     string
	reading  []byte
	groups   []string
	pictures []string
}

func (c content) sha256Hex() string { return hex.EncodeToString(c.sum) }

func (c content) version(tenant, item, version uuid.UUID, by uuid.UUID) q.InsertKnowledgeDocumentVersionParams {
	return q.InsertKnowledgeDocumentVersionParams{
		TenantID: tenant, ID: version, ItemID: item, ObjectKey: ObjectKey(tenant, item, version),
		SizeBytes: int64(len(c.data)), Sha256: c.sum, ExtractionStatus: c.status, Reading: c.reading,
		DocumentText: c.text, CreatedBy: by, CommentGroupIds: c.groups,
	}
}

func copyOfVersion(src q.GetKnowledgeDocumentVersionSourceRow, tenant, item, version uuid.UUID, by uuid.UUID) q.InsertKnowledgeDocumentVersionParams {
	return q.InsertKnowledgeDocumentVersionParams{
		TenantID: tenant, ID: version, ItemID: item, ObjectKey: ObjectKey(tenant, item, version),
		SizeBytes: src.SizeBytes, Sha256: src.Sha256, ExtractionStatus: src.ExtractionStatus, Reading: src.Reading,
		DocumentText: src.DocumentText, CreatedBy: by, CommentGroupIds: src.CommentGroupIds,
		OriginalVersionID: src.OriginalVersionID, OriginalMediaType: src.OriginalMediaType, OriginalSizeBytes: src.OriginalSizeBytes,
		OriginalSha256: src.OriginalSha256, ConversionLosses: src.ConversionLosses,
	}
}

func addCurrentVersion(ctx context.Context, qq *q.Queries, v q.InsertKnowledgeDocumentVersionParams) (int32, error) {
	ins, err := qq.InsertKnowledgeDocumentVersion(ctx, v)
	if err != nil {
		return 0, err
	}
	return ins.Number, qq.SetKnowledgeDocumentCurrentVersion(ctx, q.SetKnowledgeDocumentCurrentVersionParams{
		TenantID: v.TenantID, ItemID: v.ItemID, VersionID: v.ID, UpdatedBy: v.CreatedBy,
	})
}

func setShownText(ctx context.Context, qq *q.Queries, tenant, id uuid.UUID, version int32, text string, firstDocument bool) error {
	_, err := qq.SetKnowledgeDocumentText(ctx, q.SetKnowledgeDocumentTextParams{DocumentText: text, TenantID: tenant, ID: id,
		Version: version, FirstDocument: firstDocument})
	if errors.Is(err, pgx.ErrNoRows) {
		return errVersionMismatch
	}
	return err
}

func currentVersionFields(ctx context.Context, qq *q.Queries, tenant, id uuid.UUID, before audit.Fields) (firstDocument bool, err error) {
	prev, err := qq.GetKnowledgeDocumentMeta(ctx, q.GetKnowledgeDocumentMetaParams{TenantID: tenant, ItemID: id})
	if errors.Is(err, pgx.ErrNoRows) {
		return true, nil
	}
	if err != nil {
		return false, err
	}
	before["size_bytes"], before["sha256"], before["extraction_status"] = prev.SizeBytes, prev.Sha256Hex, prev.ExtractionStatus
	before["version_id"], before["version_number"] = prev.VersionID.String(), prev.VersionNumber
	return false, nil
}

func (s *Service) saveContent(ctx context.Context, p authz.Principal, id uuid.UUID, version int32, c content, autosave bool, logger *slog.Logger) (Item, error) {
	if autosave {
		return s.saveWorking(ctx, p, id, version, c, logger)
	}
	store, err := s.store()
	if err != nil {
		return Item{}, err
	}
	versionID := uuid.NewV7()
	row := c.version(p.TenantID, id, versionID, p.UserID)
	if err := store.Put(ctx, row.ObjectKey, bytes.NewReader(c.data), int64(len(c.data)), mediaCanvas); err != nil {
		return Item{}, err
	}
	var out Item
	var tx txOutcome
	var promo promotion
	err = s.InTx(ctx, tx.track(func(tx pgx.Tx) error {
		qq := q.New(tx)
		cur, err := s.lockForContent(ctx, qq, p, id, version, c)
		if err != nil {
			return err
		}
		if promo, err = s.promoteWorking(ctx, tx, p, id, nil); err != nil {
			return err
		}
		before := audit.Fields{"version": cur.Version}
		firstDocument, err := currentVersionFields(ctx, qq, p.TenantID, id, before)
		if err != nil {
			return err
		}
		number, err := addCurrentVersion(ctx, qq, row)
		if err != nil {
			return err
		}
		if err := setShownText(ctx, qq, p.TenantID, id, version, c.text, firstDocument); err != nil {
			return err
		}
		if out, err = loadDetail(ctx, qq, p, id); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Event{Action: "knowledge_item.put_document", EntityType: audit.EntityKnowledgeItem,
			EntityID: id, Before: before, After: audit.Fields{"size_bytes": len(c.data),
				"sha256": c.sha256Hex(), "extraction_status": c.status, "version": out.Version,
				"display_version": out.DisplayVersion(), "version_id": versionID.String(), "version_number": number}})
	}))
	if err != nil {
		if tx.rolledBack() {
			s.dropObject(ctx, row.ObjectKey, logger)
			promo.rollback(ctx, s)
		}
		return Item{}, err
	}
	promo.committed(ctx, s)
	return out, nil
}

func (s *Service) lockForContent(ctx context.Context, qq *q.Queries, p authz.Principal, id uuid.UUID, version int32, c content) (q.LockKnowledgeRow, error) {
	cur, _, err := lockForWrite(ctx, qq, p, id)
	if err != nil {
		return cur, err
	}
	if cur.Version != version {
		return cur, errVersionMismatch
	}
	return cur, requirePictures(ctx, qq, p.TenantID, id, c.pictures)
}
