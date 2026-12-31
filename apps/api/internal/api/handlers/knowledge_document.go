package handlers

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"mime"
	"net/http"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/palemo/palemo/api/internal/api/gen"
	"github.com/palemo/palemo/api/internal/docx"
	"github.com/palemo/palemo/api/internal/knowledge"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/httpx"
	"github.com/palemo/palemo/api/internal/platform/reqctx"
)

const (
	DocumentUploadOperation  = "putKnowledgeDocument"
	knowledgeImportOperation = "importKnowledge"
)

func documentMediaType(ct string) (string, bool) {
	mt, _, err := mime.ParseMediaType(ct)
	if err != nil {
		return "", false
	}
	switch strings.ToLower(mt) {
	case strings.ToLower(docx.MediaDocx):
		return docx.MediaDocx, true
	case strings.ToLower(docx.MediaDocm):
		return docx.MediaDocm, true
	case "application/octet-stream":
		return "", true
	}
	return "", false
}

func (h *KnowledgeHandlers) wordUpload(ctx context.Context, body io.Reader) (knowledge.DocumentUpload, error) {
	r, ok := RequestFrom(ctx)
	if !ok {
		return knowledge.DocumentUpload{}, errEmptyBody
	}
	media, ok := documentMediaType(r.Header.Get("Content-Type"))
	if !ok {
		return knowledge.DocumentUpload{}, apperr.New(apperr.ErrUnsupportedMedia, httpx.CodeUnsupportedMedia,
			"Content-Type must be a .docx/.docm media type or application/octet-stream.")
	}
	return knowledge.DocumentUpload{DeclaredMediaType: media, Body: body, ContentLength: r.ContentLength, Logger: h.Logger}, nil
}

func (h *KnowledgeHandlers) ImportKnowledge(ctx context.Context, req gen.ImportKnowledgeRequestObject) (gen.ImportKnowledgeResponseObject, error) {
	file, err := h.wordUpload(ctx, req.Body)
	if err != nil {
		return nil, err
	}
	svc := h.knowSvc()
	st, err := svc.StageImport(ctx, knowledge.ImportInput{DivisionID: req.Params.DivisionId, FileName: req.Params.FileName,
		Locale: acceptLanguage(ctx), File: file})
	if err != nil {
		return nil, err
	}
	resp, err := h.commitStaged(ctx, st.SHA256, func(ctx context.Context) (any, error) {
		i, err := svc.CommitImport(ctx, st)
		if err != nil {
			return nil, err
		}
		return gen.ImportKnowledge201JSONResponse{Body: h.knowDetailOut(i), Headers: gen.ImportKnowledge201ResponseHeaders{
			ETag: ETag(i.Version), Location: apiBase + "/knowledge/" + i.ID.String(), XRequestId: reqctx.RequestID(ctx)}}, nil
	}, func() { svc.ImportCommitted(ctx, st) }, func() { svc.DiscardImport(ctx, st) })
	if err != nil || resp == nil {
		return nil, err
	}
	return committedResponse[gen.ImportKnowledgeResponseObject](resp)
}

func (h *KnowledgeHandlers) PutKnowledgeDocument(ctx context.Context, req gen.PutKnowledgeDocumentRequestObject) (gen.PutKnowledgeDocumentResponseObject, error) {
	version, err := ParseIfMatch(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	file, err := h.wordUpload(ctx, req.Body)
	if err != nil {
		return nil, err
	}
	title := ""
	if req.Params.Title != nil {
		title = *req.Params.Title
	}
	i, err := h.knowSvc().PutDocument(ctx, req.KnowledgeId, version, title, file)
	if err != nil {
		return nil, err
	}
	return gen.PutKnowledgeDocument200JSONResponse{Body: h.knowDetailOut(i), Headers: gen.PutKnowledgeDocument200ResponseHeaders{
		ETag: ETag(i.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *KnowledgeHandlers) GetKnowledgeDocument(ctx context.Context, req gen.GetKnowledgeDocumentRequestObject) (gen.GetKnowledgeDocumentResponseObject, error) {
	d, err := h.knowSvc().GetDocument(ctx, req.KnowledgeId)
	if err != nil {
		return nil, err
	}
	return gen.GetKnowledgeDocument200ApplicationvndOpenxmlformatsOfficedocumentWordprocessingmlDocumentResponse{
		Body: h.downloadBody(ctx, d), ContentLength: d.Size, Headers: gen.GetKnowledgeDocument200ResponseHeaders{
			ContentDisposition: ContentDisposition(d.Title, ".docx"), ETag: ETag(d.Version),
			XContentTypeOptions: "nosniff", XRequestId: reqctx.RequestID(ctx),
		}}, nil
}

func (h *KnowledgeHandlers) downloadBody(ctx context.Context, d knowledge.StoredDocument) io.Reader {
	return httpx.ProgressBody(ctx, &abortOnError{ReadCloser: d.Body, ctx: ctx, h: h})
}

const mediaCacheControl = "private, max-age=86400"

func (h *KnowledgeHandlers) GetKnowledgeDocumentMedia(ctx context.Context, req gen.GetKnowledgeDocumentMediaRequestObject) (gen.GetKnowledgeDocumentMediaResponseObject, error) {
	m, err := h.knowSvc().GetDocumentMedia(ctx, req.KnowledgeId, req.Name)
	if err != nil {
		return nil, err
	}
	cc, disp := mediaCacheControl, "inline"
	hdr := gen.GetKnowledgeDocumentMedia200ResponseHeaders{CacheControl: &cc, ContentDisposition: &disp,
		XContentTypeOptions: "nosniff", XRequestId: reqctx.RequestID(ctx)}
	body, n := bytes.NewReader(m.Bytes), int64(len(m.Bytes))
	switch m.MediaType {
	case "image/png":
		return gen.GetKnowledgeDocumentMedia200ImagepngResponse{Body: body, Headers: hdr, ContentLength: n}, nil
	case "image/jpeg":
		return gen.GetKnowledgeDocumentMedia200ImagejpegResponse{Body: body, Headers: hdr, ContentLength: n}, nil
	case "image/gif":
		return gen.GetKnowledgeDocumentMedia200ImagegifResponse{Body: body, Headers: hdr, ContentLength: n}, nil
	case "image/webp":
		return gen.GetKnowledgeDocumentMedia200ImagewebpResponse{Body: body, Headers: hdr, ContentLength: n}, nil
	}
	return nil, apperr.ErrNotFound
}

type abortOnError struct {
	io.ReadCloser
	ctx context.Context //nolint:containedctx
	h   *KnowledgeHandlers
}

func (a *abortOnError) Read(b []byte) (int, error) {
	n, err := a.ReadCloser.Read(b)
	if err != nil && !errors.Is(err, io.EOF) {
		if a.h.Logger != nil {
			a.h.Logger.WarnContext(a.ctx, "knowledge document download aborted", slog.String("error", err.Error()))
		}
		panic(http.ErrAbortHandler)
	}
	return n, err
}

const (
	maxFilenameRunes = 80
	maxDisposition   = 1024
)

func ContentDisposition(title, ext string) string {
	name := strings.Map(func(r rune) rune {
		switch {
		case unicode.IsControl(r), r == '/', r == '\\', r == '"', r == ':', r == '*', r == '?', r == '<', r == '>', r == '|':
			return '_'
		}
		return r
	}, strings.TrimSpace(title))
	name = strings.Trim(name, ". ")
	for runes := min(utf8.RuneCountInString(name), maxFilenameRunes); ; runes -= 10 {
		n := truncRunes(name, max(runes, 0))
		if n == "" {
			n = "document"
		}
		v := "attachment; filename=\"" + asciiName(n) + ext + "\"; filename*=UTF-8''" + rfc5987(n+ext)
		if len(v) <= maxDisposition || runes <= 0 {
			return v
		}
	}
}

func truncRunes(s string, n int) string {
	i := 0
	for j := range s {
		if i == n {
			return strings.TrimSpace(s[:j])
		}
		i++
	}
	return s
}

func asciiName(s string) string {
	var b strings.Builder
	for _, r := range s {
		if r >= 0x20 && r < 0x7f && r != '"' && r != '\\' && r != '%' && r != ';' {
			b.WriteRune(r)
		} else {
			b.WriteByte('_')
		}
	}
	return b.String()
}

func rfc5987(s string) string {
	const attrChar = "!#$&+-.^_`|~"
	var b strings.Builder
	for _, c := range []byte(s) {
		if ('a' <= c && c <= 'z') || ('A' <= c && c <= 'Z') || ('0' <= c && c <= '9') || strings.IndexByte(attrChar, c) >= 0 {
			b.WriteByte(c)
		} else {
			fmt.Fprintf(&b, "%%%02X", c)
		}
	}
	return b.String()
}
