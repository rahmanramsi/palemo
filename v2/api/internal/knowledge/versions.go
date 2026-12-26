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
	"github.com/palemo/palemo/v2/api/internal/canvasdoc"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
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
	SHA256             string
	ExtractionStatus   string
	RestoredFromNumber *int32
	IsCurrent          bool
	Name               *string
	Conversion         *Conversion
}

type DocumentVersionDetail struct {
	DocumentVersion
	Reading *canvasdoc.Reading
}

func int4Ptr(v pgtype.Int4) *int32 {
	if !v.Valid {
		return nil
	}
	n := v.Int32
	return &n
}

type versionRow = q.ListKnowledgeDocumentVersionsRow

func versionOf(r versionRow) (DocumentVersion, error) {
	conversion, err := conversionOf(originalColumns{r.OriginalVersionID, r.OriginalMediaType, r.OriginalSizeBytes, r.OriginalSha256}, r.ConversionLosses)
	return DocumentVersion{
		ID: r.ID, Number: r.Number, CreatedAt: r.CreatedAt.Time.UTC(), CreatedBy: r.CreatedBy, CreatedByName: r.CreatedByName,
		SizeBytes: r.SizeBytes, SHA256: hex.EncodeToString(r.Sha256),
		ExtractionStatus: r.ExtractionStatus, RestoredFromNumber: int4Ptr(r.RestoredFromNumber), IsCurrent: r.IsCurrent,
		Name: textPtr(r.Name), Conversion: conversion,
	}, err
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
		out = pagination.MapPage(page, func(r versionRow) DocumentVersion {
			v, convErr := versionOf(r)
			err = errors.Join(err, convErr)
			return v
		})
		return err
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
		v, err := versionOf(versionRow{
			ID: r.ID, Number: r.Number, CreatedAt: r.CreatedAt, CreatedBy: r.CreatedBy, CreatedByName: r.CreatedByName,
			SizeBytes: r.SizeBytes, Sha256: r.Sha256, ExtractionStatus: r.ExtractionStatus,
			RestoredFromNumber: r.RestoredFromNumber, IsCurrent: r.IsCurrent, Name: r.Name, OriginalVersionID: r.OriginalVersionID,
			OriginalMediaType: r.OriginalMediaType, OriginalSizeBytes: r.OriginalSizeBytes, OriginalSha256: r.OriginalSha256,
			ConversionLosses: r.ConversionLosses,
		})
		if err != nil {
			return err
		}
		reading, err := readingOf(r.Reading)
		out = DocumentVersionDetail{DocumentVersion: v, Reading: reading}
		return err
	})
	return out, err
}

type versionFile struct {
	q.GetKnowledgeVersionContentHeadRow
	threads []threadRow
}

func (s *Service) versionHead(ctx context.Context, id, versionID uuid.UUID) (authz.Principal, versionFile, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return p, versionFile{}, err
	}
	var h versionFile
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := s.requireRead(ctx, qq, p, id); err != nil {
			return err
		}
		h.GetKnowledgeVersionContentHeadRow, err = qq.GetKnowledgeVersionContentHead(ctx, q.GetKnowledgeVersionContentHeadParams{TenantID: p.TenantID, ItemID: id, VersionID: versionID})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		h.threads, err = commentsForExport(ctx, qq, p.TenantID, id)
		return err
	})
	return p, h, err
}

func (s *Service) GetDocumentVersionFile(ctx context.Context, id, versionID uuid.UUID) (StoredDocument, error) {
	p, h, err := s.versionHead(ctx, id, versionID)
	if err != nil {
		return StoredDocument{}, err
	}
	return s.exportStored(ctx, p, id, h.ObjectKey, StoredDocument{Title: h.Title, Version: h.Version, Number: h.VersionNumber, Size: h.SizeBytes},
		h.threads, threadsInDocument)
}

func (s *Service) GetDocumentVersionOriginal(ctx context.Context, id, versionID uuid.UUID) (StoredDocument, error) {
	p, h, err := s.versionHead(ctx, id, versionID)
	if err != nil {
		return StoredDocument{}, err
	}
	if h.OriginalVersionID == nil {
		return StoredDocument{}, apperr.ErrNotFound
	}
	store, err := s.store()
	if err != nil {
		return StoredDocument{}, err
	}
	out := StoredDocument{Title: h.Title, Version: h.Version, Number: h.VersionNumber, MediaType: h.OriginalMediaType.String, Size: h.OriginalSizeBytes.Int64}
	out.Body, err = openStream(ctx, store, OriginalKey(p.TenantID, id, *h.OriginalVersionID), out.Size)
	return out, err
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
		if err := store.Copy(ctx, src.ObjectKey, key, mediaCanvas); err != nil {
			return err
		}
		copied = true
		row := copyOfVersion(src, p.TenantID, id, newID, p.UserID)
		row.RestoredFromVersionID = &src.ID
		number, err := addCurrentVersion(ctx, qq, row)
		if err != nil {
			return err
		}
		if err := setShownText(ctx, qq, p.TenantID, id, version, src.DocumentText, false); err != nil {
			return err
		}
		if out, err = loadDetail(ctx, qq, p, id); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Event{Action: "knowledge_item.restore_document_version",
			EntityType: audit.EntityKnowledgeItem, EntityID: id, Before: before, After: audit.Fields{
				"version": out.Version, "display_version": out.DisplayVersion(), "version_id": newID.String(), "version_number": number,
				"restored_from_version_id": src.ID.String(), "restored_from_number": src.Number, "sha256": hex.EncodeToString(src.Sha256)}})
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
