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

	"github.com/palemo/palemo/api/internal/audit"
	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/idempotency"
	"github.com/palemo/palemo/api/internal/objectstore"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/richdoc"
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
	SizeBytes int64
	SHA256    string
	StartedAt time.Time
	UpdatedAt time.Time
	UpdatedBy uuid.UUID
}

func workingOf(r q.GetKnowledgeRow) *Working {
	if r.WorkUpdatedBy == nil {
		return nil
	}
	return &Working{
		SizeBytes: r.WorkSizeBytes.Int64, SHA256: hex.EncodeToString(r.WorkSha256),
		StartedAt: r.WorkStartedAt.Time.UTC(),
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

type handover struct {
	since    time.Time
	replaces *q.GetKnowledgeHandoverRow
}

type promotion struct {
	replacedKey string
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
	if pr.replacedKey != "" {
		idempotency.AfterCommit(ctx, func() { s.dropObject(ctx, pr.replacedKey, nil) })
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
	return s.promoteWorkingAs(ctx, tx, p, id, name, uuid.NewV7(), nil)
}

func (s *Service) promoteWorkingAs(ctx context.Context, tx pgx.Tx, p authz.Principal, id uuid.UUID, name *string, versionID uuid.UUID, turn *handover) (promotion, error) {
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
	if err := store.Copy(ctx, w.ObjectKey, key, mediaContent); errors.Is(err, objectstore.ErrNotFound) {
		s.logLostSession(ctx, id, w.Sha256Hex)
		return promotion{lostContent: true}, qq.DeleteKnowledgeWorking(ctx, q.DeleteKnowledgeWorkingParams{TenantID: p.TenantID, ItemID: id})
	} else if err != nil {
		return promotion{}, err
	}
	pr := promotion{versionID: versionID, copiedKey: key, workingKey: w.ObjectKey, workingSHA: w.Sha256Hex, workingSize: w.SizeBytes}
	row := q.InsertKnowledgeDocumentVersionParams{
		TenantID: p.TenantID, ID: versionID, ItemID: id, ObjectKey: key,
		SizeBytes: w.SizeBytes, Sha256: w.Sha256,
		DocumentText: w.DocumentText, CreatedBy: w.UpdatedBy, Name: ptrText(name),
		CommentGroupIds: w.CommentGroupIds,
	}
	if turn != nil {
		row.HandoverSince = ts(turn.since)
	}
	number, err := addCurrentVersion(ctx, qq, row)
	if err != nil {
		return pr, err
	}
	after := audit.Fields{"version_id": versionID.String(), "sha256": w.Sha256Hex, "size_bytes": w.SizeBytes, "named": name != nil}
	if turn != nil && turn.replaces != nil {
		old := *turn.replaces
		if err := replaceVersion(ctx, qq, p.TenantID, id, old.VersionID, versionID, old.VersionNumber); err != nil {
			return pr, err
		}
		pr.replacedKey, number = old.VersionKey, old.VersionNumber
		after["replaced_version_id"], after["replaced_sha256"] = old.VersionID.String(), old.VersionSha256Hex
	}
	after["version_number"] = number
	if err := qq.DeleteKnowledgeWorking(ctx, q.DeleteKnowledgeWorkingParams{TenantID: p.TenantID, ItemID: id}); err != nil {
		return pr, err
	}
	pr.done, pr.number = true, number
	return pr, audit.Record(ctx, tx, audit.Event{Action: "knowledge_item.create_document_version",
		EntityType: audit.EntityKnowledgeItem, EntityID: id,
		After: after})
}

func replaceVersion(ctx context.Context, qq *q.Queries, tenant, item, old, version uuid.UUID, number int32) error {
	if _, err := qq.DeleteKnowledgeDocumentVersion(ctx, q.DeleteKnowledgeDocumentVersionParams{TenantID: tenant, ItemID: item, ID: old}); err != nil {
		return err
	}
	_, err := qq.SetKnowledgeDocumentVersionNumber(ctx, q.SetKnowledgeDocumentVersionNumberParams{Number: number, TenantID: tenant, ItemID: item, ID: version})
	return err
}

func (s *Service) replaceableHandover(ctx context.Context, p authz.Principal, id uuid.UUID) *q.GetKnowledgeHandoverRow {
	var row q.GetKnowledgeHandoverRow
	err := s.InTx(ctx, func(tx pgx.Tx) error {
		var err error
		row, err = handoverRow(ctx, q.New(tx), p, id)
		return err
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	var before, now richdoc.Document
	var store objectstore.Store
	if err == nil {
		store, err = s.store()
	}
	if err == nil {
		before, err = readDocument(ctx, store, row.VersionKey, row.VersionSize)
	}
	if err == nil {
		now, err = readDocument(ctx, store, row.WorkingKey, row.WorkingSize)
	}
	if err != nil {
		s.log().WarnContext(ctx, "knowledge: two versions could not be compared; both are kept",
			slog.String("knowledge_id", id.String()), slog.String("error", err.Error()))
		return nil
	}
	if !richdoc.Keeps(now, before) {
		return nil
	}
	return &row
}

func handoverRow(ctx context.Context, qq *q.Queries, p authz.Principal, id uuid.UUID) (q.GetKnowledgeHandoverRow, error) {
	return qq.GetKnowledgeHandover(ctx, q.GetKnowledgeHandoverParams{TenantID: p.TenantID, ItemID: id, WriterID: p.UserID,
		SinceAt: ts(time.Now().Add(-SessionIdle))})
}

func handOver(ctx context.Context, qq *q.Queries, p authz.Principal, id uuid.UUID, checked *q.GetKnowledgeHandoverRow) (*handover, error) {
	turn := &handover{since: time.Now()}
	if checked == nil {
		return turn, nil
	}
	row, err := handoverRow(ctx, qq, p, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return turn, nil
	}
	if err != nil {
		return nil, err
	}
	if row.WorkingID == checked.WorkingID && row.VersionID == checked.VersionID {
		turn.since, turn.replaces = row.HandoverSince.Time, &row
	}
	return turn, nil
}

func (s *Service) saveWorking(ctx context.Context, p authz.Principal, id uuid.UUID, version int32, c content, logger *slog.Logger) (Item, error) {
	store, err := s.store()
	if err != nil {
		return Item{}, err
	}
	sumHex := c.sha256Hex()
	checked := s.replaceableHandover(ctx, p, id)
	workingID := uuid.NewV7()
	key := WorkingKey(p.TenantID, id, workingID)
	if err := store.Put(ctx, key, bytes.NewReader(c.data), int64(len(c.data)), mediaContent); err != nil {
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
		idle := hasPrev && time.Since(prev.UpdatedAt.Time) >= SessionIdle
		if idle || hasPrev && prev.UpdatedBy != p.UserID {
			var turn *handover
			if !idle {
				if turn, err = handOver(ctx, qq, p, id, checked); err != nil {
					return err
				}
			}
			if promo, err = s.promoteWorkingAs(ctx, tx, p, id, nil, uuid.NewV7(), turn); err != nil {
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
			SizeBytes: int64(len(c.data)), Sha256: c.sum,
			DocumentText: c.text, UpdatedBy: p.UserID, CommentGroupIds: c.groups,
		}); err != nil {
			return err
		}
		if err := settlePassages(ctx, qq, p.TenantID, id, c.groups); err != nil {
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
				"sha256": sumHex, "version": out.Version}})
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
			if err := store.Copy(ctx, src.ObjectKey, key, mediaContent); err != nil {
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
				AuthorName: r.AuthorName, EditorID: r.EditorID, EditorName: r.EditorName, Kind: r.Kind, Title: r.Title, Version: r.Version, VersionOffset: int32(r.VersionOffset),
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
