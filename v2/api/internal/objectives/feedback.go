package objectives

import (
	"context"
	"strings"
	"time"
	"unicode/utf8"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/collab"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/progress"
)

const (
	FeedbackEvidenceMissing = "evidence_missing"
	FeedbackNote            = "note"
	MaxFeedbackNote         = 1000
	MaxFeedbackPerCheckin   = 50
	AuditFeedbackAdd        = "kpi.checkin_feedback_add"
	CodeFeedbackLimit       = "feedback_limit_reached"
)

var errFeedbackLimit = apperr.New(apperr.ErrConflict, CodeFeedbackLimit, "A period actual holds at most 50 feedback entries.")

type Feedback struct {
	ID          uuid.UUID
	CheckinID   uuid.UUID
	Kind        string
	Note        *string
	CreatedBy   uuid.UUID
	CreatorName *string
	CreatedAt   time.Time
}

type FeedbackList struct {
	Items     []Feedback
	CanCreate bool
}

type FeedbackInput struct {
	Kind string
	Note *string
}

func normalizeFeedback(in FeedbackInput) (FeedbackInput, error) {
	v := &apperr.ValidationError{}
	out := FeedbackInput{Kind: in.Kind}
	if in.Note != nil {
		n := strings.TrimSpace(*in.Note)
		if n != "" {
			out.Note = &n
		}
	}
	switch {
	case in.Kind != FeedbackEvidenceMissing && in.Kind != FeedbackNote:
		v.Add("kind", "not_allowed", "Must be evidence_missing or note.")
	case in.Kind == FeedbackNote && out.Note == nil:
		v.Add("note", "required", "Write a note.")
	case out.Note != nil && utf8.RuneCountInString(*out.Note) > MaxFeedbackNote:
		v.Add("note", "too_long", "At most 1000 characters.")
	}
	return out, v.OrNil()
}

func (s *Service) feedbackRes(ctx context.Context, qq *q.Queries, p authz.Principal, kpiID, checkinID uuid.UUID) (q.GetKpiRow, authz.Resource, error) {
	g, _, err := s.readCheckin(ctx, qq, p, kpiID, checkinID)
	if err != nil {
		return q.GetKpiRow{}, authz.Resource{}, err
	}
	return g, s.kpiRes(p, g, s.today()), nil
}

func canGiveFeedback(p authz.Principal, g q.GetKpiRow, res authz.Resource) bool {
	return progress.Source(g.ActualSource) == SourceCheckins && authz.Decide(p, authz.ActionKpiFeedback, res).Allowed()
}

func (s *Service) ListFeedback(ctx context.Context, kpiID, checkinID uuid.UUID) (FeedbackList, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return FeedbackList{}, err
	}
	var out FeedbackList
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		g, res, err := s.feedbackRes(ctx, qq, p, kpiID, checkinID)
		if err != nil {
			return err
		}
		out.CanCreate = canGiveFeedback(p, g, res)
		rows, err := qq.ListKpiCheckinFeedback(ctx, q.ListKpiCheckinFeedbackParams{TenantID: p.TenantID, CheckinID: checkinID,
			RowLimit: MaxFeedbackPerCheckin})
		if err != nil {
			return err
		}
		out.Items = make([]Feedback, 0, len(rows))
		for _, r := range rows {
			out.Items = append(out.Items, feedbackFrom(r))
		}
		return nil
	})
	return out, err
}

func feedbackFrom(r q.ListKpiCheckinFeedbackRow) Feedback {
	f := Feedback{ID: r.ID, CheckinID: r.CheckinID, Kind: r.Kind, Note: textPtr(r.Note), CreatedBy: r.CreatedBy,
		CreatedAt: r.CreatedAt.Time.UTC()}
	if r.CreatorName.Valid {
		n := r.CreatorName.String
		f.CreatorName = &n
	}
	return f
}

func (s *Service) AddFeedback(ctx context.Context, kpiID, checkinID uuid.UUID, in FeedbackInput) (Feedback, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Feedback{}, err
	}
	in, err = normalizeFeedback(in)
	if err != nil {
		return Feedback{}, err
	}
	var out Feedback
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		g, res, err := s.feedbackRes(ctx, qq, p, kpiID, checkinID)
		if err != nil {
			return err
		}
		if progress.Source(g.ActualSource) != SourceCheckins {
			return apperr.New(apperr.ErrValidation, CodeKpiNotCheckinSource,
				"This KPI's actual does not come from period actuals (actual_source must be checkins).")
		}
		if err := authz.Require(ctx, authz.ActionKpiFeedback, res); err != nil {
			return err
		}
		if _, err := qq.LockKpiCheckinForEvidence(ctx, q.LockKpiCheckinForEvidenceParams{TenantID: p.TenantID, KpiID: kpiID, ID: checkinID}); err != nil {
			return notFoundIfNoRows(err)
		}
		n, err := qq.CountKpiCheckinFeedback(ctx, q.CountKpiCheckinFeedbackParams{TenantID: p.TenantID, CheckinID: checkinID})
		if err != nil {
			return err
		}
		if n >= MaxFeedbackPerCheckin {
			return errFeedbackLimit
		}
		row, err := qq.InsertKpiCheckinFeedback(ctx, q.InsertKpiCheckinFeedbackParams{TenantID: p.TenantID, KpiID: kpiID,
			CheckinID: checkinID, Kind: in.Kind, Note: textOf(in.Note), CreatedBy: p.UserID})
		if err != nil {
			return err
		}
		after := audit.Fields{"checkin_id": checkinID.String(), "feedback_id": row.ID.String(), "kind": in.Kind}
		audit.PutText(after, "note", in.Note)
		if err := audit.Record(ctx, tx, audit.Event{Action: AuditFeedbackAdd, EntityType: audit.EntityKPI, EntityID: kpiID,
			After: after}); err != nil {
			return err
		}
		if err := collab.Emit(ctx, tx, s.Events, collab.Event{TenantID: p.TenantID, Kind: collab.EventKpiFeedback, KpiID: kpiID,
			SourceID: row.ID, ActorID: &p.UserID}); err != nil {
			return err
		}
		name := ""
		if pn, err := qq.CollabUserNames(ctx, q.CollabUserNamesParams{TenantID: p.TenantID, Ids: []uuid.UUID{p.UserID}}); err == nil && len(pn) == 1 {
			name = pn[0].DisplayName
		}
		out = Feedback{ID: row.ID, CheckinID: checkinID, Kind: in.Kind, Note: in.Note, CreatedBy: p.UserID,
			CreatorName: &name, CreatedAt: row.CreatedAt.Time.UTC()}
		return nil
	})
	return out, err
}
