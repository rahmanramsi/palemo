package timetracking

import (
	"context"
	"errors"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
)

// Problem codes (documented in openapi.yaml Conflict/Forbidden responses).
const (
	CodeTimerAlreadyRunning = "timer_already_running"
	CodeTimerNotRunning     = "timer_not_running"
	CodeTaskClosed          = "task_closed"
	CodeProjectClosed       = "project_closed"
)

// MaxDuration is the auto-close limit (DB CHECK time_entries_range_check).
const MaxDuration = 12 * time.Hour

// activeIndex is the unique partial index "one running timer per user".
const activeIndex = "time_entries_one_active_uidx"

var (
	errAlreadyRunning = apperr.New(apperr.ErrConflict, CodeTimerAlreadyRunning,
		"A timer is already running. Stop it before starting another.")
	errNotRunning = apperr.New(apperr.ErrConflict, CodeTimerNotRunning,
		"No timer is running.")
	errTaskClosed = apperr.New(apperr.ErrConflict, CodeTaskClosed,
		"The task is done or rejected; time can no longer be tracked on it.")
	errProjectClosed = apperr.New(apperr.ErrConflict, CodeProjectClosed,
		"The project is completed or cancelled.")
)

// TxRunner runs fn in the caller's tenant transaction (handlers.Deps.InTx).
type TxRunner func(ctx context.Context, fn func(tx pgx.Tx) error) error

// Service implements the timer use cases. Tenant and user come only from the
// session principal; all times come from the database clock (now()).
type Service struct {
	InTx TxRunner
}

// Entry is one time entry with its task title.
type Entry struct {
	ID         uuid.UUID
	UserID     uuid.UUID
	TaskID     uuid.UUID
	TaskTitle  string
	StartedAt  time.Time
	EndedAt    *time.Time
	AutoClosed bool
	CreatedAt  time.Time
}

// DurationSeconds is ended_at − started_at (server timestamps), nil while running.
func (e Entry) DurationSeconds() *int32 {
	if e.EndedAt == nil {
		return nil
	}
	d := min(max(e.EndedAt.Sub(e.StartedAt), 0), MaxDuration)
	s := int32(d / time.Second) //nolint:gosec // bounded by MaxDuration
	return &s
}

// entryRow is the common column list of every entry read.
type entryRow = q.TimeListMineRow

func ts(t pgtype.Timestamptz) time.Time { return t.Time.UTC() }

func tsPtr(t pgtype.Timestamptz) *time.Time {
	if !t.Valid {
		return nil
	}
	u := t.Time.UTC()
	return &u
}

func entryFrom(r entryRow) Entry {
	return Entry{ID: r.ID, UserID: r.UserID, TaskID: r.TaskID, TaskTitle: r.TaskTitle, StartedAt: ts(r.StartedAt),
		EndedAt: tsPtr(r.EndedAt), AutoClosed: r.AutoClosed, CreatedAt: ts(r.CreatedAt)}
}

func isActiveConflict(err error) bool {
	pgErr, ok := errors.AsType[*pgconn.PgError](err)
	return ok && pgErr.Code == "23505" && pgErr.ConstraintName == activeIndex
}

func durField(e Entry) any {
	if d := e.DurationSeconds(); d != nil {
		return *d
	}
	return nil
}

// autoClose lazily closes the caller's running entry when it is 12 h old
// or older (ended_at = started_at + 12h, auto_closed), audited as a system
// action in the same transaction. It returns the closed entry or nil.
func autoClose(ctx context.Context, tx pgx.Tx, qq *q.Queries, p authz.Principal) (*Entry, error) {
	r, err := qq.TimeAutoCloseStale(ctx, q.TimeAutoCloseStaleParams{TenantID: p.TenantID, UserID: p.UserID})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	e := entryFrom(entryRow(r))
	err = audit.Record(ctx, tx, audit.Event{Action: "time_entry.auto_close", EntityType: audit.EntityTimeEntry, EntityID: e.ID, System: true,
		Before: audit.Fields{"ended_at": nil, "auto_closed": false},
		After:  audit.Fields{"ended_at": e.EndedAt.Format(time.RFC3339Nano), "auto_closed": true, "duration_seconds": durField(e)}})
	if err != nil {
		return nil, err
	}
	return &e, nil
}

// Active returns the caller's running entry (nil when none) and the DB clock
// at read time (nil when there is no entry).
func (s *Service) Active(ctx context.Context) (*Entry, *time.Time, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return nil, nil, err
	}
	if err := authz.Require(ctx, authz.ActionTimeSelf, authz.Resource{}); err != nil {
		return nil, nil, err
	}
	var (
		out *Entry
		now *time.Time
	)
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if _, err := autoClose(ctx, tx, qq, p); err != nil {
			return err
		}
		r, err := qq.TimeGetActive(ctx, q.TimeGetActiveParams{TenantID: p.TenantID, UserID: p.UserID})
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		e := Entry{ID: r.ID, UserID: r.UserID, TaskID: r.TaskID, TaskTitle: r.TaskTitle, StartedAt: ts(r.StartedAt),
			EndedAt: tsPtr(r.EndedAt), AutoClosed: r.AutoClosed, CreatedAt: ts(r.CreatedAt)}
		out, now = &e, tsPtr(r.ServerTime)
		return nil
	})
	return out, now, err
}

// Start starts the caller's timer on a task (J-S3). Only the assignee, on a
// task that is not done/rejected and not in a completed/cancelled project.
// A running timer is never stopped silently (409 timer_already_running).
func (s *Service) Start(ctx context.Context, taskID uuid.UUID) (Entry, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Entry{}, err
	}
	var out Entry
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		t, err := qq.TimeTaskForStart(ctx, q.TimeTaskForStartParams{TenantID: p.TenantID, ID: taskID})
		if errors.Is(err, pgx.ErrNoRows) {
			return apperr.ErrNotFound
		}
		if err != nil {
			return err
		}
		// Not readable → 404; readable but not the assignee → 403 timer_not_assignee.
		if err := authz.Require(ctx, authz.ActionTimeStart, authz.Resource{DivisionID: t.DivisionID,
			IsAssignee: t.AssigneeID != nil && *t.AssigneeID == p.UserID}); err != nil {
			return err
		}
		// Same state rule as TaskPermissions.can_track_time (authz.TaskFlags).
		if authz.TaskStatusClosed(t.Status) {
			return errTaskClosed
		}
		if t.ProjectID != nil {
			// Locked re-read: a close racing this start cannot leave a
			// running timer on a closed project.
			ps, err := qq.TimeLockProjectForStart(ctx, q.TimeLockProjectForStartParams{TenantID: p.TenantID, ID: *t.ProjectID})
			if err != nil && !errors.Is(err, pgx.ErrNoRows) {
				return err
			}
			if err == nil && authz.ProjectStatusClosed(ps) {
				return errProjectClosed
			}
		}
		if _, err := autoClose(ctx, tx, qq, p); err != nil {
			return err
		}
		if _, err := qq.TimeGetActive(ctx, q.TimeGetActiveParams{TenantID: p.TenantID, UserID: p.UserID}); err == nil {
			return errAlreadyRunning
		} else if !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		r, err := qq.TimeInsert(ctx, q.TimeInsertParams{TenantID: p.TenantID, UserID: p.UserID, TaskID: taskID})
		if err != nil {
			if isActiveConflict(err) { // concurrent start won the race
				return errAlreadyRunning
			}
			return err
		}
		out = Entry{ID: r.ID, UserID: r.UserID, TaskID: r.TaskID, TaskTitle: t.Title, StartedAt: ts(r.StartedAt),
			EndedAt: tsPtr(r.EndedAt), AutoClosed: r.AutoClosed, CreatedAt: ts(r.CreatedAt)}
		return audit.Record(ctx, tx, audit.Event{Action: "time_entry.start", EntityType: audit.EntityTimeEntry, EntityID: out.ID,
			After: audit.Fields{"task_id": out.TaskID.String(), "started_at": out.StartedAt.Format(time.RFC3339Nano)}})
	})
	return out, err
}

// Stop stops the caller's running timer at the DB clock. A running entry of
// 12 h or more is auto-closed (system) and returned instead.
func (s *Service) Stop(ctx context.Context) (Entry, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Entry{}, err
	}
	if err := authz.Require(ctx, authz.ActionTimeSelf, authz.Resource{}); err != nil {
		return Entry{}, err
	}
	var out Entry
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		closed, err := autoClose(ctx, tx, qq, p)
		if err != nil {
			return err
		}
		if closed != nil {
			out = *closed
			return nil
		}
		r, err := qq.TimeStop(ctx, q.TimeStopParams{TenantID: p.TenantID, UserID: p.UserID})
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotRunning
		}
		if err != nil {
			return err
		}
		out = entryFrom(entryRow(r))
		return audit.Record(ctx, tx, audit.Event{Action: "time_entry.stop", EntityType: audit.EntityTimeEntry, EntityID: out.ID,
			Before: audit.Fields{"ended_at": nil},
			After:  audit.Fields{"ended_at": out.EndedAt.Format(time.RFC3339Nano), "duration_seconds": durField(out)}})
	})
	return out, err
}
