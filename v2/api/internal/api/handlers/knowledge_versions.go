package handlers

import (
	"bytes"
	"context"
	"strconv"

	"github.com/oapi-codegen/nullable"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/docx"
	"github.com/palemo/palemo/v2/api/internal/knowledge"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
)

func restoredFromOut(n *int32) nullable.Nullable[int32] {
	if n == nil {
		return nullable.NewNullNullable[int32]()
	}
	return nullable.NewNullableWithValue(*n)
}

func knowVersionOut(v knowledge.DocumentVersion) gen.KnowledgeDocumentVersion {
	return gen.KnowledgeDocumentVersion{
		Id: v.ID, Number: v.Number, CreatedAt: v.CreatedAt, CreatedBy: gen.UserSummary{Id: v.CreatedBy, Name: v.CreatedByName},
		SizeBytes: v.SizeBytes, MediaType: gen.KnowledgeDocumentMediaType(v.MediaType), Sha256: v.SHA256,
		ExtractionStatus: gen.KnowledgeExtractionStatus(v.ExtractionStatus), RestoredFromNumber: restoredFromOut(v.RestoredFromNumber),
		IsCurrent: v.IsCurrent, Name: nullableOf(v.Name),
	}
}

func (h *KnowledgeHandlers) ListKnowledgeDocumentVersions(ctx context.Context, req gen.ListKnowledgeDocumentVersionsRequestObject) (gen.ListKnowledgeDocumentVersionsResponseObject, error) {
	lq, err := listQuery(req.Params.Cursor, req.Params.Limit)
	if err != nil {
		return nil, err
	}
	page, err := h.knowSvc().ListDocumentVersions(ctx, req.KnowledgeId, req.Params.Named != nil && *req.Params.Named, lq.Cursor, lq.Limit)
	if err != nil {
		return nil, err
	}
	next, prev := pageCursors(page)
	return gen.ListKnowledgeDocumentVersions200JSONResponse{Body: gen.KnowledgeDocumentVersionList{
		Items: mapItems(page.Items, knowVersionOut), NextCursor: next, PrevCursor: prev,
	}, Headers: gen.ListKnowledgeDocumentVersions200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *KnowledgeHandlers) GetKnowledgeDocumentVersion(ctx context.Context, req gen.GetKnowledgeDocumentVersionRequestObject) (gen.GetKnowledgeDocumentVersionResponseObject, error) {
	d, err := h.knowSvc().GetDocumentVersion(ctx, req.KnowledgeId, req.VersionId)
	if err != nil {
		return nil, err
	}
	base := apiBase + "/knowledge/" + req.KnowledgeId.String() + "/document/versions/" + d.ID.String() + "/media/"
	reading := readingOut(d.Reading, func(name string) string { return base + name })
	v := knowVersionOut(d.DocumentVersion)
	return gen.GetKnowledgeDocumentVersion200JSONResponse{Body: gen.KnowledgeDocumentVersionDetail{
		Id: v.Id, Number: v.Number, CreatedAt: v.CreatedAt, CreatedBy: v.CreatedBy, SizeBytes: v.SizeBytes,
		MediaType: v.MediaType, Sha256: v.Sha256, ExtractionStatus: v.ExtractionStatus,
		RestoredFromNumber: v.RestoredFromNumber, IsCurrent: v.IsCurrent, Reading: reading, Name: v.Name,
	}, Headers: gen.GetKnowledgeDocumentVersion200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *KnowledgeHandlers) GetKnowledgeDocumentVersionFile(ctx context.Context, req gen.GetKnowledgeDocumentVersionFileRequestObject) (gen.GetKnowledgeDocumentVersionFileResponseObject, error) {
	d, err := h.knowSvc().GetDocumentVersionFile(ctx, req.KnowledgeId, req.VersionId)
	if err != nil {
		return nil, err
	}
	ext := ".docx"
	if d.MediaType == docx.MediaDocm {
		ext = ".docm"
	}
	hdr := gen.GetKnowledgeDocumentVersionFile200ResponseHeaders{
		ContentDisposition:  ContentDisposition(d.Title+" v"+strconv.Itoa(int(d.Number)), ext),
		XContentTypeOptions: "nosniff", XRequestId: reqctx.RequestID(ctx),
	}
	body := httpx.ProgressBody(ctx, &abortOnError{ReadCloser: d.Body, ctx: ctx, h: h})
	if d.MediaType == docx.MediaDocm {
		return gen.GetKnowledgeDocumentVersionFile200ApplicationvndMsWordDocumentMacroEnabled12Response{Body: body, Headers: hdr, ContentLength: d.Size}, nil
	}
	return gen.GetKnowledgeDocumentVersionFile200ApplicationvndOpenxmlformatsOfficedocumentWordprocessingmlDocumentResponse{Body: body, Headers: hdr, ContentLength: d.Size}, nil
}

func (h *KnowledgeHandlers) GetKnowledgeDocumentVersionMedia(ctx context.Context, req gen.GetKnowledgeDocumentVersionMediaRequestObject) (gen.GetKnowledgeDocumentVersionMediaResponseObject, error) {
	m, err := h.knowSvc().GetDocumentVersionMedia(ctx, req.KnowledgeId, req.VersionId, req.Name)
	if err != nil {
		return nil, err
	}
	cc, disp := mediaCacheControl, "inline"
	hdr := gen.GetKnowledgeDocumentVersionMedia200ResponseHeaders{CacheControl: &cc, ContentDisposition: &disp,
		XContentTypeOptions: "nosniff", XRequestId: reqctx.RequestID(ctx)}
	body, n := bytes.NewReader(m.Bytes), int64(len(m.Bytes))
	switch m.MediaType {
	case "image/png":
		return gen.GetKnowledgeDocumentVersionMedia200ImagepngResponse{Body: body, Headers: hdr, ContentLength: n}, nil
	case "image/jpeg":
		return gen.GetKnowledgeDocumentVersionMedia200ImagejpegResponse{Body: body, Headers: hdr, ContentLength: n}, nil
	case "image/gif":
		return gen.GetKnowledgeDocumentVersionMedia200ImagegifResponse{Body: body, Headers: hdr, ContentLength: n}, nil
	case "image/webp":
		return gen.GetKnowledgeDocumentVersionMedia200ImagewebpResponse{Body: body, Headers: hdr, ContentLength: n}, nil
	}
	return nil, apperr.ErrNotFound
}

func (h *KnowledgeHandlers) RestoreKnowledgeDocumentVersion(ctx context.Context, req gen.RestoreKnowledgeDocumentVersionRequestObject) (gen.RestoreKnowledgeDocumentVersionResponseObject, error) {
	version, err := ParseIfMatch(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	i, err := h.knowSvc().RestoreDocumentVersion(ctx, req.KnowledgeId, req.VersionId, version)
	if err != nil {
		return nil, err
	}
	return gen.RestoreKnowledgeDocumentVersion200JSONResponse{Body: knowDetailOut(i), Headers: gen.RestoreKnowledgeDocumentVersion200ResponseHeaders{
		ETag: ETag(i.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}
