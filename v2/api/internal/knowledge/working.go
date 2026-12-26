package knowledge

import (
	"bytes"
	"context"
	"encoding/hex"
	"errors"
	"log/slog"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/idempotency"
	"github.com/palemo/palemo/v2/api/internal/objectstore"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
)

const SessionIdle = 30 * time.Minute

const (
	MaxVersionName = 100
	RecentKeep     = 50
	RecentLimit    = 6
)

const CodeNothingToVersion = "nothing_to_version"

var errNothingToVersion = apperr.New(apperr.ErrConflict, CodeNothingToVersion,
	"The document has no saved content to keep as a version.")

type Working struct {
	SizeBytes        int64
	SHA256           string
	ExtractionStatus string
	StartedAt        time.Time
	UpdatedAt        time.Time
	UpdatedBy        uuid.UUID
}

func workingOf(r q.GetKnowledgeRow) *Working {
	if r.WorkUpdatedBy == nil {
		return nil
	}
	return &Working{
		SizeBytes: r.WorkSizeBytes.Int64, SHA256: hex.EncodeToString(r.WorkSha256),
		ExtractionStatus: r.WorkExtractionStatus.String, StartedAt: r.WorkStartedAt.Time.UTC(),
		UpdatedAt: r.WorkUpdatedAt.Time.UTC(), UpdatedBy: *r.WorkUpdatedBy,
	}
}

func textPtr(t pgtype.Text) *string {
	if !t.Valid {
		return nil
	}
	v := t.String
	return &v
}

func WorkingKey(tenantID, itemID, workingID uuid.UUID) string {
	return "tenants/" + tenantID.String() + "/knowledge/" + itemID.String() + "/working/" + workingID.String()
}

type promotion struct {
	done        bool
	versionID   uuid.UUID
	number      int32
	copiedKey   string
	workingKey  string
	workingSHA  string
	workingSize int64
	lostContent bool
}

func (pr promotion) rollback(ctx context.Context, s *Service) {
	if pr.copiedKey != "" {
		s.dropObject(ctx, pr.copiedKey, nil)
	}
}

func (pr promotion) committed(ctx context.Context, s *Service) {
	if pr.done && pr.workingKey != "" {
		idempotency.AfterCommit(ctx, func() { s.dropObject(ctx, pr.workingKey, nil) })
	}
}

func (pr promotion) advanceItem(ctx context.Context, qq *q.Queries, tenant, id uuid.UUID, version int32) error {
	if pr.lostContent {
		return showStoredVersion(ctx, qq, tenant, id, version)
	}
	_, err := qq.TouchKnowledgeVersion(ctx, q.TouchKnowledgeVersionParams{TenantID: tenant, ID: id, Version: version})
	if errors.Is(err, pgx.ErrNoRows) {
		return errVersionMismatch
	}
	return err
}

func showStoredVersion(ctx context.Context, qq *q.Queries, tenant, id uuid.UUID, version int32) error {
	meta, err := qq.GetKnowledgeDocumentMeta(ctx, q.GetKnowledgeDocumentMetaParams{TenantID: tenant, ItemID: id})
	if errors.Is(err, pgx.ErrNoRows) {
		return setShownText(ctx, qq, tenant, id, version, "", false)
	}
	if err != nil {
		return err
	}
	v, err := qq.GetKnowledgeDocumentVersionSource(ctx, q.GetKnowledgeDocumentVersionSourceParams{TenantID: tenant, ItemID: id, ID: meta.VersionID})
	if err != nil {
		return err
	}
	return setShownText(ctx, qq, tenant, id, version, v.DocumentText, false)
}

func (s *Service) log() *slog.Logger {
	if s.Logger != nil {
		return s.Logger
	}
	return slog.Default()
}

func (s *Service) logLostSession(ctx context.Context, id uuid.UUID, sha string) {
	s.log().ErrorContext(ctx, "knowledge: the stored content of an editing session is missing; using the last version",
		slog.String("knowledge_id", id.String()), slog.String("sha256", sha))
}

func (s *Service) promoteWorking(ctx context.Context, tx pgx.Tx, p authz.Principal, id uuid.UUID, name *string) (promotion, error) {
	return s.promoteWorkingAs(ctx, tx, p, id, name, uuid.NewV7())
}

func (s *Service) promoteWorkingAs(ctx context.Context, tx pgx.Tx, p authz.Principal, id uuid.UUID, name *string, versionID uuid.UUID) (promotion, error) {
	qq := q.New(tx)
	w, err := qq.GetKnowledgeWorking(ctx, q.GetKnowledgeWorkingParams{TenantID: p.TenantID, ItemID: id})
	if errors.Is(err, pgx.ErrNoRows) {
		return promotion{}, nil
	}
	if err != nil {
		return promotion{}, err
	}
	store, err := s.store()
	if err != nil {
		return promotion{}, err
	}
	key := ObjectKey(p.TenantID, id, versionID)
	if err := store.Copy(ctx, w.ObjectKey, key, mediaCanvas); errors.Is(err, objectstore.ErrNotFound) {
		s.logLostSession(ctx, id, w.Sha256Hex)
		return promotion{lostContent: true}, qq.DeleteKnowledgeWorking(ctx, q.DeleteKnowledgeWorkingParams{TenantID: p.TenantID, ItemID: id})
	} else if err != nil {
		return promotion{}, err
	}
	pr := promotion{versionID: versionID, copiedKey: key, workingKey: w.ObjectKey, workingSHA: w.Sha256Hex, workingSize: w.SizeBytes}
	number, err := addCurrentVersion(ctx, qq, q.InsertKnowledgeDocumentVersionParams{
		TenantID: p.TenantID, ID: versionID, ItemID: id, ObjectKey: key,
		SizeBytes: w.SizeBytes, Sha256: w.Sha256, ExtractionStatus: w.ExtractionStatus, Reading: w.Reading,
		DocumentText: w.DocumentText, CreatedBy: w.UpdatedBy, Name: ptrText(name),
		CommentGroupIds: w.CommentGroupIds,
	})
	if err != nil {
		return pr, err
	}
	if err := qq.DeleteKnowledgeWorking(ctx, q.DeleteKnowledgeWorkingParams{TenantID: p.TenantID, ItemID: id}); err != nil {
		return pr, err
	}
	pr.done, pr.number = true, number
	return pr, audit.Record(ctx, tx, audit.Event{Action: "knowledge_item.create_document_version",
		EntityType: audit.EntityKnowledgeItem, EntityID: id,
		After: audit.Fields{"version_id": versionID.String(), "version_number": number, "sha256": w.Sha256Hex,
			"size_bytes": w.SizeBytes, "named": name != nil}})
}

func (s *Service) saveWorking(ctx context.Context, p authz.Principal, id uuid.UUID, version int32, c content, logger *slog.Logger) (Item, error) {
	store, err := s.store()
	if err != nil {
		return Item{}, err
	}
	sumHex := c.sha256Hex()
	workingID := uuid.NewV7()
	key := WorkingKey(p.TenantID, id, workingID)
	if err := store.Put(ctx, key, bytes.NewReader(c.data), int64(len(c.data)), mediaCanvas); err != nil {
		return Item{}, err
	}
	var out Item
	var outcome txOutcome
	var promo promotion
	replaced, unchanged := "", false
	err = s.InTx(ctx, outcome.track(func(tx pgx.Tx) error {
		qq := q.New(tx)
		cur, err := s.lockForContent(ctx, qq, p, id, version, c)
		if err != nil {
			return err
		}
		prev, err := qq.GetKnowledgeWorking(ctx, q.GetKnowledgeWorkingParams{TenantID: p.TenantID, ItemID: id})
		hasPrev := err == nil
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		if hasPrev && prev.Sha256Hex == sumHex {
			_, err := store.OwnerOf(ctx, prev.ObjectKey)
			if errors.Is(err, objectstore.ErrNotFound) {
				s.logLostSession(ctx, id, prev.Sha256Hex)
			} else if err != nil {
				return err
			}
			unchanged = err == nil
		}
		if unchanged {
			out, err = loadDetail(ctx, qq, p, id)
			return err
		}
		if hasPrev && time.Since(prev.UpdatedAt.Time) >= SessionIdle {
			if promo, err = s.promoteWorking(ctx, tx, p, id, nil); err != nil {
				return err
			}
			hasPrev = false
		}
		firstDocument := false
		if !hasPrev && !promo.done {
			if _, err := qq.GetKnowledgeDocumentMeta(ctx, q.GetKnowledgeDocumentMetaParams{TenantID: p.TenantID, ItemID: id}); errors.Is(err, pgx.ErrNoRows) {
				firstDocument = true
			} else if err != nil {
				return err
			}
		}
		before := audit.Fields{"version": cur.Version}
		if hasPrev {
			before["sha256"], before["size_bytes"] = prev.Sha256Hex, prev.SizeBytes
			replaced = prev.ObjectKey
		}
		if err := qq.UpsertKnowledgeWorking(ctx, q.UpsertKnowledgeWorkingParams{
			TenantID: p.TenantID, ItemID: id, ID: workingID, ObjectKey: key,
			SizeBytes: int64(len(c.data)), Sha256: c.sum, ExtractionStatus: c.status, Reading: c.reading,
			DocumentText: c.text, UpdatedBy: p.UserID, CommentGroupIds: c.groups,
		}); err != nil {
			return err
		}
		if err := setShownText(ctx, qq, p.TenantID, id, version, c.text, firstDocument); err != nil {
			return err
		}
		if out, err = loadDetail(ctx, qq, p, id); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Event{Action: "knowledge_item.autosave_document", EntityType: audit.EntityKnowledgeItem,
			EntityID: id, Before: before, After: audit.Fields{"size_bytes": len(c.data),
				"sha256": sumHex, "extraction_status": c.status, "version": out.Version}})
	}))
	if err != nil || unchanged {
		if outcome.rolledBack() || unchanged {
			s.dropObject(ctx, key, logger)
			promo.rollback(ctx, s)
		}
		if err != nil {
			return Item{}, err
		}
		return out, nil
	}
	promo.committed(ctx, s)
	if replaced != "" {
		s.dropObject(ctx, replaced, logger)
	}
	return out, nil
}

func (s *Service) CreateDocumentVersion(ctx context.Context, id uuid.UUID, version int32, name *string) (Item, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Item{}, err
	}
	var out Item
	var outcome txOutcome
	var promo promotion
	copiedKey := ""
	err = s.InTx(ctx, outcome.track(func(tx pgx.Tx) error {
		qq := q.New(tx)
		cur, _, err := lockForWrite(ctx, qq, p, id)
		if err != nil {
			return err
		}
		if cur.Version != version {
			return errVersionMismatch
		}
		if promo, err = s.promoteWorking(ctx, tx, p, id, name); err != nil {
			return err
		}
		if !promo.done {
			if name == nil {
				return errNothingToVersion
			}
			meta, err := qq.GetKnowledgeDocumentMeta(ctx, q.GetKnowledgeDocumentMetaParams{TenantID: p.TenantID, ItemID: id})
			if errors.Is(err, pgx.ErrNoRows) {
				return errNothingToVersion
			}
			if err != nil {
				return err
			}
			src, err := qq.GetKnowledgeDocumentVersionSource(ctx, q.GetKnowledgeDocumentVersionSourceParams{TenantID: p.TenantID, ItemID: id, ID: meta.VersionID})
			if err != nil {
				return err
			}
			store, err := s.store()
			if err != nil {
				return err
			}
			newID := uuid.NewV7()
			key := ObjectKey(p.TenantID, id, newID)
			if err := store.Copy(ctx, src.ObjectKey, key, mediaCanvas); err != nil {
				return err
			}
			copiedKey = key
			row := copyOfVersion(src, p.TenantID, id, newID, p.UserID)
			row.Name = ptrText(name)
			number, err := addCurrentVersion(ctx, qq, row)
			if err != nil {
				return err
			}
			if err := audit.Record(ctx, tx, audit.Event{Action: "knowledge_item.create_document_version",
				EntityType: audit.EntityKnowledgeItem, EntityID: id,
				After: audit.Fields{"version_id": newID.String(), "version_number": number,
					"sha256": hex.EncodeToString(src.Sha256), "size_bytes": src.SizeBytes, "named": true}}); err != nil {
				return err
			}
		}
		if err := promo.advanceItem(ctx, qq, p.TenantID, id, version); err != nil {
			return err
		}
		out, err = loadDetail(ctx, qq, p, id)
		return err
	}))
	if err != nil {
		if outcome.rolledBack() {
			promo.rollback(ctx, s)
			if copiedKey != "" {
				s.dropObject(ctx, copiedKey, nil)
			}
		}
		return Item{}, err
	}
	promo.committed(ctx, s)
	return out, nil
}

type CloseResult struct {
	Discarded bool
	Item      *Item
}

func (s *Service) CloseEditor(ctx context.Context, id uuid.UUID) (CloseResult, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return CloseResult{}, err
	}
	var out CloseResult
	var outcome txOutcome
	var promo promotion
	err = s.InTx(ctx, outcome.track(func(tx pgx.Tx) error {
		qq := q.New(tx)
		cur, _, err := lockForWrite(ctx, qq, p, id)
		if err != nil {
			return err
		}
		if cur.Status == StatusDraft && cur.AuthorID == p.UserID {
			_, err := qq.DiscardEmptyDraft(ctx, q.DiscardEmptyDraftParams{TenantID: p.TenantID, ID: id, AuthorID: p.UserID})
			switch {
			case err == nil:
				out.Discarded = true
				return audit.Record(ctx, tx, audit.Event{Action: "knowledge_item.discard_empty_draft",
					EntityType: audit.EntityKnowledgeItem, EntityID: id,
					Before: audit.Fields{"division_id": cur.DivisionID.String(), "kind": cur.Kind, "title": cur.Title,
						"version": cur.Version, "status": cur.Status}})
			case !errors.Is(err, pgx.ErrNoRows):
				return err
			}
		}
		if promo, err = s.promoteWorking(ctx, tx, p, id, nil); err != nil {
			return err
		}
		if promo.done || promo.lostContent {
			if err := promo.advanceItem(ctx, qq, p.TenantID, id, cur.Version); err != nil {
				return err
			}
		}
		item, err := loadDetail(ctx, qq, p, id)
		out.Item = &item
		return err
	}))
	if err != nil {
		if outcome.rolledBack() {
			promo.rollback(ctx, s)
		}
		return CloseResult{}, err
	}
	promo.committed(ctx, s)
	return out, nil
}

func (s *Service) RecordOpen(ctx context.Context, id uuid.UUID) error {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return err
	}
	return s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := s.requireRead(ctx, qq, p, id); err != nil {
			return err
		}
		if err := qq.UpsertKnowledgeRecentOpen(ctx, q.UpsertKnowledgeRecentOpenParams{TenantID: p.TenantID, UserID: p.UserID, ItemID: id}); err != nil {
			return err
		}
		return qq.TrimKnowledgeRecentOpens(ctx, q.TrimKnowledgeRecentOpensParams{TenantID: p.TenantID, UserID: p.UserID, Keep: RecentKeep})
	})
}

func (s *Service) ListRecent(ctx context.Context) ([]Item, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return nil, err
	}
	if err := authz.Require(ctx, authz.ActionKnowledgeList, authz.Resource{}); err != nil {
		return nil, err
	}
	var out []Item
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		ids, err := qq.ListKnowledgeRecentOpenIDs(ctx, q.ListKnowledgeRecentOpenIDsParams{TenantID: p.TenantID, UserID: p.UserID, RowLimit: RecentKeep})
		if err != nil || len(ids) == 0 {
			return err
		}
		refs, err := qq.RefKnowledge(ctx, q.RefKnowledgeParams{TenantID: p.TenantID, Ids: ids})
		if err != nil {
			return err
		}
		var teams []uuid.UUID
		loaded := false
		myTeams := func() ([]uuid.UUID, error) {
			if !loaded {
				if teams, err = callerTeams(ctx, qq, p); err != nil {
					return nil, err
				}
				loaded = true
			}
			return teams, nil
		}
		readable := map[uuid.UUID]bool{}
		for _, r := range refs {
			shares := make([]Share, 0, len(r.ShareDivisionIds)+len(r.ShareTeamIds))
			for _, d := range r.ShareDivisionIds {
				shares = append(shares, Share{Type: ShareDivision, ID: d})
			}
			for _, t := range r.ShareTeamIds {
				shares = append(shares, Share{Type: ShareTeam, ID: t})
			}
			res, err := ReadResource(p, r.DivisionID, r.AuthorID, r.Status, shares, myTeams)
			if err != nil {
				return err
			}
			readable[r.ID] = authz.Can(p, authz.ActionKnowledgeRead, res)
		}
		keep := make([]uuid.UUID, 0, RecentLimit)
		for _, id := range ids {
			if readable[id] && len(keep) < RecentLimit {
				keep = append(keep, id)
			}
		}
		if len(keep) == 0 {
			return nil
		}
		rows, err := qq.ListKnowledgeItemsByIDs(ctx, q.ListKnowledgeItemsByIDsParams{TenantID: p.TenantID, Ids: keep})
		if err != nil {
			return err
		}
		byID := make(map[uuid.UUID]Item, len(rows))
		for _, r := range rows {
			byID[r.ID] = Item{ID: r.ID, DivisionID: r.DivisionID, DivisionName: r.DivisionName, AuthorID: r.AuthorID,
				AuthorName: r.AuthorName, Kind: r.Kind, Title: r.Title, Version: r.Version, VersionOffset: int32(r.VersionOffset),
				CreatedAt: r.CreatedAt.Time.UTC(), UpdatedAt: r.UpdatedAt.Time.UTC(), Status: r.Status,
				OpenCommentCount: r.OpenCommentCount}
		}
		for _, id := range keep {
			if it, ok := byID[id]; ok {
				out = append(out, it)
			}
		}
		return fillShareCounts(ctx, qq, p.TenantID, out)
	})
	return out, err
}
