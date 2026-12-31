package knowledge

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json/v2"
	"errors"
	"fmt"
	"log/slog"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/api/internal/audit"
	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/doctext"
	"github.com/palemo/palemo/api/internal/docx"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/platform/intconv"
	"github.com/palemo/palemo/api/internal/richdoc"
)

const CodeNotConvertible = "document_not_convertible"

const (
	conversionSlots         = 2
	conversionSlotsOfTenant = 1
	conversionTime          = 45 * time.Second
)

var (
	conversions = newSharedBudget(conversionSlots, conversionSlotsOfTenant)
	converters  = &userLocks{m: map[userKey]*userLock{}}
)

var errNotConvertible = apperr.New(apperr.ErrValidation, CodeNotConvertible, "This Word file cannot be converted for the document editor.")

type Loss struct {
	Code   string `json:"code"`
	Effect string `json:"effect"`
	Count  int32  `json:"count"`
}

type Original struct {
	MediaType string
	SizeBytes int64
	SHA256    string
}

type Conversion struct {
	Original Original
	Losses   []Loss
}

type originalColumns struct {
	versionID *uuid.UUID
	media     pgtype.Text
	size      pgtype.Int8
	sum       []byte
}

func conversionOf(o originalColumns, losses []byte) (*Conversion, error) {
	if o.versionID == nil {
		return nil, nil
	}
	c := &Conversion{Original: Original{MediaType: o.media.String, SizeBytes: o.size.Int64, SHA256: hex.EncodeToString(o.sum)}}
	if err := json.Unmarshal(losses, &c.Losses); err != nil {
		return nil, fmt.Errorf("knowledge: conversion losses: %w", err)
	}
	return c, nil
}

func lossesOf(counts map[string]int) []Loss {
	out := []Loss{}
	for _, k := range richdoc.LossKinds {
		if n := counts[k.Name]; n > 0 {
			out = append(out, Loss{Code: k.Name, Effect: string(k.Effect), Count: intconv.SaturateInt32(n)})
		}
	}
	return out
}

type converted struct {
	content
	files   map[string]richdoc.Picture
	threads []richdoc.Comment
	losses  []Loss

	lossesComplete bool
}

func (c converted) importedVersion(tenant, item, version, by uuid.UUID, original wordUpload) (q.InsertKnowledgeDocumentVersionParams, error) {
	row := c.version(tenant, item, version, by)
	losses, err := json.Marshal(c.losses)
	row.OriginalVersionID, row.OriginalMediaType = &version, pgtype.Text{String: original.media, Valid: true}
	row.OriginalSizeBytes, row.OriginalSha256 = pgtype.Int8{Int64: int64(len(original.data)), Valid: true}, original.sum
	row.ConversionLosses = losses
	return row, err
}

func convertDocx(ctx context.Context, tenant uuid.UUID, data []byte, title string, version uuid.UUID) (converted, error) {
	slot, err := conversions.acquire(ctx, tenant, 1)
	if err != nil {
		return converted{}, err
	}
	defer slot.release()
	limited, cancel := context.WithTimeout(ctx, conversionTime)
	defer cancel()
	out, err := convertOnce(limited, data, title, version.String())
	switch {
	case err == nil:
		return out, nil
	case ctx.Err() != nil:
		return converted{}, ctx.Err()
	case limited.Err() != nil, errors.Is(err, docx.ErrInvalid), errors.Is(err, docx.ErrUnsafe), errors.Is(err, docx.ErrTooDeep), errors.Is(err, docx.ErrTooLarge),
		errors.Is(err, richdoc.ErrTooComplex), errors.Is(err, richdoc.ErrRejected):
		return converted{}, errNotConvertible
	}
	return converted{}, err
}

func convertOnce(ctx context.Context, file []byte, title, groupScope string) (converted, error) {
	imported, err := richdoc.Import(ctx, file)
	if err != nil {
		return converted{}, err
	}
	imported.DropRepeatedTitle(title)
	return checkConversion(ctx, imported, wordText(ctx, file, imported.Omitted), groupScope)
}

func checkConversion(ctx context.Context, imported richdoc.Imported, source sourceText, groupScope string) (converted, error) {
	richdoc.ScopeGroups(&imported, func(group string) string { return scopedGroup(groupScope, group) })
	data, err := richdoc.Encode(imported.Document)
	if err != nil {
		return converted{}, err
	}
	imported.Document = richdoc.Document{}
	c, err := richContent(data)
	if err != nil {
		return converted{}, err
	}
	used := make(map[string]richdoc.Picture, len(c.pictures))
	for _, name := range c.pictures {
		picture, ok := imported.Pictures[name]
		if !ok {
			return converted{}, richdoc.ErrRejected
		}
		used[name] = picture
	}
	shown, err := doctext.Rich(data)
	if err != nil {
		return converted{}, err
	}
	complete := countMissingText(imported.Losses, source, shown, imported.Omitted.Text)
	if err := ctx.Err(); err != nil {
		return converted{}, err
	}
	return converted{content: c, files: used, threads: imported.Comments, losses: lossesOf(imported.Losses), lossesComplete: complete}, nil
}

func scopedGroup(scope, group string) string {
	sum := sha256.Sum256([]byte(scope + "\x00" + group))
	return "w" + hex.EncodeToString(sum[:15])
}

type stagedWord struct {
	converted converted
	row       q.InsertKnowledgeDocumentVersionParams
	original  wordUpload
	objects   *stagedObjects
}

func (s *Service) stageConverted(ctx context.Context, p authz.Principal, id uuid.UUID, title string, original wordUpload, logger *slog.Logger) (*stagedWord, error) {
	versionID := uuid.NewV7()
	conv, err := convertDocx(ctx, p.TenantID, original.data, title, versionID)
	if err != nil {
		return nil, err
	}
	row, err := conv.importedVersion(p.TenantID, id, versionID, p.UserID, original)
	if err != nil {
		return nil, err
	}
	objects := s.stage(p.TenantID, id, p.UserID, logger)
	if err := objects.put(ctx, OriginalKey(p.TenantID, id, versionID), bytes.NewReader(original.data), int64(len(original.data)), original.media); err != nil {
		return nil, err
	}
	if err := objects.put(ctx, row.ObjectKey, bytes.NewReader(conv.data), row.SizeBytes, mediaContent); err != nil {
		return nil, err
	}
	if err := objects.addPictures(ctx, conv.files); err != nil {
		return nil, err
	}
	return &stagedWord{converted: conv, row: row, original: original, objects: objects}, nil
}

func (w *stagedWord) addTo(ctx context.Context, tx pgx.Tx, p authz.Principal, version int32) (Item, error) {
	qq, id, conv := q.New(tx), w.row.ItemID, w.converted
	before := audit.Fields{"version": version}
	firstDocument, err := currentVersionFields(ctx, qq, p.TenantID, id, before)
	if err != nil {
		return Item{}, err
	}
	if err := w.objects.recordPictures(ctx, qq); err != nil {
		return Item{}, err
	}
	number, err := addCurrentVersion(ctx, qq, w.row)
	if err != nil {
		return Item{}, err
	}
	if err := takeOverComments(ctx, qq, p.TenantID, id, conv.threads); err != nil {
		return Item{}, err
	}
	if err := setShownText(ctx, qq, p.TenantID, id, version, conv.text, firstDocument); err != nil {
		return Item{}, err
	}
	out, err := loadDetail(ctx, qq, p, id)
	if err != nil {
		return Item{}, err
	}
	return out, audit.Record(ctx, tx, audit.Event{Action: "knowledge_item.import_document", EntityType: audit.EntityKnowledgeItem,
		EntityID: id, Before: before, After: audit.Fields{"size_bytes": len(conv.data),
			"sha256": conv.sha256Hex(), "version": out.Version,
			"display_version": out.DisplayVersion(), "version_id": w.row.ID.String(), "version_number": number,
			"original_media_type": w.original.media, "original_size_bytes": len(w.original.data), "original_sha256": hex.EncodeToString(w.original.sum),
			"pictures": len(conv.files), "comments": len(conv.threads), "losses": conv.losses}})
}

func (s *Service) importDocument(ctx context.Context, p authz.Principal, id uuid.UUID, version int32, staged *stagedWord) (Item, error) {
	var out Item
	var outcome txOutcome
	var promo promotion
	err := s.InTx(ctx, outcome.track(func(tx pgx.Tx) error {
		cur, _, err := lockForWrite(ctx, q.New(tx), p, id)
		if err != nil {
			return err
		}
		if cur.Version != version {
			return errVersionMismatch
		}
		if promo, err = s.promoteWorking(ctx, tx, p, id, nil); err != nil {
			return err
		}
		out, err = staged.addTo(ctx, tx, p, version)
		return err
	}))
	if err != nil {
		if outcome.rolledBack() {
			staged.objects.discard(ctx)
			promo.rollback(ctx, s)
		}
		return Item{}, err
	}
	staged.objects.committed(ctx)
	promo.committed(ctx, s)
	return out, nil
}
