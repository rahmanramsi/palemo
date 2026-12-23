package collab

import (
	"context"
	"errors"
	"slices"
	"strings"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
)

type FollowState struct {
	Following  bool
	Reason     *string
	CanComment bool
}

func followState(ctx context.Context, qq *q.Queries, p authz.Principal, taskID uuid.UUID, res authz.Resource) (FollowState, error) {
	st := FollowState{CanComment: canComment(p, res)}
	r, err := qq.GetTaskFollower(ctx, q.GetTaskFollowerParams{TenantID: p.TenantID, TaskID: taskID, UserID: p.UserID})
	if errors.Is(err, pgx.ErrNoRows) {
		return st, nil
	}
	if err != nil {
		return FollowState{}, err
	}
	if !r.MutedAt.Valid {
		st.Following = true
		reason := r.Reason
		st.Reason = &reason
	}
	return st, nil
}

func (s *Service) Follow(ctx context.Context, taskID uuid.UUID, mode string) (FollowState, error) {
	p, err := principal(ctx)
	if err != nil {
		return FollowState{}, err
	}
	var out FollowState
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		_, res, err := requireTaskRead(ctx, qq, p, taskID)
		if err != nil {
			return err
		}
		switch mode {
		case FollowOn:
			err = follow(ctx, qq, p.TenantID, taskID, followManual, []uuid.UUID{p.UserID})
		case FollowOff:
			err = qq.MuteTaskFollow(ctx, q.MuteTaskFollowParams{TenantID: p.TenantID, TaskID: taskID, UserID: p.UserID})
		}
		if err != nil {
			return err
		}
		out, err = followState(ctx, qq, p, taskID, res)
		return err
	})
	return out, err
}

const (
	FollowRead = "read"
	FollowOn   = "on"
	FollowOff  = "off"
)

const MaxCandidates = 20

func (s *Service) MentionCandidates(ctx context.Context, taskID uuid.UUID, query string, limit int) ([]Person, error) {
	p, err := principal(ctx)
	if err != nil {
		return nil, err
	}
	query = strings.ToLower(strings.TrimSpace(query))
	limit = min(max(limit, 1), MaxCandidates)
	out := []Person{}
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		t, _, err := requireTaskRead(ctx, qq, p, taskID)
		if err != nil {
			return err
		}
		pool, err := qq.MentionCandidatePool(ctx, q.MentionCandidatePoolParams{TenantID: p.TenantID, TaskID: taskID,
			ProjectID: t.ProjectID, DivisionID: t.DivisionID, Wide: query != "", Q: query})
		if err != nil {
			return err
		}
		ids := make([]uuid.UUID, 0, len(pool))
		for _, c := range pool {
			ids = append(ids, c.ID)
		}
		readers, err := readersAmong(ctx, qq, p.TenantID, t, ids)
		if err != nil {
			return err
		}
		ok := make(map[uuid.UUID]bool, len(readers))
		for _, id := range readers {
			ok[id] = true
		}
		for _, c := range pool {
			if ok[c.ID] && len(out) < limit {
				out = append(out, Person{ID: c.ID, Name: c.DisplayName, TenantRole: c.TenantRole.String})
			}
		}
		return nil
	})
	return out, err
}

const (
	AuditFollowerAdd    = "task.follower_add"
	AuditFollowerRemove = "task.follower_remove"
	followAdded         = "added"
)

type Follower struct {
	Person
	Reason  string
	AddedBy *uuid.UUID
}

type FollowerList struct {
	Items     []Follower
	CanManage bool
}

func canManageFollowers(p authz.Principal, res authz.Resource) bool {
	return authz.Decide(p, authz.ActionTaskFollowers, res).Allowed()
}

func (s *Service) Followers(ctx context.Context, taskID uuid.UUID) (FollowerList, error) {
	p, err := principal(ctx)
	if err != nil {
		return FollowerList{}, err
	}
	var out FollowerList
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		t, res, err := requireTaskRead(ctx, qq, p, taskID)
		if err != nil {
			return err
		}
		out, err = listFollowers(ctx, qq, p, t)
		out.CanManage = canManageFollowers(p, res)
		return err
	})
	return out, err
}

func listFollowers(ctx context.Context, qq *q.Queries, p authz.Principal, t taskRef) (FollowerList, error) {
	rows, err := qq.ListTaskFollowers(ctx, q.ListTaskFollowersParams{TenantID: p.TenantID, TaskID: t.ID})
	if err != nil {
		return FollowerList{}, err
	}
	ids := make([]uuid.UUID, 0, len(rows))
	for _, r := range rows {
		ids = append(ids, r.UserID)
	}
	readers, err := readersAmong(ctx, qq, p.TenantID, t, ids)
	if err != nil {
		return FollowerList{}, err
	}
	out := FollowerList{Items: make([]Follower, 0, len(readers))}
	for _, r := range rows {
		if slices.Contains(readers, r.UserID) {
			out.Items = append(out.Items, Follower{Person: Person{ID: r.UserID, Name: r.DisplayName, TenantRole: r.TenantRole.String},
				Reason: r.Reason, AddedBy: r.AddedBy})
		}
	}
	return out, nil
}

func followerDenied() error {
	v := &apperr.ValidationError{}
	v.Add("user_id", "not_allowed", "Only people who can open this task can follow it.")
	return v
}

func (s *Service) SetFollower(ctx context.Context, taskID, userID uuid.UUID, on bool) (FollowerList, error) {
	p, err := principal(ctx)
	if err != nil {
		return FollowerList{}, err
	}
	var out FollowerList
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		t, res, err := requireTaskRead(ctx, qq, p, taskID)
		if err != nil {
			return err
		}
		if err := authz.Require(ctx, authz.ActionTaskFollowers, res); err != nil {
			return err
		}
		before, err := qq.GetTaskFollower(ctx, q.GetTaskFollowerParams{TenantID: p.TenantID, TaskID: taskID, UserID: userID})
		missing := errors.Is(err, pgx.ErrNoRows)
		if err != nil && !missing {
			return err
		}
		following := !missing && !before.MutedAt.Valid
		changed := false
		if on {
			readers, err := readersAmong(ctx, qq, p.TenantID, t, []uuid.UUID{userID})
			if err != nil {
				return err
			}
			if len(readers) != 1 {
				return followerDenied()
			}
			if !following || (before.Reason != followManual && before.Reason != followAdded) {
				if err := qq.AddTaskFollower(ctx, q.AddTaskFollowerParams{TenantID: p.TenantID, TaskID: taskID, UserID: userID,
					AddedBy: &p.UserID}); err != nil {
					return err
				}
				changed = true
			}
		} else if following {
			if _, err := qq.RemoveTaskFollower(ctx, q.RemoveTaskFollowerParams{TenantID: p.TenantID, TaskID: taskID, UserID: userID}); err != nil {
				return err
			}
			changed = true
		}
		if changed {
			action, fields := AuditFollowerRemove, audit.Fields{"user_id": userID.String()}
			ev := audit.Event{Action: action, EntityType: audit.EntityTask, EntityID: taskID, Before: fields}
			if on {
				ev = audit.Event{Action: AuditFollowerAdd, EntityType: audit.EntityTask, EntityID: taskID, After: fields}
			}
			if err := audit.Record(ctx, tx, ev); err != nil {
				return err
			}
		}
		out, err = listFollowers(ctx, qq, p, t)
		out.CanManage = true
		return err
	})
	return out, err
}
