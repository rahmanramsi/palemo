package objectives

import (
	"context"
	"encoding/hex"
	"errors"
	"slices"
	"strconv"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/files"
	"github.com/palemo/palemo/v2/api/internal/knowledgelinks"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
)

const CodeEvidenceRequired = "evidence_required"

var (
	errEvidenceRequired = apperr.New(apperr.ErrValidation, CodeEvidenceRequired,
		"This KPI needs at least one evidence item for every period actual.")
	errEvidenceStillRequired = apperr.New(apperr.ErrConflict, CodeEvidenceRequired,
		"This KPI needs at least one evidence item for every period actual. Add another item before removing this one.")
)

type EvidenceDraft struct {
	Kind        string
	URL         *string
	Title       *string
	KnowledgeID *uuid.UUID
	FileID      *uuid.UUID
}

func draftField(i int, name string) string { return "evidence[" + strconv.Itoa(i) + "]." + name }

func normalizeDrafts(in []EvidenceDraft) ([]EvidenceDraft, error) {
	if len(in) > MaxEvidencePerCheckin {
		return nil, fieldErr("evidence", "too_many", "At most 10 evidence items.")
	}
	out := make([]EvidenceDraft, 0, len(in))
	v := &apperr.ValidationError{}
	var urls []string
	var kids, fids []uuid.UUID
	for i, d := range in {
		n := EvidenceDraft{Kind: d.Kind}
		switch d.Kind {
		case EvidenceURL:
			if d.URL == nil {
				v.Add(draftField(i, "url"), "required", "Required when kind is url.")
				continue
			}
			u, err := NormalizeEvidenceURL(*d.URL)
			if err != nil {
				v.Add(draftField(i, "url"), "invalid_format", "Must be an absolute http or https URL without credentials.")
				continue
			}
			t, err := normalizeTitle(d.Title)
			if err != nil {
				v.Add(draftField(i, "title"), "too_long", "At most 200 characters.")
				continue
			}
			if slices.Contains(urls, u) {
				return nil, errEvidenceDup
			}
			urls = append(urls, u)
			n.URL, n.Title = &u, t
		case EvidenceKnowledge:
			if d.KnowledgeID == nil {
				v.Add(draftField(i, "knowledge_id"), "required", "Required when kind is knowledge.")
				continue
			}
			if slices.Contains(kids, *d.KnowledgeID) {
				return nil, errEvidenceDup
			}
			kids = append(kids, *d.KnowledgeID)
			n.KnowledgeID = d.KnowledgeID
		case EvidenceFile:
			if d.FileID == nil {
				v.Add(draftField(i, "file_id"), "required", "Required when kind is file.")
				continue
			}
			if slices.Contains(fids, *d.FileID) {
				return nil, errEvidenceDup
			}
			fids = append(fids, *d.FileID)
			n.FileID = d.FileID
		default:
			v.Add(draftField(i, "kind"), "not_allowed", "Must be file, url or knowledge.")
			continue
		}
		out = append(out, n)
	}
	return out, v.OrNil()
}

func addDrafts(ctx context.Context, tx pgx.Tx, qq *q.Queries, p authz.Principal, kpiID, checkinID uuid.UUID, drafts []EvidenceDraft) error {
	if len(drafts) == 0 {
		return nil
	}
	n, err := qq.CountKpiCheckinEvidence(ctx, q.CountKpiCheckinEvidenceParams{TenantID: p.TenantID, CheckinID: checkinID})
	if err != nil {
		return err
	}
	if int(n)+len(drafts) > MaxEvidencePerCheckin {
		return errEvidenceLimit
	}
	fileIDs := []uuid.UUID{}
	for _, d := range drafts {
		if d.FileID != nil {
			fileIDs = append(fileIDs, *d.FileID)
		}
	}
	claimed := map[uuid.UUID]q.LockClaimableKpiEvidenceFilesRow{}
	if len(fileIDs) > 0 {
		rows, err := qq.LockClaimableKpiEvidenceFiles(ctx, q.LockClaimableKpiEvidenceFilesParams{TenantID: p.TenantID,
			Ids: fileIDs, CreatedBy: p.UserID})
		if err != nil {
			return err
		}
		for _, r := range rows {
			claimed[r.ID] = r
		}
	}
	evs := make([]audit.Event, 0, len(drafts))
	for i, d := range drafts {
		arg := q.InsertKpiEvidenceParams{TenantID: p.TenantID, KpiID: kpiID, CheckinID: checkinID, Kind: d.Kind, CreatedBy: p.UserID}
		switch d.Kind {
		case EvidenceURL:
			arg.Url, arg.Title = textOf(d.URL), textOf(d.Title)
		case EvidenceKnowledge:
			r, err := knowledgelinks.ReadableRef(ctx, qq, p, *d.KnowledgeID)
			if errors.Is(err, apperr.ErrNotFound) {
				return fieldErr(draftField(i, "knowledge_id"), "not_found", "Knowledge item not found.")
			}
			if err != nil {
				return err
			}
			arg.KnowledgeID = &r.ID
		case EvidenceFile:
			if _, ok := claimed[*d.FileID]; !ok {
				return fieldErr(draftField(i, "file_id"), "not_found", "Upload the file again.")
			}
			arg.FileID = d.FileID
		}
		if d.Kind != EvidenceFile {
			taken, err := qq.KpiEvidenceLinkExists(ctx, q.KpiEvidenceLinkExistsParams{TenantID: p.TenantID, CheckinID: checkinID,
				Url: arg.Url, KnowledgeID: arg.KnowledgeID})
			if err != nil {
				return err
			}
			if taken.UrlTaken || taken.KnowledgeTaken {
				return errEvidenceDup
			}
		}
		row, err := qq.InsertKpiEvidence(ctx, arg)
		if err != nil {
			return err
		}
		f := evidenceAudit(checkinID, row.ID, d.Kind)
		if d.FileID != nil {
			c := claimed[*d.FileID]
			f["size_bytes"], f["media_type"], f["sha256"], f["status"] = c.SizeBytes, c.MediaType, hex.EncodeToString(c.Sha256), c.Status
		}
		evs = append(evs, audit.Event{Action: AuditEvidenceAdd, EntityType: audit.EntityKPI, EntityID: kpiID, After: f})
	}
	return audit.RecordMany(ctx, tx, evs)
}

func requireEvidence(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, k checkinKPI, checkinID uuid.UUID) error {
	if !k.EvidenceRequired {
		return nil
	}
	n, err := qq.CountKpiCheckinEvidenceLive(ctx, q.CountKpiCheckinEvidenceLiveParams{TenantID: tenantID, CheckinID: checkinID})
	if err != nil {
		return err
	}
	if n == 0 {
		return errEvidenceRequired
	}
	return nil
}

func (s *Service) PrepareEvidenceUpload(ctx context.Context, kpiID uuid.UUID) error {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return err
	}
	return s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		auth, err := s.authorizeCheckin(ctx, qq, p, kpiID, s.today())
		if err != nil {
			return err
		}
		_, err = lockCheckinKPI(ctx, qq, p.TenantID, kpiID, auth)
		return err
	})
}

type EvidenceUpload struct {
	FileID uuid.UUID
	File   EvidenceFileInfo
}

func (s *Service) CommitEvidenceUpload(ctx context.Context, kpiID uuid.UUID, st files.Staged) (EvidenceUpload, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return EvidenceUpload{}, err
	}
	var out EvidenceUpload
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		auth, err := s.authorizeCheckin(ctx, qq, p, kpiID, s.today())
		if err != nil {
			return err
		}
		if _, err := lockCheckinKPI(ctx, qq, p.TenantID, kpiID, auth); err != nil {
			return err
		}
		status, err := s.Files.Commit(ctx, tx, p, st, files.PurposeKpiEvidence)
		if err != nil {
			return err
		}
		out = EvidenceUpload{FileID: st.ID, File: EvidenceFileInfo{Name: st.Name, MediaType: st.MediaType, Size: st.Size,
			SHA256: st.SHA256Hex(), Status: status}}
		return nil
	})
	return out, err
}
