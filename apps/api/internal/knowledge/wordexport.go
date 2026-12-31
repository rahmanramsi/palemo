package knowledge

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/doctext"
	"github.com/palemo/palemo/api/internal/docx"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/richdoc"
)

const CodeExportTooLarge = "document_export_too_large"

var errExportTooLarge = apperr.New(apperr.ErrConflict, CodeExportTooLarge, "The Word file of this document would be larger than 50 MiB.")

type threadRow = q.ListKnowledgeCommentsForExportRow

type threadChoice bool

const (
	everyThread       threadChoice = true
	threadsInDocument threadChoice = false
)

func waitingPassages(rows []threadRow) ([]richdoc.PlacedPassage, error) {
	var out []richdoc.PlacedPassage
	for _, r := range rows {
		passage, err := passageOf(r.Passage)
		if err != nil {
			return nil, err
		}
		if passage != nil {
			out = append(out, richdoc.PlacedPassage{Group: r.GroupID.String, Passage: *passage})
		}
	}
	return out, nil
}

func commentsForExport(ctx context.Context, qq *q.Queries, tenant, item uuid.UUID) ([]threadRow, error) {
	return qq.ListKnowledgeCommentsForExport(ctx, q.ListKnowledgeCommentsForExportParams{TenantID: tenant, ItemID: item})
}

func exportedComments(rows []threadRow, groups []string, choice threadChoice) []richdoc.Comment {
	groupOf := make(map[uuid.UUID]string, len(rows))
	for _, r := range rows {
		if r.ParentID == nil {
			groupOf[r.ID] = r.GroupID.String
		}
	}
	out := make([]richdoc.Comment, 0, len(rows))
	for _, r := range rows {
		root := r.ID
		var parent *string
		if r.ParentID != nil {
			root = *r.ParentID
			id := root.String()
			parent = &id
		}
		group := groupOf[root]
		if choice == threadsInDocument && !slices.Contains(groups, group) {
			continue
		}
		at := r.CreatedAt.Time.UTC()
		out = append(out, richdoc.Comment{Group: group, Comment: docx.Comment{ID: r.ID.String(), ParentID: parent, Author: r.AuthorName,
			Date: &at, Text: r.Body, Resolved: r.Resolved, Anchor: textPtr(r.AnchorText)}})
	}
	return out
}

func (s *Service) exportStored(ctx context.Context, p authz.Principal, id uuid.UUID, key string, head StoredDocument, threads []threadRow, choice threadChoice) (StoredDocument, error) {
	held, err := holdDownload(ctx, p, docx.MaxDocumentBytes)
	if err != nil {
		return StoredDocument{}, err
	}
	releaseUser, err := converters.acquire(ctx, userKey{p.TenantID, p.UserID})
	if err != nil {
		held.release()
		return StoredDocument{}, err
	}
	defer releaseUser()
	file, err := s.exportWord(ctx, p.TenantID, id, key, head.Size, threads, choice)
	if err != nil {
		held.release()
		return StoredDocument{}, err
	}
	head.MediaType, head.Size, head.Body = docx.MediaDocx, int64(len(file.data)), held.body(file.data)
	return head, nil
}

type wordFile struct {
	data     []byte
	pictures int
	losses   []Loss
}

func (s *Service) exportWord(ctx context.Context, tenant, id uuid.UUID, key string, size int64, threads []threadRow, choice threadChoice) (wordFile, error) {
	store, err := s.store()
	if err != nil {
		return wordFile{}, err
	}
	slot, err := conversions.acquire(ctx, tenant, 1)
	if err != nil {
		return wordFile{}, err
	}
	defer slot.release()
	limited, cancel := context.WithTimeout(ctx, conversionTime)
	defer cancel()
	raw, err := readObject(limited, store, key, size)
	if err != nil {
		return wordFile{}, err
	}
	checked, err := richdoc.Validate(raw)
	if err != nil {
		return wordFile{}, fmt.Errorf("knowledge: stored content: %w", richdoc.ErrRejected)
	}
	pictures, err := s.storedPictures(limited, tenant, id, checked.Pictures)
	if err != nil {
		return wordFile{}, err
	}
	shown, groups := checked.Document, checked.Groups
	if choice == everyThread {
		passages, err := waitingPassages(threads)
		if err != nil {
			return wordFile{}, err
		}
		shown, _ = richdoc.PlacePassages(shown, passages)
	}
	data, losses, err := richdoc.ExportWithLosses(limited, shown, pictures, exportedComments(threads, groups, choice))
	if errors.Is(err, richdoc.ErrExportTooLarge) {
		return wordFile{}, errExportTooLarge
	}
	if err != nil {
		return wordFile{}, err
	}
	if len(data) > docx.MaxDocumentBytes {
		return wordFile{}, errExportTooLarge
	}
	written, err := doctext.Rich(raw)
	if err != nil {
		return wordFile{}, fmt.Errorf("knowledge: stored content: %w", richdoc.ErrRejected)
	}
	word := wordText(limited, data, richdoc.Omitted{})
	if err := limited.Err(); err != nil {
		return wordFile{}, err
	}
	if !countMissingText(losses, sourceText{tally: written, complete: word.complete}, word.shown(), nil) {
		s.log().ErrorContext(ctx, "knowledge: the text of an exported Word file is not proven complete", slog.String("knowledge_id", id.String()),
			slog.Int("missing_characters", losses[richdoc.LossMissingText]))
	}
	return wordFile{data: data, pictures: len(pictures), losses: lossesOf(losses)}, nil
}

func (s *Service) storedPictures(ctx context.Context, tenant, id uuid.UUID, names []string) (map[string]richdoc.Picture, error) {
	out := map[string]richdoc.Picture{}
	if len(names) == 0 {
		return out, nil
	}
	store, err := s.store()
	if err != nil {
		return nil, err
	}
	var rows []q.ListKnowledgeMediaByNamesRow
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		rows, err = q.New(tx).ListKnowledgeMediaByNames(ctx, q.ListKnowledgeMediaByNamesParams{TenantID: tenant, ItemID: id, Names: names})
		return err
	})
	if err != nil {
		return nil, err
	}
	total := int64(0)
	for _, r := range rows {
		total += r.SizeBytes
	}
	if total > docx.MaxDocumentBytes {
		return nil, errExportTooLarge
	}
	for _, r := range rows {
		data, err := readObject(ctx, store, r.ObjectKey, r.SizeBytes)
		if errors.Is(err, errObjectMissing) {
			s.log().ErrorContext(ctx, "knowledge: a stored picture is missing", slog.String("knowledge_id", id.String()), slog.String("name", r.Name))
			continue
		}
		if err != nil {
			return nil, err
		}
		out[r.Name] = richdoc.Picture{MediaType: r.MediaType, Bytes: data}
	}
	return out, nil
}

func importedAt(c richdoc.Comment, now time.Time) time.Time {
	if c.Date == nil {
		return now
	}
	return *c.Date
}
