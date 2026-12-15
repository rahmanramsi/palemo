package knowledge

import (
	"context"
	"encoding/hex"
	"errors"
	"strconv"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/docx"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/intconv"
	"github.com/palemo/palemo/v2/api/internal/platform/pagination"
)

type DocumentVersion struct {
	ID                 uuid.UUID
	Number             int32
	CreatedAt          time.Time
	CreatedBy          uuid.UUID
	CreatedByName      string
	SizeBytes          int64
	MediaType          string
	SHA256             string
	ExtractionStatus   string
	RestoredFromNumber *int32
	IsCurrent          bool
	Name               *string
}

type DocumentVersionDetail struct {
	DocumentVersion
	Reading *docx.Reading
}

func int4Ptr(v pgtype.Int4) *int32 {
	if !v.Valid {
		return nil
	}
	n := v.Int32
	return &n
}

type versionRow = q.ListKnowledgeDocumentVersionsRow

func versionOf(r versionRow) DocumentVersion {
	return DocumentVersion{
		ID: r.ID, Number: r.Number, CreatedAt: r.CreatedAt.Time.UTC(), CreatedBy: r.CreatedBy, CreatedByName: r.CreatedByName,
		SizeBytes: r.SizeBytes, MediaType: r.MediaType, SHA256: hex.EncodeToString(r.Sha256),
		ExtractionStatus: r.ExtractionStatus, RestoredFromNumber: int4Ptr(r.RestoredFromNumber), IsCurrent: r.IsCurrent,
		Name: textPtr(r.Name),
	}
}

const firstPageBeforeNumber = 2147483647

func (s *Service) ListDocumentVersions(ctx context.Context, id uuid.UUID, namedOnly bool, cursor *string, limit int) (pagination.Page[DocumentVersion], error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return pagination.Page[DocumentVersion]{}, err
	}
	fh := pagination.FilterHash("knowledge_document_versions:number_desc", pagination.Filters{"knowledge_id": id.String(), "named": strconv.FormatBool(namedOnly)})
	var out pagination.Page[DocumentVersion]
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := s.requireRead(ctx, qq, p, id); err != nil {
			return err
		}
		fetch := func(after []string, _ uuid.UUID, rowLimit int32, backward bool) ([]versionRow, error) {
			at := int64(firstPageBeforeNumber)
			if backward {
				at = 0
			}
			if after != nil {
				if len(after) != 1 {
					return nil, pagination.ErrInvalidCursor
				}
				n, err := strconv.ParseInt(after[0], 10, 32)
				if err != nil || n < 1 {
					return nil, pagination.ErrInvalidCursor
				}
				at = n
			}
			if backward {
				rs, err := qq.ListKnowledgeDocumentVersionsAfter(ctx, q.ListKnowledgeDocumentVersionsAfterParams{
					TenantID: p.TenantID, ItemID: id, AfterNumber: intconv.SaturateInt32(int(at)), NamedOnly: namedOnly, RowLimit: rowLimit})
				return conv(rs, func(r q.ListKnowledgeDocumentVersionsAfterRow) versionRow { return versionRow(r) }), err
			}
			return qq.ListKnowledgeDocumentVersions(ctx, q.ListKnowledgeDocumentVersionsParams{
				TenantID: p.TenantID, ItemID: id, BeforeNumber: intconv.SaturateInt32(int(at)), NamedOnly: namedOnly, RowLimit: rowLimit})
		}
		key := func(r versionRow) ([]string, uuid.UUID) {
			return []string{strconv.Itoa(int(r.Number))}, r.ID
		}
		page, err := pagination.Keyset(cursor, limit, fh, key, nil, fetch)
		if err != nil {
			return err
		}
		out = pagination.MapPage(page, versionOf)
		return nil
	})
	return out, err
}

func (s *Service) GetDocumentVersion(ctx context.Context, id, versionID uuid.UUID) (DocumentVersionDetail, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return DocumentVersionDetail{}, err
	}
	var out DocumentVersionDetail
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := s.requireRead(ctx, qq, p, id); err != nil {
			return err
		}
		r, err := qq.GetKnowledgeDocumentVersion(ctx, q.GetKnowledgeDocumentVersionParams{TenantID: p.TenantID, ItemID: id, ID: versionID})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		out = DocumentVersionDetail{DocumentVersion: versionOf(versionRow{
			ID: r.ID, Number: r.Number, CreatedAt: r.CreatedAt, CreatedBy: r.CreatedBy, CreatedByName: r.CreatedByName,
			SizeBytes: r.SizeBytes, MediaType: r.MediaType, Sha256: r.Sha256, ExtractionStatus: r.ExtractionStatus,
			RestoredFromNumber: r.RestoredFromNumber, IsCurrent: r.IsCurrent, Name: r.Name,
		}), Reading: readingOf(r.Reading, r.ExtractionStatus)}
		return nil
	})
	return out, err
}

func (s *Service) GetDocumentVersionFile(ctx context.Context, id, versionID uuid.UUID) (StoredDocument, error) {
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
		r, err := qq.GetKnowledgeDocumentVersionSource(ctx, q.GetKnowledgeDocumentVersionSourceParams{TenantID: p.TenantID, ItemID: id, ID: versionID})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		k, err := qq.GetKnowledge(ctx, q.GetKnowledgeParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		out = StoredDocument{Title: k.Title, Version: k.Version, Number: r.Number, MediaType: r.MediaType, Size: r.SizeBytes}
		key = r.ObjectKey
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

func (s *Service) RestoreDocumentVersion(ctx context.Context, id, versionID uuid.UUID, version int32) (Item, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Item{}, err
	}
	store, err := s.store()
	if err != nil {
		return Item{}, err
	}
	newID := uuid.NewV7()
	key := ObjectKey(p.TenantID, id, newID)
	copied := false
	var out Item
	var outcome txOutcome
	var promo promotion
	err = s.InTx(ctx, outcome.track(func(tx pgx.Tx) error {
		qq := q.New(tx)
		cur, _, err := lockForWrite(ctx, qq, p, id)
		if err != nil {
			return err
		}
		if cur.Version == version {
			if promo, err = s.promoteWorking(ctx, tx, p, id, nil); err != nil {
				return err
			}
		}
		src, err := qq.GetKnowledgeDocumentVersionSource(ctx, q.GetKnowledgeDocumentVersionSourceParams{TenantID: p.TenantID, ItemID: id, ID: versionID})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if cur.Version != version {
			return errVersionMismatch
		}
		before := audit.Fields{"version": cur.Version}
		prev, err := qq.GetKnowledgeDocumentMeta(ctx, q.GetKnowledgeDocumentMetaParams{TenantID: p.TenantID, ItemID: id})
		switch {
		case err == nil:
			before["version_id"], before["version_number"], before["sha256"] = prev.VersionID.String(), prev.VersionNumber, prev.Sha256Hex
		case !errors.Is(err, pgx.ErrNoRows):
			return err
		}
		if err := store.Copy(ctx, src.ObjectKey, key, src.MediaType); err != nil {
			return err
		}
		copied = true
		restoredFrom := src.ID
		ins, err := qq.InsertKnowledgeDocumentVersion(ctx, q.InsertKnowledgeDocumentVersionParams{
			TenantID: p.TenantID, ID: newID, ItemID: id, ObjectKey: key, MediaType: src.MediaType,
			SizeBytes: src.SizeBytes, Sha256: src.Sha256, ExtractionStatus: src.ExtractionStatus, Reading: src.Reading,
			DocumentText: src.DocumentText, RestoredFromVersionID: &restoredFrom, CreatedBy: p.UserID,
			Comments: src.Comments, OpenCommentCount: src.OpenCommentCount,
		})
		if err != nil {
			return err
		}
		if err := qq.SetKnowledgeDocumentCurrentVersion(ctx, q.SetKnowledgeDocumentCurrentVersionParams{
			TenantID: p.TenantID, ItemID: id, VersionID: newID, UpdatedBy: p.UserID,
		}); err != nil {
			return err
		}
		if _, err := qq.SetKnowledgeDocumentText(ctx, q.SetKnowledgeDocumentTextParams{
			DocumentText: src.DocumentText, TenantID: p.TenantID, ID: id, Version: version,
			OpenCommentCount: src.OpenCommentCount,
		}); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return errVersionMismatch
			}
			return err
		}
		if out, err = loadDetail(ctx, qq, p, id); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Event{Action: "knowledge_item.restore_document_version",
			EntityType: audit.EntityKnowledgeItem, EntityID: id, Before: before,
			After: audit.Fields{"version": out.Version, "display_version": out.DisplayVersion(),
				"version_id": newID.String(), "version_number": ins.Number,
				"restored_from_version_id": src.ID.String(), "restored_from_number": src.Number,
				"sha256": hex.EncodeToString(src.Sha256)}})
	}))
	if err != nil {
		if outcome.rolledBack() {
			if copied {
				s.dropObject(ctx, key, nil)
			}
			promo.rollback(ctx, s)
		}
		return Item{}, err
	}
	promo.committed(ctx, s)
	return out, nil
}
