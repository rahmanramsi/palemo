package objectives

import (
	"context"
	"encoding/hex"
	"errors"
	"net/url"
	"strings"
	"time"
	"unicode/utf8"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/files"
	"github.com/palemo/palemo/v2/api/internal/knowledgeref"
	"github.com/palemo/palemo/v2/api/internal/kpiperiod"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/progress"
)

const (
	MaxEvidencePerCheckin = 10
	MaxEvidenceURL        = 2048
	MaxEvidenceTitle      = 200

	EvidenceFile      = "file"
	EvidenceURL       = "url"
	EvidenceKnowledge = "knowledge"

	AuditEvidenceAdd    = "kpi.checkin_evidence_add"
	AuditEvidenceRemove = "kpi.checkin_evidence_remove"

	CodeEvidenceLimit     = "evidence_limit_reached"
	CodeEvidenceDuplicate = "evidence_duplicate"
)

var (
	errEvidenceLimit = apperr.New(apperr.ErrConflict, CodeEvidenceLimit, "A check-in holds at most 10 evidence items.")
	errEvidenceDup   = apperr.New(apperr.ErrConflict, CodeEvidenceDuplicate, "This link is already evidence of the check-in.")
)

type EvidenceKnowledgeRef struct {
	ID       uuid.UUID
	Title    *string
	Readable bool
}

type EvidenceFileInfo struct {
	Name      string
	MediaType string
	Size      int64
	SHA256    string
	Status    string
}

type Evidence struct {
	ID          uuid.UUID
	CheckinID   uuid.UUID
	Kind        string
	File        *EvidenceFileInfo
	URL         *string
	Title       *string
	Knowledge   *EvidenceKnowledgeRef
	CreatedBy   uuid.UUID
	CreatorName *string
	CreatedAt   time.Time
	CanDelete   bool
}

type EvidenceList struct {
	Items   []Evidence
	CanEdit bool
}

type EvidenceLinkInput struct {
	Kind        string
	URL         *string
	Title       *string
	KnowledgeID *uuid.UUID
}

func NormalizeEvidenceURL(raw string) (string, error) {
	s := strings.TrimSpace(raw)
	bad := fieldErr("url", "invalid_url", "Must be an absolute http or https URL without credentials.")
	if s == "" || len(s) > MaxEvidenceURL || strings.ContainsAny(s, " \t\r\n") {
		return "", bad
	}
	u, err := url.Parse(s)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" || u.User != nil || u.Opaque != "" {
		return "", bad
	}
	u.Scheme = strings.ToLower(u.Scheme)
	u.Host = strings.ToLower(u.Host)
	out := u.String()
	if len(out) > MaxEvidenceURL {
		return "", bad
	}
	return out, nil
}

func normalizeTitle(raw *string) (*string, error) {
	if raw == nil {
		return nil, nil
	}
	t := strings.Join(strings.Fields(*raw), " ")
	if t == "" {
		return nil, nil
	}
	if utf8.RuneCountInString(t) > MaxEvidenceTitle {
		return nil, fieldErr("title", "too_long", "At most 200 characters.")
	}
	return &t, nil
}

func (s *Service) lockEvidenceTarget(ctx context.Context, qq *q.Queries, p authz.Principal, kpiID, checkinID uuid.UUID) (checkinKPI, error) {
	today := s.today()
	auth, err := s.authorizeCheckin(ctx, qq, p, kpiID, today)
	if err != nil {
		return checkinKPI{}, err
	}
	k, err := lockCheckinKPI(ctx, qq, p.TenantID, kpiID, auth)
	if err != nil {
		return checkinKPI{}, err
	}
	c, err := qq.LockKpiCheckinForEvidence(ctx, q.LockKpiCheckinForEvidenceParams{TenantID: p.TenantID, KpiID: kpiID, ID: checkinID})
	if err != nil {
		return checkinKPI{}, notFoundIfNoRows(err)
	}
	if err := k.requireOpenPeriod(ctx, c.PeriodStart.Time, today); err != nil {
		return checkinKPI{}, err
	}
	n, err := qq.CountKpiCheckinEvidence(ctx, q.CountKpiCheckinEvidenceParams{TenantID: p.TenantID, CheckinID: checkinID})
	if err != nil {
		return checkinKPI{}, err
	}
	if n >= MaxEvidencePerCheckin {
		return checkinKPI{}, errEvidenceLimit
	}
	return k, nil
}

func evidenceAudit(checkinID, id uuid.UUID, kind string) audit.Fields {
	return audit.Fields{"checkin_id": checkinID.String(), "evidence_id": id.String(), "kind": kind}
}

func (s *Service) AddEvidenceLink(ctx context.Context, kpiID, checkinID uuid.UUID, in EvidenceLinkInput) (Evidence, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Evidence{}, err
	}
	var (
		link  *string
		title *string
	)
	switch in.Kind {
	case EvidenceURL:
		if in.URL == nil {
			return Evidence{}, fieldErr("url", "required", "Required when kind is url.")
		}
		u, err := NormalizeEvidenceURL(*in.URL)
		if err != nil {
			return Evidence{}, err
		}
		link = &u
		if title, err = normalizeTitle(in.Title); err != nil {
			return Evidence{}, err
		}
	case EvidenceKnowledge:
		if in.KnowledgeID == nil {
			return Evidence{}, fieldErr("knowledge_id", "required", "Required when kind is knowledge.")
		}
	default:
		return Evidence{}, fieldErr("kind", "invalid", "Must be url or knowledge.")
	}
	var out Evidence
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if _, err := s.lockEvidenceTarget(ctx, qq, p, kpiID, checkinID); err != nil {
			return err
		}
		var ref *EvidenceKnowledgeRef
		if in.KnowledgeID != nil && in.Kind == EvidenceKnowledge {
			r, err := knowledgeref.Readable(ctx, qq, p, *in.KnowledgeID)
			if errors.Is(err, apperr.ErrNotFound) {
				return fieldErr("knowledge_id", "not_found", "Knowledge item not found.")
			}
			if err != nil {
				return err
			}
			t := r.Title
			ref = &EvidenceKnowledgeRef{ID: r.ID, Title: &t, Readable: true}
		}
		var kid *uuid.UUID
		if ref != nil {
			kid = &ref.ID
		}
		taken, err := qq.KpiEvidenceLinkExists(ctx, q.KpiEvidenceLinkExistsParams{TenantID: p.TenantID, CheckinID: checkinID,
			Url: textOf(link), KnowledgeID: kid})
		if err != nil {
			return err
		}
		if taken.UrlTaken || taken.KnowledgeTaken {
			return errEvidenceDup
		}
		row, err := qq.InsertKpiEvidence(ctx, q.InsertKpiEvidenceParams{TenantID: p.TenantID, KpiID: kpiID, CheckinID: checkinID,
			Kind: in.Kind, Url: textOf(link), Title: textOf(title), KnowledgeID: kid, CreatedBy: p.UserID})
		if err != nil {
			return err
		}
		if err := audit.Record(ctx, tx, audit.Event{Action: AuditEvidenceAdd, EntityType: audit.EntityKPI, EntityID: kpiID,
			After: evidenceAudit(checkinID, row.ID, in.Kind)}); err != nil {
			return err
		}
		out = Evidence{ID: row.ID, CheckinID: checkinID, Kind: in.Kind, URL: link, Title: title, Knowledge: ref,
			CreatedBy: p.UserID, CreatedAt: row.CreatedAt.Time.UTC(), CanDelete: true}
		return nil
	})
	return out, err
}

func textOf(s *string) pgtype.Text {
	if s == nil {
		return pgtype.Text{}
	}
	return pgtype.Text{String: *s, Valid: true}
}

func (s *Service) PrepareEvidenceFile(ctx context.Context, kpiID, checkinID uuid.UUID) error {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return err
	}
	return s.InTx(ctx, func(tx pgx.Tx) error {
		_, err := s.lockEvidenceTarget(ctx, q.New(tx), p, kpiID, checkinID)
		return err
	})
}

func (s *Service) CommitEvidenceFile(ctx context.Context, kpiID, checkinID uuid.UUID, st files.Staged) (Evidence, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Evidence{}, err
	}
	var out Evidence
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if _, err := s.lockEvidenceTarget(ctx, qq, p, kpiID, checkinID); err != nil {
			return err
		}
		status, err := s.Files.Commit(ctx, tx, p, st, files.PurposeKpiEvidence)
		if err != nil {
			return err
		}
		fid := st.ID
		row, err := qq.InsertKpiEvidence(ctx, q.InsertKpiEvidenceParams{TenantID: p.TenantID, KpiID: kpiID, CheckinID: checkinID,
			Kind: EvidenceFile, FileID: &fid, CreatedBy: p.UserID})
		if err != nil {
			return err
		}
		f := evidenceAudit(checkinID, row.ID, EvidenceFile)
		f["size_bytes"], f["media_type"], f["sha256"], f["status"] = st.Size, st.MediaType, st.SHA256Hex(), status
		if err := audit.Record(ctx, tx, audit.Event{Action: AuditEvidenceAdd, EntityType: audit.EntityKPI, EntityID: kpiID,
			After: f}); err != nil {
			return err
		}
		out = Evidence{ID: row.ID, CheckinID: checkinID, Kind: EvidenceFile, CreatedBy: p.UserID,
			CreatedAt: row.CreatedAt.Time.UTC(), CanDelete: true,
			File: &EvidenceFileInfo{Name: st.Name, MediaType: st.MediaType, Size: st.Size, SHA256: st.SHA256Hex(), Status: status}}
		return nil
	})
	return out, err
}

func (s *Service) readCheckin(ctx context.Context, qq *q.Queries, p authz.Principal, kpiID, checkinID uuid.UUID) (q.GetKpiRow, time.Time, error) {
	g, err := qq.GetKpi(ctx, q.GetKpiParams{TenantID: p.TenantID, ID: kpiID})
	if err != nil {
		return q.GetKpiRow{}, time.Time{}, notFoundIfNoRows(err)
	}
	if err := authz.Require(ctx, authz.ActionKpiRead, s.kpiRes(p, g, s.today())); err != nil {
		return q.GetKpiRow{}, time.Time{}, err
	}
	c, err := qq.GetKpiCheckinRef(ctx, q.GetKpiCheckinRefParams{TenantID: p.TenantID, KpiID: kpiID, ID: checkinID})
	if err != nil {
		return q.GetKpiRow{}, time.Time{}, notFoundIfNoRows(err)
	}
	return g, c.PeriodStart.Time, nil
}

func (s *Service) ListEvidence(ctx context.Context, kpiID, checkinID uuid.UUID) (EvidenceList, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return EvidenceList{}, err
	}
	var out EvidenceList
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		g, periodStart, err := s.readCheckin(ctx, qq, p, kpiID, checkinID)
		if err != nil {
			return err
		}
		freq := kpiperiod.Frequency(g.Frequency)
		pd, ok := kpiperiod.PeriodOf(freq, periodStart)
		today := s.today()
		closed := !ok || !kpiperiod.OpenForActuals(freq, int(g.ObjectiveYear), pd, today)
		out.CanEdit = progress.Source(g.ActualSource) == SourceCheckins && authz.CanFillActual(p, s.kpiRes(p, g, today), closed)
		rows, err := qq.ListKpiCheckinEvidence(ctx, q.ListKpiCheckinEvidenceParams{TenantID: p.TenantID, CheckinID: checkinID,
			RowLimit: MaxEvidencePerCheckin})
		if err != nil {
			return err
		}
		kids := []uuid.UUID{}
		for _, r := range rows {
			if r.KnowledgeID != nil {
				kids = append(kids, *r.KnowledgeID)
			}
		}
		readable, err := knowledgeref.ReadableIDs(ctx, qq, p, kids)
		if err != nil {
			return err
		}
		titles := map[uuid.UUID]string{}
		if len(kids) > 0 {
			ts, err := qq.KnowledgeTitlesForEvidence(ctx, q.KnowledgeTitlesForEvidenceParams{TenantID: p.TenantID, Ids: kids})
			if err != nil {
				return err
			}
			for _, t := range ts {
				titles[t.ID] = t.Title
			}
		}
		out.Items = make([]Evidence, 0, len(rows))
		for _, r := range rows {
			e := Evidence{ID: r.ID, CheckinID: r.CheckinID, Kind: r.Kind, CreatedBy: r.CreatedBy,
				CreatedAt: r.CreatedAt.Time.UTC(), CanDelete: out.CanEdit}
			if r.CreatorName.Valid {
				n := r.CreatorName.String
				e.CreatorName = &n
			}
			switch r.Kind {
			case EvidenceFile:
				if r.FileDeleted || !r.FileName.Valid {
					continue
				}
				e.File = &EvidenceFileInfo{Name: r.FileName.String, MediaType: r.FileMediaType.String, Size: r.FileSize.Int64,
					SHA256: hex.EncodeToString(r.FileSha256), Status: r.FileStatus.String}
			case EvidenceURL:
				if r.Url.Valid {
					u := r.Url.String
					e.URL = &u
				}
				if r.Title.Valid {
					t := r.Title.String
					e.Title = &t
				}
			case EvidenceKnowledge:
				if r.KnowledgeID == nil {
					continue
				}
				ref := &EvidenceKnowledgeRef{ID: *r.KnowledgeID}
				if t, ok := titles[*r.KnowledgeID]; ok && readable[*r.KnowledgeID] {
					ref.Title, ref.Readable = &t, true
				}
				e.Knowledge = ref
			}
			out.Items = append(out.Items, e)
		}
		return nil
	})
	return out, err
}

func (s *Service) RemoveEvidence(ctx context.Context, kpiID, checkinID, id uuid.UUID) error {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return err
	}
	return s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		today := s.today()
		auth, err := s.authorizeCheckin(ctx, qq, p, kpiID, today)
		if err != nil {
			return err
		}
		k, err := lockCheckinKPI(ctx, qq, p.TenantID, kpiID, auth)
		if err != nil {
			return err
		}
		c, err := qq.LockKpiCheckinForEvidence(ctx, q.LockKpiCheckinForEvidenceParams{TenantID: p.TenantID, KpiID: kpiID, ID: checkinID})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if err := k.requireOpenPeriod(ctx, c.PeriodStart.Time, today); err != nil {
			return err
		}
		e, err := qq.GetKpiEvidence(ctx, q.GetKpiEvidenceParams{TenantID: p.TenantID, CheckinID: checkinID, ID: id})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if e.FileID != nil {
			if err := files.Release(ctx, tx, p.TenantID, *e.FileID, &p.UserID); err != nil {
				return err
			}
		}
		if err := qq.DeleteKpiEvidence(ctx, q.DeleteKpiEvidenceParams{TenantID: p.TenantID, ID: id}); err != nil {
			return err
		}
		if err := requireEvidence(ctx, qq, p.TenantID, k, checkinID); err != nil {
			return errEvidenceStillRequired
		}
		return audit.Record(ctx, tx, audit.Event{Action: AuditEvidenceRemove, EntityType: audit.EntityKPI, EntityID: kpiID,
			Before: evidenceAudit(checkinID, id, e.Kind)})
	})
}

func (s *Service) EvidenceFile(ctx context.Context, kpiID, checkinID, id uuid.UUID) (files.Head, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return files.Head{}, err
	}
	var h files.Head
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if _, _, err := s.readCheckin(ctx, qq, p, kpiID, checkinID); err != nil {
			return err
		}
		r, err := qq.GetKpiEvidenceFile(ctx, q.GetKpiEvidenceFileParams{TenantID: p.TenantID, CheckinID: checkinID, ID: id})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		h = files.Head{Key: r.ObjectKey, Size: r.SizeBytes, MediaType: r.MediaType, Name: r.DisplayName, Status: r.Status}
		return nil
	})
	return h, err
}

func BlockEvidence(ctx context.Context, tx pgx.Tx, tenantID, fileID uuid.UUID) error {
	return q.New(tx).DeleteKpiEvidenceByFile(ctx, q.DeleteKpiEvidenceByFileParams{TenantID: tenantID, FileID: &fileID})
}
