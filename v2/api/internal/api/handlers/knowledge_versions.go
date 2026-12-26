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
		SizeBytes: v.SizeBytes, Sha256: v.SHA256,
		ExtractionStatus: gen.KnowledgeExtractionStatus(v.ExtractionStatus), RestoredFromNumber: restoredFromOut(v.RestoredFromNumber),
		IsCurrent: v.IsCurrent, Name: nullableOf(v.Name),
		Conversion: knowConversionOut(v.Conversion),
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
	v := knowVersionOut(d.DocumentVersion)
	return gen.GetKnowledgeDocumentVersion200JSONResponse{Body: gen.KnowledgeDocumentVersionDetail{
		Id: v.Id, Number: v.Number, CreatedAt: v.CreatedAt, CreatedBy: v.CreatedBy, SizeBytes: v.SizeBytes,
		Sha256: v.Sha256, ExtractionStatus: v.ExtractionStatus,
		RestoredFromNumber: v.RestoredFromNumber, IsCurrent: v.IsCurrent, Reading: readingOut(d.Reading, base), Name: v.Name,
		Conversion: v.Conversion,
	}, Headers: gen.GetKnowledgeDocumentVersion200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *KnowledgeHandlers) GetKnowledgeDocumentVersionFile(ctx context.Context, req gen.GetKnowledgeDocumentVersionFileRequestObject) (gen.GetKnowledgeDocumentVersionFileResponseObject, error) {
	d, err := h.knowSvc().GetDocumentVersionFile(ctx, req.KnowledgeId, req.VersionId)
	if err != nil {
		return nil, err
	}
	return gen.GetKnowledgeDocumentVersionFile200ApplicationvndOpenxmlformatsOfficedocumentWordprocessingmlDocumentResponse{
		Body: h.downloadBody(ctx, d), ContentLength: d.Size, Headers: gen.GetKnowledgeDocumentVersionFile200ResponseHeaders{
			ContentDisposition: versionDisposition(d, ".docx"), XContentTypeOptions: "nosniff", XRequestId: reqctx.RequestID(ctx),
		}}, nil
}

func versionDisposition(d knowledge.StoredDocument, ext string) string {
	return ContentDisposition(d.Title+" v"+strconv.Itoa(int(d.Number)), ext)
}

func (h *KnowledgeHandlers) GetKnowledgeDocumentVersionOriginal(ctx context.Context, req gen.GetKnowledgeDocumentVersionOriginalRequestObject) (gen.GetKnowledgeDocumentVersionOriginalResponseObject, error) {
	d, err := h.knowSvc().GetDocumentVersionOriginal(ctx, req.KnowledgeId, req.VersionId)
	if err != nil {
		return nil, err
	}
	hdr := gen.GetKnowledgeDocumentVersionOriginal200ResponseHeaders{
		ContentDisposition: versionDisposition(d, ".docx"), XContentTypeOptions: "nosniff", XRequestId: reqctx.RequestID(ctx),
	}
	body := h.downloadBody(ctx, d)
	if d.MediaType == docx.MediaDocm {
		hdr.ContentDisposition = versionDisposition(d, ".docm")
		return gen.GetKnowledgeDocumentVersionOriginal200ApplicationvndMsWordDocumentMacroEnabled12Response{Body: body, Headers: hdr, ContentLength: d.Size}, nil
	}
	return gen.GetKnowledgeDocumentVersionOriginal200ApplicationvndOpenxmlformatsOfficedocumentWordprocessingmlDocumentResponse{Body: body, Headers: hdr, ContentLength: d.Size}, nil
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
	return gen.RestoreKnowledgeDocumentVersion200JSONResponse{Body: h.knowDetailOut(i), Headers: gen.RestoreKnowledgeDocumentVersion200ResponseHeaders{
		ETag: ETag(i.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}
