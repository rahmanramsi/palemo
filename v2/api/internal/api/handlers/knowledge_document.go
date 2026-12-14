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

// Knowledge documents (owner decision 2026-12-13 #3): getKnowledgeDocument,
// putKnowledgeDocument. The body is a raw .docx/.docm file; the generated
// request declares only the .docx media type (oapi-codegen cannot model
// several raw binary types), so Content-Type is read from the request.

// DocumentUploadOperation is the operationId with the large raw body: the
// server exempts it from the JSON-only check and gives it
// docx.MaxDocumentBytes (global and per-operation body limits) and
// DocumentUploadTimeout.
const DocumentUploadOperation = "putKnowledgeDocument"

// DocumentUploadTimeout is the request deadline of a document upload, also
// used to extend the connection read/write deadlines for that request only
// (a 50 MiB body at a few MB/s does not fit the server-wide 15 s ReadTimeout).
const DocumentUploadTimeout = 2 * time.Minute

// documentMediaType maps the request Content-Type: .docx / .docm media types
// as declared, application/octet-stream → "" (detected from the package).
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

// PutKnowledgeDocument stores or replaces the item's document (If-Match).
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
		DeclaredMediaType: media, Body: req.Body, ContentLength: r.ContentLength, Logger: h.Logger,
	})
	if err != nil {
		return nil, err
	}
	return gen.PutKnowledgeDocument200JSONResponse{Body: knowDetailOut(i), Headers: gen.PutKnowledgeDocument200ResponseHeaders{
		ETag: ETag(i.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

// GetKnowledgeDocument downloads the stored bytes (always an attachment).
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

// mediaCacheControl: the URL carries the document fingerprint (`v`), so a
// cached picture is never stale; private because it is access-controlled.
const mediaCacheControl = "private, max-age=86400"

// mediaVersion checks the `v` pattern ^[0-9a-f]{16}$ (400 otherwise).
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

// GetKnowledgeDocumentMedia serves one picture of the reading view
// (knowledge.GetDocumentMedia: same read rule as getKnowledge, 404
// otherwise). Content-Type is the sniffed type; the global no-store header
// is replaced by mediaCacheControl.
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

// abortOnError aborts the connection when the streamed body fails after the
// status line was committed (document replaced meanwhile, database error):
// the client sees a short body against Content-Length instead of a problem
// document appended to the file.
type abortOnError struct {
	io.ReadCloser
	ctx context.Context //nolint:containedctx // logging context of the streamed response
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

// Content-Disposition file names (RFC 6266 + RFC 5987): an ASCII fallback
// `filename` and the UTF-8 `filename*`; always an attachment.
const (
	maxFilenameRunes = 80
	maxDisposition   = 1024 // openapi.yaml ContentDispositionAttachment maxLength
)

// ContentDisposition builds `attachment; filename="…"; filename*=UTF-8”…`
// from a title: control characters, path separators and quotes are
// replaced, the name is shortened, and an empty name becomes "document".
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

// asciiName keeps printable ASCII except backslash and quote; anything
// else becomes '_'.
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

// rfc5987 percent-encodes everything outside attr-char.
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

// DocumentDeadlines is a generated-route middleware for the document
// routes. Upload: extends the connection read/write deadlines for that
// request only (the server-wide ReadTimeout is sized for JSON bodies).
// Download: exposes the ResponseWriter to the handler (httpx.ProgressBody),
// whose body extends the write deadline while the client keeps reading. It
// runs after session resolution, so only authenticated requests get longer
// deadlines.
func DocumentDeadlines(basePath string) func(http.Handler) http.Handler {
	put := http.MethodPut + " " + basePath + "/knowledge/{knowledge_id}/document"
	get := http.MethodGet + " " + basePath + "/knowledge/{knowledge_id}/document"
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			switch r.Pattern {
			case put:
				rc := http.NewResponseController(w)
				now := time.Now()
				_ = rc.SetReadDeadline(now.Add(DocumentUploadTimeout))
				_ = rc.SetWriteDeadline(now.Add(DocumentUploadTimeout + 15*time.Second))
			case get:
				r = r.WithContext(httpx.WithResponseWriter(r.Context(), w))
			}
			next.ServeHTTP(w, r)
		})
	}
}
