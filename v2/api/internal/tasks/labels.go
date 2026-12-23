package tasks

import (
	"context"
	"errors"
	"slices"
	"strings"
	"time"
	"unicode/utf8"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
)

const (
	MaxDivisionLabels = 30
	MaxTaskLabels     = 10
	MaxLabelName      = 40

	CodeLabelLimit     = "label_limit_reached"
	CodeLabelNameTaken = "label_name_taken"
	CodeLabelFilterCap = "label_filter_too_broad"
)

var LabelColors = []string{"gray", "blue", "green", "yellow", "orange", "red"}

var (
	errLabelLimit = apperr.New(apperr.ErrConflict, CodeLabelLimit,
		"This division already has the maximum number of labels.")
	errLabelNameTaken = ruleErr(apperr.ErrConflict, CodeLabelNameTaken, "name",
		"Another label in this division has this name.")
	errTaskLabelLimit = ruleErr(apperr.ErrValidation, "too_many", "label_ids",
		"A task has at most 10 labels.")
	errLabelOtherDivision = ruleErr(apperr.ErrValidation, "not_allowed", "label_ids",
		"Labels must belong to the division of the task.")
	errLabelFilterCap = apperr.New(apperr.ErrValidation, CodeLabelFilterCap,
		"This label is on too many tasks to filter this list. Use the board or add a search.")
)

type Label struct {
	ID         uuid.UUID
	DivisionID uuid.UUID
	Name       string
	Color      string
	Version    int32
	CreatedAt  time.Time
	UpdatedAt  time.Time
}

type LabelInput struct {
	Name  *string
	Color *string
}

func labelFrom(id, division uuid.UUID, name, color string, version int32, created, updated time.Time) Label {
	return Label{ID: id, DivisionID: division, Name: name, Color: color, Version: version,
		CreatedAt: created.UTC(), UpdatedAt: updated.UTC()}
}

func normalizeLabel(in LabelInput, create bool) (string, string, error) {
	v := &apperr.ValidationError{}
	name, color := "", ""
	if in.Name != nil {
		name = strings.TrimSpace(*in.Name)
		switch n := utf8.RuneCountInString(name); {
		case n < 1:
			v.Add("name", "required", "Name is required.")
		case n > MaxLabelName:
			v.Add("name", "too_long", "Use at most 40 characters.")
		}
	} else if create {
		v.Add("name", "required", "Name is required.")
	}
	if in.Color != nil {
		color = *in.Color
		if !slices.Contains(LabelColors, color) {
			v.Add("color", "not_allowed", "Pick one of the label colors.")
		}
	} else if create {
		v.Add("color", "required", "Color is required.")
	}
	if err := v.OrNil(); err != nil {
		return "", "", err
	}
	return name, color, nil
}

func labelAudit(l Label) audit.Fields {
	return audit.Fields{"label_id": l.ID.String(), "name": l.Name, "color": l.Color, "version": l.Version}
}

func (s *Service) ListLabels(ctx context.Context, divisionID uuid.UUID) ([]Label, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return nil, err
	}
	if err := authz.Require(ctx, authz.ActionDivisionRead, authz.Resource{DivisionID: divisionID}); err != nil {
		return nil, err
	}
	var out []Label
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := liveDivision(ctx, qq, p.TenantID, divisionID); err != nil {
			return err
		}
		rows, err := qq.ListDivisionLabels(ctx, q.ListDivisionLabelsParams{TenantID: p.TenantID, DivisionID: divisionID})
		if err != nil {
			return err
		}
		out = make([]Label, 0, len(rows))
		for _, r := range rows {
			out = append(out, labelFrom(r.ID, r.DivisionID, r.Name, r.Color, r.Version, r.CreatedAt.Time, r.UpdatedAt.Time))
		}
		return nil
	})
	return out, err
}

func (s *Service) CreateLabel(ctx context.Context, divisionID uuid.UUID, in LabelInput) (Label, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Label{}, err
	}
	if err := authz.Require(ctx, authz.ActionLabelWrite, authz.Resource{DivisionID: divisionID}); err != nil {
		return Label{}, err
	}
	name, color, err := normalizeLabel(in, true)
	if err != nil {
		return Label{}, err
	}
	var out Label
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := liveDivision(ctx, qq, p.TenantID, divisionID); err != nil {
			return err
		}
		if err := qq.LockDivisionLabels(ctx, q.LockDivisionLabelsParams{TenantID: p.TenantID, DivisionID: divisionID}); err != nil {
			return err
		}
		n, err := qq.CountDivisionLabels(ctx, q.CountDivisionLabelsParams{TenantID: p.TenantID, DivisionID: divisionID})
		if err != nil {
			return err
		}
		if n >= MaxDivisionLabels {
			return errLabelLimit
		}
		taken, err := qq.DivisionLabelNameTaken(ctx, q.DivisionLabelNameTakenParams{TenantID: p.TenantID, DivisionID: divisionID,
			Name: name, ExcludeID: uuid.Nil()})
		if err != nil {
			return err
		}
		if taken {
			return errLabelNameTaken
		}
		r, err := qq.CreateLabel(ctx, q.CreateLabelParams{TenantID: p.TenantID, DivisionID: divisionID, Name: name, Color: color,
			CreatedBy: p.UserID})
		if err != nil {
			return err
		}
		out = labelFrom(r.ID, r.DivisionID, r.Name, r.Color, r.Version, r.CreatedAt.Time, r.UpdatedAt.Time)
		return audit.Record(ctx, tx, audit.Event{Action: "label.create", EntityType: audit.EntityDivision, EntityID: out.DivisionID,
			After: labelAudit(out)})
	})
	return out, err
}

func (s *Service) lockLabel(ctx context.Context, qq *q.Queries, tenantID, id uuid.UUID) (Label, error) {
	r, err := qq.LockLabel(ctx, q.LockLabelParams{TenantID: tenantID, ID: id})
	if err != nil {
		return Label{}, notFoundIfNoRows(err)
	}
	l := labelFrom(r.ID, r.DivisionID, r.Name, r.Color, r.Version, r.CreatedAt.Time, r.UpdatedAt.Time)
	if err := authz.Require(ctx, authz.ActionDivisionRead, authz.Resource{DivisionID: l.DivisionID}); err != nil {
		return Label{}, apperr.ErrNotFound
	}
	if err := authz.Require(ctx, authz.ActionLabelWrite, authz.Resource{DivisionID: l.DivisionID}); err != nil {
		return Label{}, err
	}
	return l, nil
}

func (s *Service) UpdateLabel(ctx context.Context, id uuid.UUID, version int32, in LabelInput) (Label, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Label{}, err
	}
	name, color, err := normalizeLabel(in, false)
	if err != nil {
		return Label{}, err
	}
	var out Label
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		cur, err := s.lockLabel(ctx, qq, p.TenantID, id)
		if err != nil {
			return err
		}
		if cur.Version != version {
			return ErrVersionMismatch
		}
		if in.Name == nil {
			name = cur.Name
		}
		if in.Color == nil {
			color = cur.Color
		}
		if name != cur.Name {
			taken, err := qq.DivisionLabelNameTaken(ctx, q.DivisionLabelNameTakenParams{TenantID: p.TenantID,
				DivisionID: cur.DivisionID, Name: name, ExcludeID: id})
			if err != nil {
				return err
			}
			if taken {
				return errLabelNameTaken
			}
		}
		r, err := qq.UpdateLabel(ctx, q.UpdateLabelParams{TenantID: p.TenantID, ID: id, Version: version, Name: name, Color: color})
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrVersionMismatch
			}
			return err
		}
		out = labelFrom(r.ID, r.DivisionID, r.Name, r.Color, r.Version, r.CreatedAt.Time, r.UpdatedAt.Time)
		return audit.Record(ctx, tx, audit.Event{Action: "label.update", EntityType: audit.EntityDivision, EntityID: cur.DivisionID,
			Before: labelAudit(cur), After: labelAudit(out)})
	})
	return out, err
}

func (s *Service) DeleteLabel(ctx context.Context, id uuid.UUID) error {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return err
	}
	return s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		cur, err := s.lockLabel(ctx, qq, p.TenantID, id)
		if err != nil {
			return err
		}
		n, err := qq.CountLabelTasks(ctx, q.CountLabelTasksParams{TenantID: p.TenantID, LabelID: id})
		if err != nil {
			return err
		}
		if _, err := qq.DeleteLabel(ctx, q.DeleteLabelParams{TenantID: p.TenantID, ID: id}); err != nil {
			return err
		}
		before := labelAudit(cur)
		before["task_count"] = n
		return audit.Record(ctx, tx, audit.Event{Action: "label.delete", EntityType: audit.EntityDivision, EntityID: cur.DivisionID, Before: before})
	})
}

func (s *Service) SetTaskLabels(ctx context.Context, taskID uuid.UUID, labelIDs []uuid.UUID) (Task, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Task{}, err
	}
	want := make([]uuid.UUID, 0, len(labelIDs))
	for _, id := range labelIDs {
		if !slices.Contains(want, id) {
			want = append(want, id)
		}
	}
	if len(want) > MaxTaskLabels {
		return Task{}, errTaskLabelLimit
	}
	var t Task
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		cur, err := qq.TaskMoveLock(ctx, q.TaskMoveLockParams{TenantID: p.TenantID, ID: taskID})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if err := authz.Require(ctx, authz.ActionTaskRead, authz.Resource{DivisionID: cur.DivisionID}); err != nil {
			return apperr.ErrNotFound
		}
		pics, err := qq.TaskAssigneeIDs(ctx, q.TaskAssigneeIDsParams{TenantID: p.TenantID, ID: taskID})
		if err != nil {
			return err
		}
		team := p.MemberOf(cur.DivisionID)
		if cur.ProjectID != nil {
			if team, err = qq.TaskCallerInProject(ctx, q.TaskCallerInProjectParams{TenantID: p.TenantID,
				ProjectID: *cur.ProjectID, UserID: p.UserID}); err != nil {
				return err
			}
		}
		if err := authz.Require(ctx, authz.ActionTaskSetLabels, authz.Resource{DivisionID: cur.DivisionID,
			IsCreator: cur.CreatedBy == p.UserID, IsAssignee: slices.Contains(pics, p.UserID), IsTeamMember: team}); err != nil {
			return err
		}
		if err := requireProjectOpen(ctx, qq, p.TenantID, cur.ProjectID); err != nil {
			return err
		}
		if len(want) > 0 {
			rows, err := qq.LabelsByIDs(ctx, q.LabelsByIDsParams{TenantID: p.TenantID, Ids: want})
			if err != nil {
				return err
			}
			if len(rows) != len(want) {
				return errLabelOtherDivision
			}
			for _, r := range rows {
				if r.DivisionID != cur.DivisionID {
					return errLabelOtherDivision
				}
			}
		}
		before, err := qq.TaskLabelIDs(ctx, q.TaskLabelIDsParams{TenantID: p.TenantID, TaskID: taskID})
		if err != nil {
			return err
		}
		if err := qq.DeleteTaskLabels(ctx, q.DeleteTaskLabelsParams{TenantID: p.TenantID, TaskID: taskID, KeepIds: want}); err != nil {
			return err
		}
		if err := qq.AddTaskLabels(ctx, q.AddTaskLabelsParams{TenantID: p.TenantID, TaskID: taskID, LabelIds: want,
			CreatedBy: p.UserID}); err != nil {
			return err
		}
		after := slices.Clone(want)
		slices.SortFunc(after, func(a, b uuid.UUID) int { return strings.Compare(a.String(), b.String()) })
		if !slices.Equal(before, after) {
			if err := audit.Record(ctx, tx, audit.Event{Action: "task.labels", EntityType: audit.EntityTask, EntityID: taskID,
				Before: audit.Fields{"label_ids": idStrs(before)}, After: audit.Fields{"label_ids": idStrs(after)}}); err != nil {
				return err
			}
		}
		t, err = s.loadDetail(ctx, qq, p.TenantID, taskID)
		return err
	})
	return t, err
}

func attachLabels(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, ids []uuid.UUID, ts []Task) error {
	rows, err := qq.LabelsForTasks(ctx, q.LabelsForTasksParams{TenantID: tenantID, TaskIds: ids})
	if err != nil {
		return err
	}
	by := make(map[uuid.UUID][]Label, len(ts))
	for _, r := range rows {
		by[r.TaskID] = append(by[r.TaskID], Label{ID: r.ID, Name: r.Name, Color: r.Color})
	}
	for i := range ts {
		ts[i].Labels = by[ts[i].ID]
		if ts[i].Labels == nil {
			ts[i].Labels = []Label{}
		}
	}
	return nil
}

func labelCandidates(ctx context.Context, qq *q.Queries, tenantID, labelID uuid.UUID, ts titleSearch) (titleSearch, error) {
	ids, err := qq.TaskIDsWithLabel(ctx, q.TaskIDsWithLabelParams{TenantID: tenantID, LabelID: labelID, Cap: SearchCandidateCap + 1})
	if err != nil {
		return ts, err
	}
	if len(ids) > SearchCandidateCap {
		return ts, errLabelFilterCap
	}
	return narrowCandidates(ctx, qq, tenantID, ids, ts)
}

func followedCandidates(ctx context.Context, qq *q.Queries, tenantID, divisionID, userID uuid.UUID, ts titleSearch) (titleSearch, error) {
	ids, err := qq.FollowedTaskIDsInDivision(ctx, q.FollowedTaskIDsInDivisionParams{TenantID: tenantID, UserID: userID,
		DivisionID: divisionID, Cap: SearchCandidateCap + 1})
	if err != nil || len(ids) > SearchCandidateCap {
		return ts, err
	}
	return narrowCandidates(ctx, qq, tenantID, ids, ts)
}

func narrowCandidates(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, ids []uuid.UUID, ts titleSearch) (titleSearch, error) {
	var err error
	switch {
	case ts.byIDs:
		in := make(map[uuid.UUID]struct{}, len(ts.ids))
		for _, id := range ts.ids {
			in[id] = struct{}{}
		}
		keep := make([]uuid.UUID, 0, len(ids))
		for _, id := range ids {
			if _, ok := in[id]; ok {
				keep = append(keep, id)
			}
		}
		ids = keep
	case ts.text:
		if ids, err = qq.TaskIDsMatchingText(ctx, q.TaskIDsMatchingTextParams{TenantID: tenantID, Ids: ids, Q: ts.q}); err != nil {
			return ts, err
		}
	}
	if ids == nil {
		ids = []uuid.UUID{}
	}
	return titleSearch{q: ts.q, byIDs: true, ids: ids}, nil
}
