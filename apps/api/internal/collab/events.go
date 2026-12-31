package collab

import (
	"context"
	"errors"
	"slices"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/platform/db/q"
)

type EventKind string

const (
	EventCommentAdded     EventKind = "comment_added"
	EventCommentEdited    EventKind = "comment_edited"
	EventPICsAdded        EventKind = "pics_added"
	EventReviewersAdded   EventKind = "reviewers_added"
	EventReviewRequested  EventKind = "review_requested"
	EventReviewDecided    EventKind = "review_decided"
	EventStatusChanged    EventKind = "status_changed"
	EventKpiFeedback      EventKind = "kpi_feedback"
	DecisionApproved                = "approved"
	DecisionRevisionAsked           = "revision_requested"
	DecisionRejected                = "rejected"
)

const (
	KindTaskAssigned            = "task_assigned"
	KindReviewerAssigned        = "reviewer_assigned"
	KindMentioned               = "mentioned"
	KindCommentAdded            = "comment_added"
	KindReviewRequested         = "review_requested"
	KindReviewApproved          = "review_approved"
	KindReviewRevisionRequested = "review_revision_requested"
	KindReviewRejected          = "review_rejected"
	KindTaskStatusChanged       = "task_status_changed"
	KindKpiFeedback             = "kpi_feedback"
	KindTeamDigest              = "team_digest"
)

type Event struct {
	TenantID uuid.UUID   `json:"tenant_id"`
	Kind     EventKind   `json:"kind"`
	TaskID   uuid.UUID   `json:"task_id,omitzero"`
	KpiID    uuid.UUID   `json:"kpi_id,omitzero"`
	SourceID uuid.UUID   `json:"source_id"`
	ActorID  *uuid.UUID  `json:"actor_id,omitempty"`
	UserIDs  []uuid.UUID `json:"user_ids,omitempty"`
	Decision string      `json:"decision,omitempty"`
	Status   string      `json:"status,omitempty"`
}

type Enqueuer interface {
	Enqueue(ctx context.Context, tx pgx.Tx, ev Event) error
}

type Inline struct{}

func (Inline) Enqueue(ctx context.Context, tx pgx.Tx, ev Event) error { return FanOut(ctx, tx, ev) }

var errUnknownEvent = errors.New("collab: unknown event kind")

func Emit(ctx context.Context, tx pgx.Tx, e Enqueuer, ev Event) error {
	if len(ev.UserIDs) == 0 && ev.Kind != EventStatusChanged && ev.Kind != EventKpiFeedback {
		return nil
	}
	if ev.SourceID == uuid.Nil() {
		ev.SourceID = uuid.NewV7()
	}
	if e == nil {
		e = Inline{}
	}
	return e.Enqueue(ctx, tx, ev)
}

func Added(before, after []uuid.UUID) []uuid.UUID {
	out := []uuid.UUID{}
	for _, id := range after {
		if !slices.Contains(before, id) && !slices.Contains(out, id) {
			out = append(out, id)
		}
	}
	return out
}

func decisionKind(d string) (string, bool) {
	switch d {
	case DecisionApproved:
		return KindReviewApproved, true
	case DecisionRevisionAsked:
		return KindReviewRevisionRequested, true
	case DecisionRejected:
		return KindReviewRejected, true
	}
	return "", false
}

func EmitStatusChanged(ctx context.Context, tx pgx.Tx, e Enqueuer, tenantID, taskID uuid.UUID, actorID *uuid.UUID, from, to string) error {
	if from == to {
		return nil
	}
	return Emit(ctx, tx, e, Event{TenantID: tenantID, Kind: EventStatusChanged, TaskID: taskID, ActorID: actorID, Status: to})
}

func EmitReviewDecided(ctx context.Context, tx pgx.Tx, e Enqueuer, ev Event, from, to string) error {
	if from != to {
		status := ev
		status.Kind, status.UserIDs, status.Status = EventStatusChanged, nil, to
		if err := Emit(ctx, tx, e, status); err != nil {
			return err
		}
	}
	ev.Kind = EventReviewDecided
	return Emit(ctx, tx, e, ev)
}

func WithdrawReviewDecided(ctx context.Context, tx pgx.Tx, tenantID, taskID, reviewID uuid.UUID) (int64, error) {
	return q.New(tx).DeleteReviewDecisionNotifications(ctx, q.DeleteReviewDecisionNotificationsParams{TenantID: tenantID,
		TaskID: taskID, ReviewID: reviewID})
}

func decisionStillStands(ctx context.Context, qq *q.Queries, ev Event) (bool, error) {
	if ev.Decision == "" {
		return true, nil
	}
	if err := qq.HoldTaskForDecisionNotice(ctx, q.HoldTaskForDecisionNoticeParams{TenantID: ev.TenantID, ID: ev.TaskID}); err != nil {
		return false, err
	}
	status, err := qq.ReviewStatusForNotice(ctx, q.ReviewStatusForNoticeParams{TenantID: ev.TenantID, ID: ev.SourceID})
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	return status == ev.Decision, err
}

func fanOutKpi(ctx context.Context, qq *q.Queries, ev Event) error {
	pics, err := qq.CollabKpiPicIDs(ctx, q.CollabKpiPicIDsParams{TenantID: ev.TenantID, KpiID: ev.KpiID})
	if err != nil {
		return err
	}
	drop := []uuid.UUID{}
	if ev.ActorID != nil {
		drop = append(drop, *ev.ActorID)
	}
	recipients := without(pics, drop...)
	if len(recipients) == 0 {
		return nil
	}
	return qq.InsertKpiNotifications(ctx, q.InsertKpiNotificationsParams{TenantID: ev.TenantID, RecipientIds: recipients,
		Kind: KindKpiFeedback, KpiID: ev.KpiID, SourceID: ev.SourceID, ActorID: ev.ActorID})
}

func FanOut(ctx context.Context, tx pgx.Tx, ev Event) error {
	qq := q.New(tx)
	if ev.Kind == EventKpiFeedback {
		return fanOutKpi(ctx, qq, ev)
	}
	stands, err := decisionStillStands(ctx, qq, ev)
	if err != nil || !stands {
		return err
	}
	t, err := loadTask(ctx, qq, ev.TenantID, ev.TaskID)
	if err != nil {
		return ignoreMissing(err)
	}
	actor := []uuid.UUID{}
	if ev.ActorID != nil {
		actor = append(actor, *ev.ActorID)
	}
	notify := func(kind string, candidates []uuid.UUID) error {
		readers, err := readersAmong(ctx, qq, ev.TenantID, t, without(candidates, actor...))
		if err != nil || len(readers) == 0 {
			return err
		}
		if err := holdSnoozes(ctx, qq, ev.TenantID, ev.TaskID, readers, wakesSnooze(kind)); err != nil {
			return err
		}
		return qq.InsertNotifications(ctx, q.InsertNotificationsParams{TenantID: ev.TenantID, RecipientIds: readers,
			Kind: kind, TaskID: ev.TaskID, SourceID: ev.SourceID, ActorID: ev.ActorID})
	}
	switch ev.Kind {
	case EventCommentAdded, EventCommentEdited:
		c, err := qq.GetTaskComment(ctx, q.GetTaskCommentParams{TenantID: ev.TenantID, TaskID: ev.TaskID, ID: ev.SourceID})
		if err != nil {
			return ignoreMissing(notFoundIfNoRows(err))
		}
		if c.DeletedAt.Valid {
			return nil
		}
		if ev.Kind == EventCommentEdited {
			return notify(KindMentioned, ev.UserIDs)
		}
		followers, err := qq.ActiveTaskFollowerIDs(ctx, q.ActiveTaskFollowerIDsParams{TenantID: ev.TenantID, TaskID: ev.TaskID})
		if err != nil {
			return err
		}
		everyone := without(append(slices.Clone(ev.UserIDs), followers...), actor...)
		if err := lockSnoozes(ctx, qq, ev.TenantID, everyone, []uuid.UUID{ev.TaskID}); err != nil {
			return err
		}
		if err := notify(KindMentioned, ev.UserIDs); err != nil {
			return err
		}
		return notify(KindCommentAdded, without(followers, ev.UserIDs...))
	case EventStatusChanged:
		followers, err := qq.ExplicitTaskFollowerIDs(ctx, q.ExplicitTaskFollowerIDsParams{TenantID: ev.TenantID, TaskID: ev.TaskID})
		if err != nil {
			return err
		}
		readers, err := readersAmong(ctx, qq, ev.TenantID, t, without(followers, actor...))
		if err != nil || len(readers) == 0 {
			return err
		}
		if err := holdSnoozes(ctx, qq, ev.TenantID, ev.TaskID, readers, false); err != nil {
			return err
		}
		return qq.InsertTaskStatusNotifications(ctx, q.InsertTaskStatusNotificationsParams{TenantID: ev.TenantID,
			RecipientIds: readers, TaskID: ev.TaskID, SourceID: ev.SourceID, ActorID: ev.ActorID, TaskStatus: ev.Status})
	case EventPICsAdded:
		return notify(KindTaskAssigned, ev.UserIDs)
	case EventReviewersAdded:
		return notify(KindReviewerAssigned, ev.UserIDs)
	case EventReviewRequested:
		return notify(KindReviewRequested, ev.UserIDs)
	case EventReviewDecided:
		kind, ok := decisionKind(ev.Decision)
		if !ok {
			return errUnknownEvent
		}
		return notify(kind, ev.UserIDs)
	}
	return errUnknownEvent
}
