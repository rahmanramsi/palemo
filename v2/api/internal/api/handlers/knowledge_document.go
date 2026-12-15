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
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/docx"
	"github.com/palemo/palemo/v2/api/internal/knowledge"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
)

const DocumentUploadOperation = "putKnowledgeDocument"

const DocumentUploadTimeout = 2 * time.Minute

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

func (h *KnowledgeHandlers) PutKnowledgeDocument(ctx context.Context, req gen.PutKnowledgeDocumentRequestObject) (gen.PutKnowledgeDocumentResponseObject, error) {
	version, err := ParseIfMatch(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	r, ok := RequestFrom(ctx)
	if !ok {
		return nil, errEmptyBody
	}
	media, ok := documentMediaType(r.Header.Get("Content-Type"))
	if !ok {
		return nil, apperr.New(apperr.ErrUnsupportedMedia, httpx.CodeUnsupportedMedia,
			"Content-Type must be a .docx/.docm media type or application/octet-stream.")
	}
	i, err := h.knowSvc().PutDocument(ctx, req.KnowledgeId, version, knowledge.DocumentUpload{
		Autosave:          req.Params.Autosave != nil && *req.Params.Autosave,
		DeclaredMediaType: media, Body: req.Body, ContentLength: r.ContentLength, Logger: h.Logger,
	})
	if err != nil {
		return nil, err
	}
	return gen.PutKnowledgeDocument200JSONResponse{Body: knowDetailOut(i), Headers: gen.PutKnowledgeDocument200ResponseHeaders{
		ETag: ETag(i.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *KnowledgeHandlers) GetKnowledgeDocument(ctx context.Context, req gen.GetKnowledgeDocumentRequestObject) (gen.GetKnowledgeDocumentResponseObject, error) {
	d, err := h.knowSvc().GetDocument(ctx, req.KnowledgeId)
	if err != nil {
		return nil, err
	}
	ext := ".docx"
	if d.MediaType == docx.MediaDocm {
		ext = ".docm"
	}
	hdr := gen.GetKnowledgeDocument200ResponseHeaders{
		ContentDisposition: ContentDisposition(d.Title, ext), ETag: ETag(d.Version),
		XContentTypeOptions: "nosniff", XRequestId: reqctx.RequestID(ctx),
	}
	body := httpx.ProgressBody(ctx, &abortOnError{ReadCloser: d.Body, ctx: ctx, h: h})
	if d.MediaType == docx.MediaDocm {
		return gen.GetKnowledgeDocument200ApplicationvndMsWordDocumentMacroEnabled12Response{Body: body, Headers: hdr, ContentLength: d.Size}, nil
	}
	return gen.GetKnowledgeDocument200ApplicationvndOpenxmlformatsOfficedocumentWordprocessingmlDocumentResponse{Body: body, Headers: hdr, ContentLength: d.Size}, nil
}

const mediaCacheControl = "private, max-age=86400"

func mediaVersion(v string) bool {
	if len(v) != knowledge.MediaVersionLen {
		return false
	}
	for i := range len(v) {
		if c := v[i]; (c < '0' || c > '9') && (c < 'a' || c > 'f') {
			return false
		}
	}
	return true
}

func (h *KnowledgeHandlers) GetKnowledgeDocumentMedia(ctx context.Context, req gen.GetKnowledgeDocumentMediaRequestObject) (gen.GetKnowledgeDocumentMediaResponseObject, error) {
	if !mediaVersion(req.Params.V) {
		return nil, errParam("v", "Must be 16 lowercase hexadecimal characters.")
	}
	m, err := h.knowSvc().GetDocumentMedia(ctx, req.KnowledgeId, req.Name, req.Params.V)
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

func DocumentDeadlines(basePath string) func(http.Handler) http.Handler {
	put := http.MethodPut + " " + basePath + "/knowledge/{knowledge_id}/document"
	get := http.MethodGet + " " + basePath + "/knowledge/{knowledge_id}/document"
	getVersion := http.MethodGet + " " + basePath + "/knowledge/{knowledge_id}/document/versions/{version_id}/file"
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			switch r.Pattern {
			case put:
				rc := http.NewResponseController(w)
				now := time.Now()
				_ = rc.SetReadDeadline(now.Add(DocumentUploadTimeout))
				_ = rc.SetWriteDeadline(now.Add(DocumentUploadTimeout + 15*time.Second))
			case get, getVersion:
				r = r.WithContext(httpx.WithResponseWriter(r.Context(), w))
			}
			next.ServeHTTP(w, r)
		})
	}
}
