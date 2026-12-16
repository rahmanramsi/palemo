package handlers

import (
	"context"

	"github.com/oapi-codegen/nullable"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/objectives"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
)

func evidenceOut(e objectives.Evidence) gen.KpiEvidence {
	out := gen.KpiEvidence{Id: e.ID, CheckinId: e.CheckinID, Kind: gen.KpiEvidenceKind(e.Kind), Url: nullableStr(e.URL),
		Title: nullableStr(e.Title), CreatedBy: userRefOut(&e.CreatedBy, e.CreatorName), CreatedAt: e.CreatedAt,
		CanDelete: e.CanDelete, File: nullable.NewNullNullable[gen.StoredFile](),
		Knowledge: nullable.NewNullNullable[gen.KpiEvidenceKnowledge]()}
	if e.File != nil {
		out.File = nullable.NewNullableWithValue(storedFileOut(e.File.Name, e.File.MediaType, e.File.Size, e.File.SHA256, e.File.Status))
	}
	if e.Knowledge != nil {
		out.Knowledge = nullable.NewNullableWithValue(gen.KpiEvidenceKnowledge{Id: e.Knowledge.ID, Readable: e.Knowledge.Readable,
			Title: nullableStr(e.Knowledge.Title)})
	}
	return out
}

func (h *ObjectiveHandlers) ListKpiCheckinEvidence(ctx context.Context, req gen.ListKpiCheckinEvidenceRequestObject) (gen.ListKpiCheckinEvidenceResponseObject, error) {
	l, err := h.objSvc(ctx).ListEvidence(ctx, req.KpiId, req.CheckinId)
	if err != nil {
		return nil, err
	}
	return gen.ListKpiCheckinEvidence200JSONResponse{Body: gen.KpiEvidenceList{Items: mapItems(l.Items, evidenceOut),
		CanEdit: l.CanEdit, Limits: uploadLimitsOut(h.fileSvc(), objectives.MaxEvidencePerCheckin)},
		Headers: gen.ListKpiCheckinEvidence200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *ObjectiveHandlers) CreateKpiCheckinEvidenceLink(ctx context.Context, req gen.CreateKpiCheckinEvidenceLinkRequestObject) (gen.CreateKpiCheckinEvidenceLinkResponseObject, error) {
	if req.Body == nil {
		return nil, errEmptyBody
	}
	e, err := h.objSvc(ctx).AddEvidenceLink(ctx, req.KpiId, req.CheckinId, objectives.EvidenceLinkInput{
		Kind: string(req.Body.Kind), URL: req.Body.Url, Title: req.Body.Title, KnowledgeID: req.Body.KnowledgeId})
	if err != nil {
		return nil, err
	}
	return gen.CreateKpiCheckinEvidenceLink201JSONResponse{Body: evidenceOut(e),
		Headers: gen.CreateKpiCheckinEvidenceLink201ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *ObjectiveHandlers) CreateKpiCheckinEvidenceFile(ctx context.Context, req gen.CreateKpiCheckinEvidenceFileRequestObject) (gen.CreateKpiCheckinEvidenceFileResponseObject, error) {
	svc := h.objSvc(ctx)
	if err := svc.PrepareEvidenceFile(ctx, req.KpiId, req.CheckinId); err != nil {
		return nil, err
	}
	st, err := h.stageUpload(ctx, req.Params.Name, req.Body)
	if err != nil {
		return nil, err
	}
	resp, err := h.commitUpload(ctx, st, func(ctx context.Context) (any, error) {
		e, err := svc.CommitEvidenceFile(ctx, req.KpiId, req.CheckinId, st)
		if err != nil {
			return nil, err
		}
		return gen.CreateKpiCheckinEvidenceFile201JSONResponse{Body: evidenceOut(e),
			Headers: gen.CreateKpiCheckinEvidenceFile201ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
	})
	if err != nil || resp == nil {
		return nil, err
	}
	out, _ := resp.(gen.CreateKpiCheckinEvidenceFileResponseObject)
	return out, nil
}

func (h *ObjectiveHandlers) DeleteKpiCheckinEvidence(ctx context.Context, req gen.DeleteKpiCheckinEvidenceRequestObject) (gen.DeleteKpiCheckinEvidenceResponseObject, error) {
	if err := h.objSvc(ctx).RemoveEvidence(ctx, req.KpiId, req.CheckinId, req.EvidenceId); err != nil {
		return nil, err
	}
	return gen.DeleteKpiCheckinEvidence204Response{Headers: gen.NoContentResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *ObjectiveHandlers) GetKpiCheckinEvidenceFile(ctx context.Context, req gen.GetKpiCheckinEvidenceFileRequestObject) (gen.GetKpiCheckinEvidenceFileResponseObject, error) {
	head, err := h.objSvc(ctx).EvidenceFile(ctx, req.KpiId, req.CheckinId, req.EvidenceId)
	if err != nil {
		return nil, err
	}
	f, err := h.openFile(ctx, head, req.Params.Inline != nil && *req.Params.Inline)
	if err != nil {
		return nil, err
	}
	return evidenceFileResponse(head.MediaType, f)
}

func (h *ObjectiveHandlers) CreateKpiEvidenceUpload(ctx context.Context, req gen.CreateKpiEvidenceUploadRequestObject) (gen.CreateKpiEvidenceUploadResponseObject, error) {
	svc := h.objSvc(ctx)
	if err := svc.PrepareEvidenceUpload(ctx, req.KpiId); err != nil {
		return nil, err
	}
	st, err := h.stageUpload(ctx, req.Params.Name, req.Body)
	if err != nil {
		return nil, err
	}
	resp, err := h.commitUpload(ctx, st, func(ctx context.Context) (any, error) {
		u, err := svc.CommitEvidenceUpload(ctx, req.KpiId, st)
		if err != nil {
			return nil, err
		}
		return gen.CreateKpiEvidenceUpload201JSONResponse{Body: gen.KpiEvidenceUpload{FileId: u.FileID,
			File: storedFileOut(u.File.Name, u.File.MediaType, u.File.Size, u.File.SHA256, u.File.Status)},
			Headers: gen.CreateKpiEvidenceUpload201ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
	})
	if err != nil || resp == nil {
		return nil, err
	}
	out, _ := resp.(gen.CreateKpiEvidenceUploadResponseObject)
	return out, nil
}

func feedbackOut(f objectives.Feedback) gen.KpiFeedback {
	return gen.KpiFeedback{Id: f.ID, CheckinId: f.CheckinID, Kind: gen.KpiFeedbackKind(f.Kind), Note: nullableStr(f.Note),
		CreatedBy: userRefOut(&f.CreatedBy, f.CreatorName), CreatedAt: f.CreatedAt}
}

func (h *ObjectiveHandlers) ListKpiCheckinFeedback(ctx context.Context, req gen.ListKpiCheckinFeedbackRequestObject) (gen.ListKpiCheckinFeedbackResponseObject, error) {
	l, err := h.objSvc(ctx).ListFeedback(ctx, req.KpiId, req.CheckinId)
	if err != nil {
		return nil, err
	}
	return gen.ListKpiCheckinFeedback200JSONResponse{Body: gen.KpiFeedbackList{Items: mapItems(l.Items, feedbackOut), CanCreate: l.CanCreate},
		Headers: gen.ListKpiCheckinFeedback200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *ObjectiveHandlers) CreateKpiCheckinFeedback(ctx context.Context, req gen.CreateKpiCheckinFeedbackRequestObject) (gen.CreateKpiCheckinFeedbackResponseObject, error) {
	if req.Body == nil {
		return nil, errEmptyBody
	}
	f, err := h.objSvc(ctx).AddFeedback(ctx, req.KpiId, req.CheckinId, objectives.FeedbackInput{Kind: string(req.Body.Kind), Note: req.Body.Note})
	if err != nil {
		return nil, err
	}
	return gen.CreateKpiCheckinFeedback201JSONResponse{Body: feedbackOut(f),
		Headers: gen.CreateKpiCheckinFeedback201ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}
