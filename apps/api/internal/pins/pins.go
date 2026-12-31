package pins

import (
	"context"
	"errors"
	"maps"
	"slices"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/collab"
	"github.com/palemo/palemo/api/internal/knowledgeref"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/tasknum"
)

const (
	ItemTask      = "task"
	ItemProject   = "project"
	ItemKnowledge = "knowledge"

	MaxPerDivision = 100

	deletedTaskPinGrace = 2 * collab.UndoWindow

	CodeSubtaskNotAllowed = "pin_subtask_not_allowed"
	CodeLimitReached      = "pin_limit_reached"
)

type TxRunner func(ctx context.Context, fn func(tx pgx.Tx) error) error

type Service struct {
	InTx TxRunner
}

type TaskRef struct {
	ID     uuid.UUID
	Key    string
	Title  string
	Status string
}

type ProjectRef struct {
	ID     uuid.UUID
	Name   string
	Status string
}

type KnowledgeRef struct {
	ID         uuid.UUID
	Title      string
	Kind       string
	Status     string
	DivisionID uuid.UUID
}

type Pin struct {
	ID        uuid.UUID
	ItemType  string
	ItemID    uuid.UUID
	Position  float64
	CreatedAt time.Time
	Task      *TaskRef
	Project   *ProjectRef
	Knowledge *KnowledgeRef
}

var (
	errSubtask = func() error {
		e := apperr.New(apperr.ErrValidation, CodeSubtaskNotAllowed, "Sub-tasks can’t be pinned.")
		e.Fields = []apperr.FieldError{{Field: "item_id", Code: "not_allowed", Message: "Sub-tasks can’t be pinned."}}
		return e
	}()
	errLimit = apperr.New(apperr.ErrConflict, CodeLimitReached, "You have 100 pins in this division.")
)

type scope struct {
	p          authz.Principal
	divisionID uuid.UUID
}

func scoped(ctx context.Context, divisionID uuid.UUID) (scope, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return scope{}, err
	}
	if _, err := authz.DivisionScope(ctx, divisionID); err != nil {
		return scope{}, err
	}
	return scope{p: p, divisionID: divisionID}, nil
}

func (sc scope) list(ctx context.Context, qq *q.Queries, pinID *uuid.UUID) ([]Pin, int, error) {
	rows, err := qq.ListMyPins(ctx, q.ListMyPinsParams{TenantID: sc.p.TenantID, UserID: sc.p.UserID,
		DivisionID: sc.divisionID, PinID: pinID})
	if err != nil {
		return nil, 0, err
	}
	documents := make([]uuid.UUID, 0, len(rows))
	for _, r := range rows {
		if r.KnowledgeID != nil {
			documents = append(documents, *r.KnowledgeID)
		}
	}
	readable, err := knowledgeref.ReadableIDs(ctx, qq, sc.p, documents)
	if err != nil {
		return nil, 0, err
	}
	out := make([]Pin, 0, len(rows))
	stale := 0
	for _, r := range rows {
		pin, ok := pinFrom(r)
		if !ok || pin.Knowledge != nil && !readable[pin.ItemID] {
			stale++
			continue
		}
		out = append(out, pin)
	}
	return out, stale, nil
}

func pinFrom(r q.ListMyPinsRow) (Pin, bool) {
	pin := Pin{ID: r.ID, ItemType: r.ItemType, ItemID: r.ItemID, Position: r.Position, CreatedAt: r.CreatedAt.Time}
	switch {
	case r.ItemType == ItemTask && r.TaskID != nil:
		pin.Task = &TaskRef{ID: *r.TaskID, Key: tasknum.Key(r.TaskPrefix, r.TaskNumber.Int64),
			Title: r.TaskTitle.String, Status: r.TaskStatus.String}
	case r.ItemType == ItemProject && r.ProjectID != nil:
		pin.Project = &ProjectRef{ID: *r.ProjectID, Name: r.ProjectName.String, Status: r.ProjectStatus.String}
	case r.ItemType == ItemKnowledge && r.KnowledgeID != nil && r.KnowledgeDivisionID != nil:
		pin.Knowledge = &KnowledgeRef{ID: *r.KnowledgeID, Title: r.KnowledgeTitle.String, Kind: r.KnowledgeKind.String,
			Status: r.KnowledgeStatus.String, DivisionID: *r.KnowledgeDivisionID}
	default:
		return Pin{}, false
	}
	return pin, true
}

func (sc scope) one(ctx context.Context, qq *q.Queries, id uuid.UUID) (Pin, error) {
	ps, _, err := sc.list(ctx, qq, &id)
	if err != nil {
		return Pin{}, err
	}
	if len(ps) != 1 {
		return Pin{}, apperr.ErrNotFound
	}
	return ps[0], nil
}

func (sc scope) requireDivision(ctx context.Context, qq *q.Queries) error {
	live, err := qq.RefDivisions(ctx, q.RefDivisionsParams{TenantID: sc.p.TenantID, Ids: []uuid.UUID{sc.divisionID}})
	if err != nil {
		return err
	}
	if len(live) == 0 {
		return apperr.ErrNotFound
	}
	return nil
}

func (sc scope) lock(ctx context.Context, qq *q.Queries) error {
	return qq.LockMyPins(ctx, q.LockMyPinsParams{TenantID: sc.p.TenantID, UserID: sc.p.UserID, DivisionID: sc.divisionID})
}

func (sc scope) positions(ctx context.Context, qq *q.Queries) ([]q.ListMyPinPositionsRow, error) {
	return qq.ListMyPinPositions(ctx, q.ListMyPinPositionsParams{TenantID: sc.p.TenantID, UserID: sc.p.UserID,
		DivisionID: sc.divisionID})
}

func (sc scope) dropStale(ctx context.Context, qq *q.Queries) (int64, error) {
	documents, err := qq.ListMyPinnedKnowledge(ctx, q.ListMyPinnedKnowledgeParams{TenantID: sc.p.TenantID, UserID: sc.p.UserID,
		DivisionID: sc.divisionID})
	if err != nil {
		return 0, err
	}
	found, err := knowledgeref.ReadableIDs(ctx, qq, sc.p, documents)
	if err != nil {
		return 0, err
	}
	readable := slices.AppendSeq([]uuid.UUID{}, maps.Keys(found))
	return qq.DeleteStaleMyPins(ctx, q.DeleteStaleMyPinsParams{TenantID: sc.p.TenantID, UserID: sc.p.UserID,
		DivisionID: sc.divisionID, ReadableKnowledge: readable, DeletedAfter: pgtype.Timestamptz{Time: time.Now().Add(-deletedTaskPinGrace), Valid: true}})
}

func (s *Service) List(ctx context.Context, divisionID uuid.UUID) ([]Pin, error) {
	sc, err := scoped(ctx, divisionID)
	if err != nil {
		return nil, err
	}
	var out []Pin
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := sc.requireDivision(ctx, qq); err != nil {
			return err
		}
		ps, stale, err := sc.list(ctx, qq, nil)
		if err != nil {
			return err
		}
		if stale > 0 {
			if _, err := sc.dropStale(ctx, qq); err != nil {
				return err
			}
		}
		out = ps[:min(len(ps), MaxPerDivision)]
		return nil
	})
	return out, err
}

func (sc scope) requireItem(ctx context.Context, qq *q.Queries, itemType string, itemID uuid.UUID) error {
	switch itemType {
	case ItemTask:
		r, err := qq.PinTaskTarget(ctx, q.PinTaskTargetParams{TenantID: sc.p.TenantID, ID: itemID})
		if errors.Is(err, pgx.ErrNoRows) {
			return apperr.ErrNotFound
		}
		if err != nil {
			return err
		}
		if r.DivisionID != sc.divisionID {
			return apperr.ErrNotFound
		}
		if err := authz.Require(ctx, authz.ActionTaskRead, authz.Resource{DivisionID: r.DivisionID}); err != nil {
			return err
		}
		if r.ParentTaskID != nil {
			return errSubtask
		}
		return nil
	case ItemProject:
		d, err := qq.PinProjectTarget(ctx, q.PinProjectTargetParams{TenantID: sc.p.TenantID, ID: itemID})
		if errors.Is(err, pgx.ErrNoRows) {
			return apperr.ErrNotFound
		}
		if err != nil {
			return err
		}
		if d != sc.divisionID {
			return apperr.ErrNotFound
		}
		return authz.Require(ctx, authz.ActionProjectRead, authz.Resource{DivisionID: d})
	case ItemKnowledge:
		_, err := knowledgeref.Readable(ctx, qq, sc.p, itemID)
		return err
	}
	return apperr.ErrNotFound
}

func (s *Service) Create(ctx context.Context, divisionID uuid.UUID, itemType string, itemID uuid.UUID) (Pin, bool, error) {
	sc, err := scoped(ctx, divisionID)
	if err != nil {
		return Pin{}, false, err
	}
	var out Pin
	created := false
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := sc.requireDivision(ctx, qq); err != nil {
			return err
		}
		if err := sc.requireItem(ctx, qq, itemType, itemID); err != nil {
			return err
		}
		if err := sc.lock(ctx, qq); err != nil {
			return err
		}
		existing, err := qq.GetMyPinByItem(ctx, q.GetMyPinByItemParams{TenantID: sc.p.TenantID, UserID: sc.p.UserID,
			ItemType: itemType, ItemID: itemID})
		switch {
		case err == nil && existing.DivisionID == sc.divisionID:
			out, err = sc.one(ctx, qq, existing.ID)
			return err
		case err == nil:
			if _, err := qq.DeleteMyPin(ctx, q.DeleteMyPinParams{TenantID: sc.p.TenantID, ID: existing.ID,
				UserID: sc.p.UserID, DivisionID: existing.DivisionID}); err != nil {
				return err
			}
		case !errors.Is(err, pgx.ErrNoRows):
			return err
		}
		pos, err := sc.positions(ctx, qq)
		if err != nil {
			return err
		}
		if len(pos) >= MaxPerDivision {
			n, err := sc.dropStale(ctx, qq)
			if err != nil {
				return err
			}
			if n > 0 {
				if pos, err = sc.positions(ctx, qq); err != nil {
					return err
				}
			}
			if len(pos) >= MaxPerDivision {
				return errLimit
			}
		}
		position := 1.0
		if len(pos) > 0 {
			position = pos[len(pos)-1].Position + 1
		}
		id, err := qq.InsertMyPin(ctx, q.InsertMyPinParams{TenantID: sc.p.TenantID, DivisionID: sc.divisionID,
			UserID: sc.p.UserID, ItemType: itemType, ItemID: itemID, Position: position})
		if err != nil {
			return err
		}
		created = true
		out, err = sc.one(ctx, qq, id)
		return err
	})
	return out, created, err
}

type MoveInput struct {
	PinID    uuid.UUID
	AfterID  *uuid.UUID
	BeforeID *uuid.UUID
}

func fieldErr(field, code, msg string) error {
	v := &apperr.ValidationError{}
	v.Add(field, code, msg)
	return v
}

func neighbourNotFound(field string) error {
	return fieldErr(field, "not_found", "The referenced item does not exist.")
}

type placement struct {
	order []uuid.UUID
	at    int
}

func place(rows []q.ListMyPinPositionsRow, in MoveInput) (float64, placement, bool, error) {
	cur := slices.IndexFunc(rows, func(r q.ListMyPinPositionsRow) bool { return r.ID == in.PinID })
	if cur < 0 {
		return 0, placement{}, false, apperr.ErrNotFound
	}
	if in.AfterID == nil && in.BeforeID == nil {
		return 0, placement{}, false, fieldErr("after_id", "required", "Required.")
	}
	current := rows[cur].Position
	others := slices.Delete(slices.Clone(rows), cur, cur+1)
	find := func(id *uuid.UUID, field string) (int, error) {
		if *id == in.PinID {
			return -1, neighbourNotFound(field)
		}
		i := slices.IndexFunc(others, func(r q.ListMyPinPositionsRow) bool { return r.ID == *id })
		if i < 0 {
			return -1, neighbourNotFound(field)
		}
		return i, nil
	}
	var at int
	if in.AfterID != nil {
		a, err := find(in.AfterID, "after_id")
		if err != nil {
			return 0, placement{}, false, err
		}
		if in.BeforeID != nil {
			b, err := find(in.BeforeID, "before_id")
			if err != nil {
				return 0, placement{}, false, err
			}
			if b <= a {
				return 0, placement{}, false, neighbourNotFound("before_id")
			}
		}
		at = a + 1
	} else {
		b, err := find(in.BeforeID, "before_id")
		if err != nil {
			return 0, placement{}, false, err
		}
		at = b
	}
	ids := make([]uuid.UUID, 0, len(rows))
	for _, r := range others {
		ids = append(ids, r.ID)
	}
	ids = slices.Insert(ids, at, in.PinID)
	pl := placement{order: ids, at: at}
	hasLower, hasUpper := at > 0, at < len(others)
	var lower, upper float64
	if hasLower {
		lower = others[at-1].Position
	}
	if hasUpper {
		upper = others[at].Position
	}
	if (!hasLower || current > lower) && (!hasUpper || current < upper) {
		return current, pl, true, nil
	}
	var next float64
	switch {
	case hasLower && hasUpper:
		next = lower + (upper-lower)/2
		if !(next > lower && next < upper) {
			return 0, pl, false, nil
		}
	case hasLower:
		next = lower + 1
	case hasUpper:
		next = upper - 1
	default:
		return current, pl, true, nil
	}
	return next, pl, true, nil
}

func (s *Service) Move(ctx context.Context, divisionID uuid.UUID, in MoveInput) (Pin, error) {
	sc, err := scoped(ctx, divisionID)
	if err != nil {
		return Pin{}, err
	}
	var out Pin
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := sc.requireDivision(ctx, qq); err != nil {
			return err
		}
		if err := sc.lock(ctx, qq); err != nil {
			return err
		}
		rows, err := sc.positions(ctx, qq)
		if err != nil {
			return err
		}
		current := slices.IndexFunc(rows, func(r q.ListMyPinPositionsRow) bool { return r.ID == in.PinID })
		next, pl, fits, err := place(rows, in)
		if err != nil {
			return err
		}
		set := q.SetMyPinPositionsParams{TenantID: sc.p.TenantID, UserID: sc.p.UserID, DivisionID: sc.divisionID}
		switch {
		case !fits:
			set.Ids = pl.order
			set.Positions = make([]float64, len(pl.order))
			for i := range pl.order {
				set.Positions[i] = float64(i + 1)
			}
		case next != rows[current].Position:
			set.Ids = []uuid.UUID{in.PinID}
			set.Positions = []float64{next}
		}
		if len(set.Ids) > 0 {
			if _, err := qq.SetMyPinPositions(ctx, set); err != nil {
				return err
			}
		}
		out, err = sc.one(ctx, qq, in.PinID)
		return err
	})
	return out, err
}

func (s *Service) Delete(ctx context.Context, divisionID, pinID uuid.UUID) error {
	sc, err := scoped(ctx, divisionID)
	if err != nil {
		return err
	}
	return s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := sc.requireDivision(ctx, qq); err != nil {
			return err
		}
		n, err := qq.DeleteMyPin(ctx, q.DeleteMyPinParams{TenantID: sc.p.TenantID, ID: pinID,
			UserID: sc.p.UserID, DivisionID: sc.divisionID})
		if err != nil {
			return err
		}
		if n == 0 {
			return apperr.ErrNotFound
		}
		return nil
	})
}
