package collab

import (
	"context"
	"errors"
	"slices"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/riverqueue/river"

	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/db"
	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/platform/jobs"
	"github.com/palemo/palemo/api/internal/platform/pagination"
	"github.com/palemo/palemo/api/internal/platform/tz"
	"github.com/palemo/palemo/api/internal/tasknum"
)

const (
	SnoozeOneHour    = "one_hour"
	SnoozeThreeHours = "three_hours"
	SnoozeOneDay     = "one_day"
	SnoozeThreeDays  = "three_days"
	SnoozeOneWeek    = "one_week"
	SnoozeMaxDays    = 366
	KindSnoozeRemind = "snooze_reminder"
	snoozeMorning    = 9
	snoozeNightFrom  = 22
	snoozeNightTo    = 6
	snoozeWakeBatch  = 200
	snoozeWakeRounds = 50
	snoozeWakeEvery  = time.Minute
)

func SnoozePreset(p string) bool {
	switch p {
	case SnoozeOneHour, SnoozeThreeHours, SnoozeOneDay, SnoozeThreeDays, SnoozeOneWeek:
		return true
	}
	return false
}

type SnoozeRequest struct {
	Preset string
	Until  *time.Time
}

type Snooze struct {
	TaskID      uuid.UUID
	Task        NotificationTask
	Until       time.Time
	CreatedAt   time.Time
	Reminder    bool
	Latest      *Notification
	UnreadCount int32
	TotalCount  int32
}

type SnoozeResult struct {
	Snooze        Snooze
	Created       bool
	PreviousUntil *time.Time
}

func SnoozeUntil(now time.Time, loc *time.Location, r SnoozeRequest) (time.Time, error) {
	v := &apperr.ValidationError{}
	switch {
	case r.Preset == "" && r.Until == nil:
		v.Add("preset", "required", "Choose when the task returns.")
		return time.Time{}, v
	case r.Preset != "" && r.Until != nil:
		v.Add("until", "not_allowed", "Send either preset or until.")
		return time.Time{}, v
	case r.Until != nil:
		u := r.Until.UTC().Truncate(time.Minute)
		if !u.After(now) || u.After(now.AddDate(0, 0, SnoozeMaxDays)) {
			v.Add("until", "out_of_range", "Pick a time in the future, at most 366 days ahead.")
			return time.Time{}, v
		}
		return u, nil
	}
	local := now.In(loc).Truncate(time.Minute)
	days := 0
	switch r.Preset {
	case SnoozeOneHour:
		return local.Add(time.Hour).UTC(), nil
	case SnoozeThreeHours:
		return local.Add(3 * time.Hour).UTC(), nil
	case SnoozeOneDay:
		days = 1
	case SnoozeThreeDays:
		days = 3
	case SnoozeOneWeek:
		days = 7
	default:
		v.Add("preset", "not_allowed", "Unknown preset.")
		return time.Time{}, v
	}
	y, m, d := local.Date()
	h, mi := local.Hour(), local.Minute()
	switch {
	case h >= snoozeNightFrom:
		days, h, mi = days+1, snoozeMorning, 0
	case h < snoozeNightTo:
		h, mi = snoozeMorning, 0
	}
	return time.Date(y, m, d+days, h, mi, 0, 0, loc).UTC(), nil
}

func lockSnoozes(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, userIDs, taskIDs []uuid.UUID) error {
	if len(userIDs) == 0 || len(taskIDs) == 0 {
		return nil
	}
	users := slices.Clone(userIDs)
	slices.SortFunc(users, func(a, b uuid.UUID) int { return a.Compare(b) })
	tasks := slices.Clone(taskIDs)
	slices.SortFunc(tasks, func(a, b uuid.UUID) int { return a.Compare(b) })
	return qq.LockTaskSnoozes(ctx, q.LockTaskSnoozesParams{TenantID: tenantID, UserIds: users, TaskIds: tasks})
}

func wakesSnooze(kind string) bool { return kind == KindMentioned || kind == KindTaskAssigned }

func holdSnoozes(ctx context.Context, qq *q.Queries, tenantID, taskID uuid.UUID, recipients []uuid.UUID, wake bool) error {
	if err := lockSnoozes(ctx, qq, tenantID, recipients, []uuid.UUID{taskID}); err != nil {
		return err
	}
	if !wake {
		return nil
	}
	if err := qq.CancelSnoozedNotifications(ctx, q.CancelSnoozedNotificationsParams{TenantID: tenantID, UserIds: recipients,
		TaskID: taskID}); err != nil {
		return err
	}
	_, err := qq.DeleteTaskSnoozesForUsers(ctx, q.DeleteTaskSnoozesForUsersParams{TenantID: tenantID, UserIds: recipients, TaskID: taskID})
	return err
}

func tenantZone(ctx context.Context, qq *q.Queries, tenantID uuid.UUID) (*time.Location, error) {
	name, err := qq.GetTenantTimezone(ctx, tenantID)
	if err != nil {
		return nil, err
	}
	return tz.LoadOrDefault(name), nil
}

func snoozedTask(ctx context.Context, qq *q.Queries, p authz.Principal, divisionID, taskID uuid.UUID) (taskRef, error) {
	if err := requireLiveDivision(ctx, qq, p.TenantID, divisionID); err != nil {
		return taskRef{}, err
	}
	t, _, err := requireTaskRead(ctx, qq, p, taskID)
	if err != nil {
		return taskRef{}, err
	}
	if t.DivisionID != divisionID {
		return taskRef{}, apperr.ErrNotFound
	}
	return t, nil
}

func (s *Service) SnoozeTask(ctx context.Context, divisionID, taskID uuid.UUID, r SnoozeRequest, now time.Time) (SnoozeResult, error) {
	p, divisionID, err := inboxScope(ctx, divisionID, authz.ActionMeUpdate)
	if err != nil {
		return SnoozeResult{}, err
	}
	var out SnoozeResult
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		t, err := snoozedTask(ctx, qq, p, divisionID, taskID)
		if err != nil {
			return err
		}
		loc, err := tenantZone(ctx, qq, p.TenantID)
		if err != nil {
			return err
		}
		until, err := SnoozeUntil(now, loc, r)
		if err != nil {
			return err
		}
		if err := lockSnoozes(ctx, qq, p.TenantID, []uuid.UUID{p.UserID}, []uuid.UUID{t.ID}); err != nil {
			return err
		}
		cur, err := qq.GetTaskSnoozeForUpdate(ctx, q.GetTaskSnoozeForUpdateParams{TenantID: p.TenantID, UserID: p.UserID, TaskID: t.ID})
		switch {
		case errors.Is(err, pgx.ErrNoRows):
			if _, err := qq.InsertTaskSnooze(ctx, q.InsertTaskSnoozeParams{TenantID: p.TenantID, DivisionID: t.DivisionID,
				UserID: p.UserID, TaskID: t.ID, Until: tsAt(until)}); err != nil {
				return err
			}
			if err := qq.SnoozeTaskNotifications(ctx, q.SnoozeTaskNotificationsParams{TenantID: p.TenantID, UserID: p.UserID,
				TaskID: t.ID, Until: tsAt(until)}); err != nil {
				return err
			}
			out.Created = true
		case err != nil:
			return err
		default:
			prev := cur.Until.Time.UTC()
			out.PreviousUntil = &prev
			if err := qq.UpdateTaskSnoozeUntil(ctx, q.UpdateTaskSnoozeUntilParams{TenantID: p.TenantID, UserID: p.UserID,
				TaskID: t.ID, Until: tsAt(until)}); err != nil {
				return err
			}
			if err := qq.UpdateSnoozedNotificationsUntil(ctx, q.UpdateSnoozedNotificationsUntilParams{TenantID: p.TenantID,
				UserID: p.UserID, TaskID: t.ID, Until: tsAt(until)}); err != nil {
				return err
			}
		}
		if sch, ok := s.events().(SnoozeScheduler); ok {
			if err := sch.ScheduleSnoozeWake(ctx, tx, p.TenantID, until); err != nil {
				return err
			}
		}
		sn, err := loadSnooze(ctx, qq, p, t, divisionID)
		if err != nil {
			return err
		}
		if sn == nil {
			return apperr.ErrNotFound
		}
		out.Snooze = *sn
		return nil
	})
	return out, err
}

func (s *Service) GetSnooze(ctx context.Context, divisionID, taskID uuid.UUID) (*Snooze, error) {
	p, divisionID, err := inboxScope(ctx, divisionID, authz.ActionMeRead)
	if err != nil {
		return nil, err
	}
	var out *Snooze
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		t, err := snoozedTask(ctx, qq, p, divisionID, taskID)
		if err != nil {
			return err
		}
		out, err = loadSnooze(ctx, qq, p, t, divisionID)
		return err
	})
	return out, err
}

func (s *Service) CancelSnooze(ctx context.Context, divisionID, taskID uuid.UUID, undo bool) error {
	p, divisionID, err := inboxScope(ctx, divisionID, authz.ActionMeUpdate)
	if err != nil {
		return err
	}
	return s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		t, err := snoozedTask(ctx, qq, p, divisionID, taskID)
		if err != nil {
			return err
		}
		if _, err := lockedSnooze(ctx, qq, p, t.ID); err != nil {
			return err
		}
		if undo {
			if err := qq.UndoSnoozedNotifications(ctx, q.UndoSnoozedNotificationsParams{TenantID: p.TenantID, UserID: p.UserID,
				TaskID: t.ID}); err != nil {
				return err
			}
		} else if err := qq.CancelSnoozedNotifications(ctx, q.CancelSnoozedNotificationsParams{TenantID: p.TenantID,
			UserIds: []uuid.UUID{p.UserID}, TaskID: t.ID}); err != nil {
			return err
		}
		_, err = qq.DeleteTaskSnoozesForUsers(ctx, q.DeleteTaskSnoozesForUsersParams{TenantID: p.TenantID,
			UserIds: []uuid.UUID{p.UserID}, TaskID: t.ID})
		return err
	})
}

func (s *Service) ReturnSnooze(ctx context.Context, divisionID, taskID uuid.UUID, now time.Time) error {
	p, divisionID, err := inboxScope(ctx, divisionID, authz.ActionMeUpdate)
	if err != nil {
		return err
	}
	return s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		t, err := snoozedTask(ctx, qq, p, divisionID, taskID)
		if err != nil {
			return err
		}
		cur, err := lockedSnooze(ctx, qq, p, t.ID)
		if err != nil {
			return err
		}
		return returnSnooze(ctx, qq, p.TenantID, p.UserID, t.ID, cur.ID, now)
	})
}

func lockedSnooze(ctx context.Context, qq *q.Queries, p authz.Principal, taskID uuid.UUID) (q.GetTaskSnoozeForUpdateRow, error) {
	if err := lockSnoozes(ctx, qq, p.TenantID, []uuid.UUID{p.UserID}, []uuid.UUID{taskID}); err != nil {
		return q.GetTaskSnoozeForUpdateRow{}, err
	}
	cur, err := qq.GetTaskSnoozeForUpdate(ctx, q.GetTaskSnoozeForUpdateParams{TenantID: p.TenantID, UserID: p.UserID, TaskID: taskID})
	if errors.Is(err, pgx.ErrNoRows) {
		return cur, apperr.ErrNotFound
	}
	return cur, err
}

func returnSnooze(ctx context.Context, qq *q.Queries, tenantID, userID, taskID, snoozeID uuid.UUID, at time.Time) error {
	n, err := qq.ReturnSnoozedNotifications(ctx, q.ReturnSnoozedNotificationsParams{TenantID: tenantID, UserID: userID,
		TaskID: taskID, At: tsAt(at)})
	if err != nil {
		return err
	}
	if n == 0 {
		if err := qq.InsertSnoozeReminder(ctx, q.InsertSnoozeReminderParams{TenantID: tenantID, UserID: userID, TaskID: taskID,
			SourceID: snoozeID, At: tsAt(at)}); err != nil {
			return err
		}
	}
	_, err = qq.DeleteTaskSnoozesForUsers(ctx, q.DeleteTaskSnoozesForUsersParams{TenantID: tenantID, UserIds: []uuid.UUID{userID},
		TaskID: taskID})
	return err
}

func endSnoozes(ctx context.Context, qq *q.Queries, p authz.Principal, divisionID uuid.UUID, taskIDs []uuid.UUID) (int64, error) {
	if len(taskIDs) == 0 {
		return 0, nil
	}
	if err := lockSnoozes(ctx, qq, p.TenantID, []uuid.UUID{p.UserID}, taskIDs); err != nil {
		return 0, err
	}
	if err := qq.UnsnoozeUserTaskNotifications(ctx, q.UnsnoozeUserTaskNotificationsParams{TenantID: p.TenantID, UserID: p.UserID,
		DivisionID: divisionID, TaskIds: taskIDs}); err != nil {
		return 0, err
	}
	return qq.EndUserTaskSnoozes(ctx, q.EndUserTaskSnoozesParams{TenantID: p.TenantID, UserID: p.UserID, DivisionID: divisionID,
		TaskIds: taskIDs})
}

type snoozeRow = q.GetTaskSnoozeRow

func loadSnooze(ctx context.Context, qq *q.Queries, p authz.Principal, t taskRef, divisionID uuid.UUID) (*Snooze, error) {
	r, err := qq.GetTaskSnooze(ctx, q.GetTaskSnoozeParams{TenantID: p.TenantID, UserID: p.UserID, DivisionID: divisionID, TaskID: t.ID})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	out, err := snoozesOut(ctx, qq, p, []snoozeRow{r}, map[uuid.UUID]taskRef{t.ID: t})
	if err != nil || len(out) == 0 {
		return nil, err
	}
	return &out[0], nil
}

func snoozesOut(ctx context.Context, qq *q.Queries, p authz.Principal, rows []snoozeRow, tasks map[uuid.UUID]taskRef) ([]Snooze, error) {
	ids := make([]uuid.UUID, 0, len(rows))
	for _, r := range rows {
		if _, ok := tasks[r.TaskID]; ok {
			ids = append(ids, r.TaskID)
		}
	}
	out := make([]Snooze, 0, len(ids))
	if len(ids) == 0 {
		return out, nil
	}
	latest, err := qq.ListLatestSnoozedNotifications(ctx, q.ListLatestSnoozedNotificationsParams{TenantID: p.TenantID,
		UserID: p.UserID, TaskIds: ids})
	if err != nil {
		return nil, err
	}
	byTask := make(map[uuid.UUID]q.ListLatestSnoozedNotificationsRow, len(latest))
	actorIDs := []uuid.UUID{}
	notices := make([]reviewNotice, 0, len(latest))
	for _, l := range latest {
		byTask[l.TaskID] = l
		notices = append(notices, reviewNotice{kind: l.Kind, reviewID: l.SourceID, taskID: l.TaskID})
		if l.ActorID != nil {
			actorIDs = appendUnique(actorIDs, *l.ActorID)
		}
	}
	excerpts, err := reviewExcerpts(ctx, qq, p.TenantID, notices)
	if err != nil {
		return nil, err
	}
	people := map[uuid.UUID]Person{}
	if len(actorIDs) > 0 {
		names, err := qq.CollabUserNames(ctx, q.CollabUserNamesParams{TenantID: p.TenantID, Ids: actorIDs})
		if err != nil {
			return nil, err
		}
		for _, n := range names {
			people[n.ID] = Person{ID: n.ID, Name: n.DisplayName, TenantRole: n.TenantRole.String}
		}
	}
	for _, r := range rows {
		t, ok := tasks[r.TaskID]
		if !ok {
			continue
		}
		sn := Snooze{TaskID: r.TaskID, Task: NotificationTask{ID: t.ID, Key: tasknum.Key(t.TaskPrefix, t.Number), Title: t.Title,
			Status: t.Status}, Until: r.Until.Time.UTC(), CreatedAt: r.CreatedAt.Time.UTC(), UnreadCount: r.UnreadCount,
			TotalCount: r.TotalCount, Reminder: r.TotalCount == 0}
		if l, ok := byTask[r.TaskID]; ok {
			n := Notification{ID: l.ID, Kind: l.Kind, CreatedAt: l.CreatedAt.Time.UTC(), ReturnedAt: tsPtr(l.ReturnedAt),
				SnoozedUntil: tsPtr(l.SnoozedUntil), Read: l.ReadAt.Valid,
				NoteExcerpt: excerpts[reviewNotice{kind: l.Kind, reviewID: l.SourceID, taskID: l.TaskID}]}
			if l.TaskStatus.Valid {
				st := l.TaskStatus.String
				n.TaskStatus = &st
			}
			if commentKind(l.Kind) {
				c := l.SourceID
				n.CommentID = &c
			}
			if l.ActorID != nil {
				if a, ok := people[*l.ActorID]; ok {
					n.Actor = &a
				}
			}
			sn.Latest = &n
		}
		out = append(out, sn)
	}
	return out, nil
}

func (s *Service) ListSnoozes(ctx context.Context, divisionID uuid.UUID, cursor *string, limit int) (pagination.Page[Snooze], error) {
	p, divisionID, err := inboxScope(ctx, divisionID, authz.ActionMeRead)
	if err != nil {
		return pagination.Page[Snooze]{}, err
	}
	fh := pagination.FilterHash("until_asc", pagination.Filters{"division_id": divisionID.String()})
	var out pagination.Page[Snooze]
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := requireLiveDivision(ctx, qq, p.TenantID, divisionID); err != nil {
			return err
		}
		key := func(r snoozeRow) ([]string, uuid.UUID) { return []string{pagination.TimeValue(r.Until)}, r.TaskID }
		fetch := func(after []string, id uuid.UUID, lim int32, backward bool) ([]snoozeRow, error) {
			if backward {
				at, err := pagination.TimeBound(after, pagination.Before)
				if err != nil {
					return nil, err
				}
				rs, err := qq.ListTaskSnoozesBefore(ctx, q.ListTaskSnoozesBeforeParams{TenantID: p.TenantID, UserID: p.UserID,
					DivisionID: divisionID, BeforeAt: at, BeforeID: id, RowLimit: lim})
				return convRows(rs, func(r q.ListTaskSnoozesBeforeRow) snoozeRow { return snoozeRow(r) }), err
			}
			at, err := pagination.TimeBound(after, pagination.After)
			if err != nil {
				return nil, err
			}
			rs, err := qq.ListTaskSnoozesAfter(ctx, q.ListTaskSnoozesAfterParams{TenantID: p.TenantID, UserID: p.UserID,
				DivisionID: divisionID, AfterAt: at, AfterID: id, RowLimit: lim})
			return convRows(rs, func(r q.ListTaskSnoozesAfterRow) snoozeRow { return snoozeRow(r) }), err
		}
		resolve := func(id uuid.UUID) ([]string, error) {
			u, err := qq.TaskSnoozeKey(ctx, q.TaskSnoozeKeyParams{TenantID: p.TenantID, UserID: p.UserID, DivisionID: divisionID, TaskID: id})
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, pagination.ErrInvalidCursor
			}
			return []string{pagination.TimeValue(u)}, err
		}
		page, err := pagination.Keyset(cursor, limit, fh, key, resolve, fetch)
		if err != nil {
			return err
		}
		ids := make([]uuid.UUID, 0, len(page.Items))
		for _, r := range page.Items {
			ids = append(ids, r.TaskID)
		}
		tasks, err := readableTasks(ctx, qq, p, ids)
		if err != nil {
			return err
		}
		items, err := snoozesOut(ctx, qq, p, page.Items, tasks)
		if err != nil {
			return err
		}
		out = pagination.Page[Snooze]{Items: items, NextCursor: page.NextCursor, PrevCursor: page.PrevCursor}
		return nil
	})
	return out, err
}

type SnoozeWakeArgs struct {
	TenantID uuid.UUID `json:"tenant_id"`
	At       string    `json:"at,omitempty"`
}

func (SnoozeWakeArgs) Kind() string { return "collab_snooze_wake" }

func (SnoozeWakeArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{MaxAttempts: notifyMaxAttempts, UniqueOpts: river.UniqueOpts{ByArgs: true, ByPeriod: snoozeWakeEvery}}
}

type SnoozeScheduler interface {
	ScheduleSnoozeWake(ctx context.Context, tx pgx.Tx, tenantID uuid.UUID, at time.Time) error
}

func (r River) ScheduleSnoozeWake(ctx context.Context, tx pgx.Tx, tenantID uuid.UUID, at time.Time) error {
	opts := SnoozeWakeArgs{}.InsertOpts()
	opts.ScheduledAt = at
	_, _, err := jobs.Enqueue(ctx, r.Client, tx, SnoozeWakeArgs{TenantID: tenantID, At: at.UTC().Format(time.RFC3339)}, &opts)
	return err
}

type snoozeWakeWorker struct {
	river.WorkerDefaults[SnoozeWakeArgs]
	d WorkerDeps
}

func (w *snoozeWakeWorker) Work(ctx context.Context, j *river.Job[SnoozeWakeArgs]) error {
	_, err := WakeDueSnoozes(ctx, w.d.Pool, j.Args.TenantID, w.d.now())
	return err
}

func snoozeWakeJobs(ctx context.Context, qq *q.Queries, tenantID uuid.UUID) ([]river.JobArgs, error) {
	due, err := qq.AnyDueTaskSnooze(ctx, tenantID)
	if err != nil || !due {
		return nil, err
	}
	return []river.JobArgs{SnoozeWakeArgs{TenantID: tenantID}}, nil
}

var errSnoozeWakeBudget = errors.New("collab: snooze wake budget exhausted")

func WakeDueSnoozes(ctx context.Context, pool *pgxpool.Pool, tenantID uuid.UUID, now time.Time) (int, error) {
	woken := 0
	for range snoozeWakeRounds {
		var due []q.ListDueTaskSnoozesRow
		err := db.InTenantTx(ctx, pool, tenantID, func(tx pgx.Tx) error {
			var err error
			due, err = q.New(tx).ListDueTaskSnoozes(ctx, q.ListDueTaskSnoozesParams{TenantID: tenantID, Now: tsAt(now),
				RowLimit: snoozeWakeBatch})
			return err
		})
		if err != nil {
			return woken, err
		}
		for _, d := range due {
			ok, err := wakeOne(ctx, pool, tenantID, d.UserID, d.TaskID, now)
			if err != nil {
				return woken, err
			}
			if ok {
				woken++
			}
		}
		if len(due) < snoozeWakeBatch {
			return woken, db.InTenantTx(ctx, pool, tenantID, func(tx pgx.Tx) error {
				_, err := q.New(tx).ReleaseOrphanSnoozedNotifications(ctx, q.ReleaseOrphanSnoozedNotificationsParams{TenantID: tenantID,
					Now: tsAt(now)})
				return err
			})
		}
	}
	return woken, errSnoozeWakeBudget
}

func wakeOne(ctx context.Context, pool *pgxpool.Pool, tenantID, userID, taskID uuid.UUID, now time.Time) (bool, error) {
	woken := false
	err := db.InTenantTx(ctx, pool, tenantID, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := lockSnoozes(ctx, qq, tenantID, []uuid.UUID{userID}, []uuid.UUID{taskID}); err != nil {
			return err
		}
		cur, err := qq.GetTaskSnoozeForUpdate(ctx, q.GetTaskSnoozeForUpdateParams{TenantID: tenantID, UserID: userID, TaskID: taskID})
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		if cur.Until.Time.After(now) {
			return nil
		}
		woken = true
		return returnSnooze(ctx, qq, tenantID, userID, taskID, cur.ID, cur.Until.Time)
	})
	return woken, err
}
