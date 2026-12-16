package collab

import (
	"context"
	"encoding/hex"
	"errors"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/files"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
)

const (
	MaxAttachmentsPerTask = 20

	AuditAttachmentCreate = "task_attachment.create"
	AuditAttachmentDelete = "task_attachment.delete"

	CodeAttachmentLimit = "attachment_limit_reached"
	CodeTaskClosed      = "task_closed"

	taskStatusDone     = "done"
	taskStatusRejected = "rejected"
)

var (
	errAttachmentLimit = apperr.New(apperr.ErrConflict, CodeAttachmentLimit, "A task holds at most 20 attachments.")
	errTaskClosed      = apperr.New(apperr.ErrConflict, CodeTaskClosed, "The task is done or rejected.")
)

type Attachment struct {
	ID         uuid.UUID
	TaskID     uuid.UUID
	Name       string
	MediaType  string
	Size       int64
	SHA256     string
	Status     string
	UploadedBy Person
	CreatedAt  time.Time
	CanDelete  bool
}

type AttachmentList struct {
	Items     []Attachment
	CanUpload bool
}

func closedStatus(status string) bool {
	return status == taskStatusDone || status == taskStatusRejected
}

func canDeleteAttachment(p authz.Principal, uploader uuid.UUID, taskStatus string) bool {
	if p.Role == authz.RoleAdmin {
		return true
	}
	return uploader == p.UserID && taskStatus != taskStatusDone
}

func (s *Service) taskForAttach(ctx context.Context, qq *q.Queries, p authz.Principal, taskID uuid.UUID) (taskRef, error) {
	t, err := loadTask(ctx, qq, p.TenantID, taskID)
	if err != nil {
		return taskRef{}, err
	}
	res, err := callerResource(ctx, qq, p, t)
	if err != nil {
		return taskRef{}, err
	}
	if !authz.Decide(p, authz.ActionTaskRead, res).Allowed() {
		return taskRef{}, apperr.ErrNotFound
	}
	if err := authz.Require(ctx, authz.ActionTaskAttach, res); err != nil {
		return taskRef{}, err
	}
	status, err := qq.AttachmentTaskStatus(ctx, q.AttachmentTaskStatusParams{TenantID: p.TenantID, ID: taskID})
	if err != nil {
		return taskRef{}, notFoundIfNoRows(err)
	}
	if closedStatus(status) {
		return taskRef{}, errTaskClosed
	}
	return t, nil
}

func (s *Service) PrepareAttachment(ctx context.Context, taskID uuid.UUID) error {
	p, err := principal(ctx)
	if err != nil {
		return err
	}
	return s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if _, err := s.taskForAttach(ctx, qq, p, taskID); err != nil {
			return err
		}
		rows, err := qq.ListTaskAttachments(ctx, q.ListTaskAttachmentsParams{TenantID: p.TenantID, TaskID: taskID, RowLimit: MaxAttachmentsPerTask})
		if err != nil {
			return err
		}
		if len(rows) >= MaxAttachmentsPerTask {
			return errAttachmentLimit
		}
		return nil
	})
}

func (s *Service) CommitAttachment(ctx context.Context, taskID uuid.UUID, st files.Staged) (Attachment, error) {
	p, err := principal(ctx)
	if err != nil {
		return Attachment{}, err
	}
	var out Attachment
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if _, err := s.taskForAttach(ctx, qq, p, taskID); err != nil {
			return err
		}
		if _, err := qq.ReserveTaskAttachmentSlot(ctx, q.ReserveTaskAttachmentSlotParams{TenantID: p.TenantID, ID: taskID,
			MaxCount: MaxAttachmentsPerTask}); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return errAttachmentLimit
			}
			return err
		}
		status, err := s.Files.Commit(ctx, tx, p, st, files.PurposeTaskAttachment)
		if err != nil {
			return err
		}
		if err := qq.InsertTaskAttachment(ctx, q.InsertTaskAttachmentParams{ID: st.ID, TenantID: p.TenantID, TaskID: taskID,
			CreatedBy: p.UserID}); err != nil {
			return err
		}
		if err := audit.Record(ctx, tx, audit.Event{Action: AuditAttachmentCreate, EntityType: audit.EntityTask, EntityID: taskID,
			After: audit.Fields{"attachment_id": st.ID.String(), "size_bytes": st.Size, "media_type": st.MediaType,
				"sha256": st.SHA256Hex(), "status": status}}); err != nil {
			return err
		}
		followers, err := qq.ActiveTaskFollowerIDs(ctx, q.ActiveTaskFollowerIDsParams{TenantID: p.TenantID, TaskID: taskID})
		if err != nil {
			return err
		}
		actor := p.UserID
		if err := Emit(ctx, tx, s.events(), Event{TenantID: p.TenantID, Kind: EventAttachmentAdded, TaskID: taskID,
			SourceID: st.ID, ActorID: &actor, UserIDs: without(followers, p.UserID)}); err != nil {
			return err
		}
		names, err := qq.CollabUserNames(ctx, q.CollabUserNamesParams{TenantID: p.TenantID, Ids: []uuid.UUID{p.UserID}})
		if err != nil {
			return err
		}
		out = Attachment{ID: st.ID, TaskID: taskID, Name: st.Name, MediaType: st.MediaType, Size: st.Size,
			SHA256: st.SHA256Hex(), Status: status, UploadedBy: Person{ID: p.UserID}, CreatedAt: time.Now().UTC(), CanDelete: true}
		if len(names) == 1 {
			out.UploadedBy.Name, out.UploadedBy.Role = names[0].DisplayName, names[0].Role
		}
		return nil
	})
	return out, err
}

func (s *Service) ListAttachments(ctx context.Context, taskID uuid.UUID) (AttachmentList, error) {
	p, err := principal(ctx)
	if err != nil {
		return AttachmentList{}, err
	}
	var out AttachmentList
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		_, res, err := requireTaskRead(ctx, qq, p, taskID)
		if err != nil {
			return err
		}
		status, err := qq.AttachmentTaskStatus(ctx, q.AttachmentTaskStatusParams{TenantID: p.TenantID, ID: taskID})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		rows, err := qq.ListTaskAttachments(ctx, q.ListTaskAttachmentsParams{TenantID: p.TenantID, TaskID: taskID, RowLimit: MaxAttachmentsPerTask})
		if err != nil {
			return err
		}
		out.CanUpload = !closedStatus(status) && authz.Decide(p, authz.ActionTaskAttach, res).Allowed() && len(rows) < MaxAttachmentsPerTask
		out.Items = make([]Attachment, 0, len(rows))
		for _, r := range rows {
			out.Items = append(out.Items, Attachment{ID: r.ID, TaskID: r.TaskID, Name: r.DisplayName, MediaType: r.MediaType,
				Size: r.SizeBytes, SHA256: hex.EncodeToString(r.Sha256), Status: r.Status,
				UploadedBy: Person{ID: r.CreatedBy, Name: r.UploaderName}, CreatedAt: r.CreatedAt.Time.UTC(),
				CanDelete: canDeleteAttachment(p, r.CreatedBy, status)})
		}
		return nil
	})
	return out, err
}

func (s *Service) DeleteAttachment(ctx context.Context, taskID, id uuid.UUID) error {
	p, err := principal(ctx)
	if err != nil {
		return err
	}
	return s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if _, _, err := requireTaskRead(ctx, qq, p, taskID); err != nil {
			return err
		}
		cur, err := qq.LockTaskAttachment(ctx, q.LockTaskAttachmentParams{TenantID: p.TenantID, TaskID: taskID, ID: id})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		status, err := qq.AttachmentTaskStatus(ctx, q.AttachmentTaskStatusParams{TenantID: p.TenantID, ID: taskID})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if !canDeleteAttachment(p, cur.CreatedBy, status) {
			return errNotAuthor
		}
		if cur.DeletedAt.Valid {
			return nil
		}
		if err := qq.SoftDeleteTaskAttachment(ctx, q.SoftDeleteTaskAttachmentParams{TenantID: p.TenantID, ID: id, DeletedBy: &p.UserID}); err != nil {
			return err
		}
		if err := files.Release(ctx, tx, p.TenantID, id, &p.UserID); err != nil {
			return err
		}
		if err := qq.ReleaseTaskAttachmentSlot(ctx, q.ReleaseTaskAttachmentSlotParams{TenantID: p.TenantID, ID: taskID}); err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Event{Action: AuditAttachmentDelete, EntityType: audit.EntityTask, EntityID: taskID,
			Before: audit.Fields{"attachment_id": id.String(), "size_bytes": cur.SizeBytes, "media_type": cur.MediaType,
				"sha256": hex.EncodeToString(cur.Sha256)},
			After: audit.Fields{"attachment_id": id.String(), "moderated": cur.CreatedBy != p.UserID}})
	})
}

func (s *Service) AttachmentFile(ctx context.Context, taskID, id uuid.UUID) (files.Head, error) {
	p, err := principal(ctx)
	if err != nil {
		return files.Head{}, err
	}
	var h files.Head
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if _, _, err := requireTaskRead(ctx, qq, p, taskID); err != nil {
			return err
		}
		r, err := qq.GetTaskAttachmentFile(ctx, q.GetTaskAttachmentFileParams{TenantID: p.TenantID, TaskID: taskID, ID: id})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		h = files.Head{Key: r.ObjectKey, Size: r.SizeBytes, MediaType: r.MediaType, Name: r.DisplayName, Status: r.Status}
		return nil
	})
	return h, err
}

func BlockAttachment(ctx context.Context, tx pgx.Tx, tenantID, fileID uuid.UUID) error {
	qq := q.New(tx)
	taskID, err := qq.BlockTaskAttachment(ctx, q.BlockTaskAttachmentParams{TenantID: tenantID, ID: fileID})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	return qq.ReleaseTaskAttachmentSlot(ctx, q.ReleaseTaskAttachmentSlotParams{TenantID: tenantID, ID: taskID})
}
