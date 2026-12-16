package handlers

import (
	"context"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/collab"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
)

func attachmentOut(a collab.Attachment) gen.TaskAttachment {
	return gen.TaskAttachment{Id: a.ID, TaskId: a.TaskID, File: storedFileOut(a.Name, a.MediaType, a.Size, a.SHA256, a.Status),
		UploadedBy: collabPersonOut(a.UploadedBy), CreatedAt: a.CreatedAt, CanDelete: a.CanDelete}
}

func (h *CollabHandlers) ListTaskAttachments(ctx context.Context, req gen.ListTaskAttachmentsRequestObject) (gen.ListTaskAttachmentsResponseObject, error) {
	l, err := h.svc().ListAttachments(ctx, req.TaskId)
	if err != nil {
		return nil, err
	}
	return gen.ListTaskAttachments200JSONResponse{Body: gen.TaskAttachmentList{Items: mapItems(l.Items, attachmentOut),
		CanUpload: l.CanUpload, Limits: uploadLimitsOut(h.fileSvc(), collab.MaxAttachmentsPerTask)},
		Headers: gen.ListTaskAttachments200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *CollabHandlers) CreateTaskAttachment(ctx context.Context, req gen.CreateTaskAttachmentRequestObject) (gen.CreateTaskAttachmentResponseObject, error) {
	svc := h.svc()
	if err := svc.PrepareAttachment(ctx, req.TaskId); err != nil {
		return nil, err
	}
	st, err := h.stageUpload(ctx, req.Params.Name, req.Body)
	if err != nil {
		return nil, err
	}
	resp, err := h.commitUpload(ctx, st, func(ctx context.Context) (any, error) {
		a, err := svc.CommitAttachment(ctx, req.TaskId, st)
		if err != nil {
			return nil, err
		}
		return gen.CreateTaskAttachment201JSONResponse{Body: attachmentOut(a),
			Headers: gen.CreateTaskAttachment201ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
	})
	if err != nil || resp == nil {
		return nil, err
	}
	out, _ := resp.(gen.CreateTaskAttachmentResponseObject)
	return out, nil
}

func (h *CollabHandlers) DeleteTaskAttachment(ctx context.Context, req gen.DeleteTaskAttachmentRequestObject) (gen.DeleteTaskAttachmentResponseObject, error) {
	if err := h.svc().DeleteAttachment(ctx, req.TaskId, req.AttachmentId); err != nil {
		return nil, err
	}
	return gen.DeleteTaskAttachment204Response{Headers: gen.NoContentResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *CollabHandlers) GetTaskAttachmentFile(ctx context.Context, req gen.GetTaskAttachmentFileRequestObject) (gen.GetTaskAttachmentFileResponseObject, error) {
	head, err := h.svc().AttachmentFile(ctx, req.TaskId, req.AttachmentId)
	if err != nil {
		return nil, err
	}
	f, err := h.openFile(ctx, head, req.Params.Inline != nil && *req.Params.Inline)
	if err != nil {
		return nil, err
	}
	return taskAttachmentFileResponse(head.MediaType, f)
}
