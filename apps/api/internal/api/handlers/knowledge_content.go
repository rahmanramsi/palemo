package handlers

import (
	"context"
	"encoding/json/v2"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
	"uuid"

	"github.com/oapi-codegen/nullable"

	"github.com/palemo/palemo/api/internal/api/gen"
	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/idempotency"
	"github.com/palemo/palemo/api/internal/knowledge"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/httpx"
	"github.com/palemo/palemo/api/internal/platform/reqctx"
	"github.com/palemo/palemo/api/internal/richdoc"
)

const (
	contentSaveOperation = "putKnowledgeDocumentContent"
	pictureAddOperation  = "addKnowledgeDocumentMedia"

	DocumentUploadTimeout     = 2 * time.Minute
	documentConversionTimeout = time.Minute
)

type KnowledgeRoutes struct {
	Timeouts   map[string]time.Duration
	BodyLimits map[string]int64
	RawBody    []string
	streamed   map[string]bool
}

func KnowledgeDocumentRoutes(basePath string) KnowledgeRoutes {
	document := basePath + "/knowledge/{knowledge_id}/document"
	version := document + "/versions/{version_id}"
	put, get := http.MethodPut+" "+document, http.MethodGet+" "+document
	putContent, getContent := http.MethodPut+" "+document+"/content", http.MethodGet+" "+document+"/content"
	addPicture := http.MethodPost + " " + document + "/media"
	importNew := http.MethodPost + " " + basePath + "/knowledge/import"
	versionFile, versionContent := http.MethodGet+" "+version+"/file", http.MethodGet+" "+version+"/content"
	versionOriginal := http.MethodGet + " " + version + "/original"
	return KnowledgeRoutes{
		Timeouts: map[string]time.Duration{
			put: DocumentUploadTimeout, putContent: DocumentUploadTimeout, addPicture: DocumentUploadTimeout, importNew: DocumentUploadTimeout,
			get: documentConversionTimeout, versionFile: documentConversionTimeout,
		},
		BodyLimits: map[string]int64{
			put:        operationBodyLimits[DocumentUploadOperation],
			putContent: operationBodyLimits[contentSaveOperation],
			addPicture: operationBodyLimits[pictureAddOperation],
			importNew:  operationBodyLimits[knowledgeImportOperation],
		},
		RawBody:  []string{put, addPicture, importNew},
		streamed: map[string]bool{get: true, getContent: true, versionFile: true, versionContent: true, versionOriginal: true},
	}
}

func DocumentDeadlines(basePath string) func(http.Handler) http.Handler {
	routes := KnowledgeDocumentRoutes(basePath)
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if limit, ok := routes.Timeouts[r.Pattern]; ok {
				rc := http.NewResponseController(w)
				now := time.Now()
				_ = rc.SetReadDeadline(now.Add(limit))
				_ = rc.SetWriteDeadline(now.Add(limit + 15*time.Second))
			}
			if routes.streamed[r.Pattern] {
				r = r.WithContext(httpx.WithResponseWriter(r.Context(), w))
			}
			next.ServeHTTP(w, r)
		})
	}
}

type ContentWriter interface {
	RequireContentWrite(ctx context.Context, knowledgeID uuid.UUID) error
}

func (h *KnowledgeHandlers) RequireContentWrite(ctx context.Context, knowledgeID uuid.UUID) error {
	return h.knowSvc().RequireContentWrite(ctx, knowledgeID)
}

func ContentSaveBudget(basePath string, writer ContentWriter, logger *slog.Logger) func(http.Handler) http.Handler {
	save := http.MethodPut + " " + basePath + "/knowledge/{knowledge_id}/document/content"
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			p, ok := authz.PrincipalFrom(r.Context())
			if r.Pattern != save || !ok {
				next.ServeHTTP(w, r)
				return
			}
			id, err := uuid.Parse(r.PathValue("knowledge_id"))
			if err != nil {
				next.ServeHTTP(w, r)
				return
			}
			if err := writer.RequireContentWrite(r.Context(), id); err != nil {
				httpx.WriteError(w, r, logger, err)
				return
			}
			slot, err := knowledge.ReserveContentSave(r.Context(), p.TenantID, p.UserID, r.ContentLength)
			if err != nil {
				httpx.WriteError(w, r, logger, err)
				return
			}
			defer slot.Release()
			rc, now := http.NewResponseController(w), time.Now()
			_ = rc.SetReadDeadline(now.Add(min(slot.BodyTime, DocumentUploadTimeout)))
			_ = rc.SetWriteDeadline(now.Add(DocumentUploadTimeout + 15*time.Second))
			next.ServeHTTP(w, r)
		})
	}
}

func (d *Deps) commitStaged(ctx context.Context, sum []byte, commit func(context.Context) (any, error), committed, discard func()) (any, error) {
	stored := false
	tracked := func(ctx context.Context) (any, error) {
		resp, err := commit(ctx)
		stored = err == nil
		return resp, err
	}
	def, ok := idempotency.DeferredFrom(ctx)
	if !ok {
		resp, err := tracked(ctx)
		if err != nil {
			discard()
			return nil, err
		}
		committed()
		return resp, nil
	}
	_, err := def.Run(ctx, sum, tracked)
	switch {
	case !stored:
		discard()
	case err == nil:
		committed()
	}
	return nil, err
}

func committedResponse[T any](resp any) (T, error) {
	out, ok := resp.(T)
	if !ok {
		return out, errors.New("handlers: unexpected response of a committed upload")
	}
	return out, nil
}

func knowConversionOut(c *knowledge.Conversion) nullable.Nullable[gen.KnowledgeConversion] {
	if c == nil {
		return nullable.NewNullNullable[gen.KnowledgeConversion]()
	}
	losses := make([]gen.KnowledgeConversionLoss, 0, len(c.Losses))
	for _, l := range c.Losses {
		losses = append(losses, gen.KnowledgeConversionLoss{Code: l.Code, Effect: gen.KnowledgeConversionLossEffect(l.Effect), Count: l.Count})
	}
	return nullable.NewNullableWithValue(gen.KnowledgeConversion{Losses: losses, Original: gen.KnowledgeOriginalFile{
		MediaType: gen.KnowledgeOriginalFileMediaType(c.Original.MediaType), SizeBytes: c.Original.SizeBytes, Sha256: c.Original.SHA256}})
}

type storedContentResponse struct {
	etag       string
	requestID  string
	head, tail []byte
	size       int64
	body       io.ReadCloser
}

func (h *KnowledgeHandlers) storedContent(ctx context.Context, c knowledge.StoredContent) (storedContentResponse, error) {
	tail, err := json.Marshal(struct {
		VersionID     any `json:"version_id"`
		VersionNumber any `json:"version_number"`
		Conversion    any `json:"conversion"`
	}{nullableOf(c.VersionID), nullableOf(c.VersionNumber), knowConversionOut(c.Conversion)}, httpx.MarshalOptions)
	if err != nil {
		_ = c.Body.Close()
		return storedContentResponse{}, err
	}
	tail[0] = ','
	head := []byte(`{"content":`)
	return storedContentResponse{requestID: reqctx.RequestID(ctx), head: head, tail: tail, size: int64(len(head)+len(tail)) + c.Size,
		body: httpx.ProgressBody(ctx, &abortOnError{ReadCloser: c.Body, ctx: ctx, h: h})}, nil
}

func (r storedContentResponse) write(w http.ResponseWriter) error {
	defer r.body.Close()
	h := w.Header()
	h.Set("Content-Type", "application/json")
	h.Set("Content-Length", strconv.FormatInt(r.size, 10))
	h.Set("X-Request-Id", r.requestID)
	if r.etag != "" {
		h.Set("ETag", r.etag)
	}
	w.WriteHeader(http.StatusOK)
	if _, err := w.Write(r.head); err != nil {
		return err
	}
	if _, err := io.Copy(w, r.body); err != nil {
		return err
	}
	_, err := w.Write(r.tail)
	return err
}

func (r storedContentResponse) VisitGetKnowledgeDocumentContentResponse(w http.ResponseWriter) error {
	return r.write(w)
}

func (r storedContentResponse) VisitGetKnowledgeDocumentVersionContentResponse(w http.ResponseWriter) error {
	return r.write(w)
}

func (h *KnowledgeHandlers) GetKnowledgeDocumentContent(ctx context.Context, req gen.GetKnowledgeDocumentContentRequestObject) (gen.GetKnowledgeDocumentContentResponseObject, error) {
	c, err := h.knowSvc().GetContent(ctx, req.KnowledgeId)
	if err != nil {
		return nil, err
	}
	out, err := h.storedContent(ctx, c)
	out.etag = ETag(c.ItemVersion)
	return out, err
}

func (h *KnowledgeHandlers) GetKnowledgeDocumentVersionContent(ctx context.Context, req gen.GetKnowledgeDocumentVersionContentRequestObject) (gen.GetKnowledgeDocumentVersionContentResponseObject, error) {
	c, err := h.knowSvc().GetVersionContent(ctx, req.KnowledgeId, req.VersionId)
	if err != nil {
		return nil, err
	}
	return h.storedContent(ctx, c)
}

func (h *KnowledgeHandlers) PutKnowledgeDocumentContent(ctx context.Context, req gen.PutKnowledgeDocumentContentRequestObject) (gen.PutKnowledgeDocumentContentResponseObject, error) {
	version, err := ParseIfMatch(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	if req.Body == nil {
		return nil, errEmptyBody
	}
	i, err := h.knowSvc().PutContent(ctx, req.KnowledgeId, version, knowledge.ContentSave{
		Autosave: req.Params.Autosave != nil && *req.Params.Autosave, Content: *req.Body, Logger: h.Logger})
	if err != nil {
		return nil, err
	}
	return gen.PutKnowledgeDocumentContent200JSONResponse{Body: h.knowDetailOut(i), Headers: gen.PutKnowledgeDocumentContent200ResponseHeaders{
		ETag: ETag(i.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *KnowledgeHandlers) AddKnowledgeDocumentMedia(ctx context.Context, req gen.AddKnowledgeDocumentMediaRequestObject) (gen.AddKnowledgeDocumentMediaResponseObject, error) {
	length := int64(-1)
	if r, ok := RequestFrom(ctx); ok {
		length = r.ContentLength
	}
	svc := h.knowSvc()
	st, err := svc.StagePicture(ctx, req.KnowledgeId, req.Body, length)
	if err != nil {
		return nil, err
	}
	resp, err := h.commitStaged(ctx, st.SHA256, func(ctx context.Context) (any, error) {
		p, err := svc.CommitPicture(ctx, st)
		if err != nil {
			return nil, err
		}
		return gen.AddKnowledgeDocumentMedia201JSONResponse{Body: gen.KnowledgeDocumentMedia{Name: p.Name,
			MediaType: gen.KnowledgeDocumentMediaMediaType(p.MediaType), SizeBytes: p.Size},
			Headers: gen.AddKnowledgeDocumentMedia201ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
	}, func() { svc.PictureCommitted(ctx, st) }, func() { svc.DiscardPicture(ctx, st) })
	if err != nil || resp == nil {
		return nil, err
	}
	return committedResponse[gen.AddKnowledgeDocumentMediaResponseObject](resp)
}

func commentText(v *apperr.ValidationError, field, s string, maxRunes int) string {
	switch {
	case strings.TrimSpace(s) == "":
		v.Add(field, "required", "Must not be empty.")
	case utf8.RuneCountInString(s) > maxRunes:
		v.Add(field, "too_long", "Too long.")
	case !utf8.ValidString(s) || hasControl(s):
		v.Add(field, "invalid_format", "Must be plain text.")
	}
	return s
}

func (h *KnowledgeHandlers) CreateKnowledgeComment(ctx context.Context, req gen.CreateKnowledgeCommentRequestObject) (gen.CreateKnowledgeCommentResponseObject, error) {
	if req.Body == nil {
		return nil, errEmptyBody
	}
	v := &apperr.ValidationError{}
	in := knowledge.NewComment{GroupID: req.Body.GroupId,
		Anchor: commentText(v, "anchor_text", strings.Join(strings.Fields(req.Body.AnchorText), " "), knowledge.MaxCommentAnchor),
		Text:   commentText(v, "text", strings.TrimSpace(req.Body.Text), knowledge.MaxCommentText)}
	if in.Passage = knowPassageIn(v, req.Body.Passage); in.Passage != nil {
		in.Anchor = knowledge.AnchorOf(in.Passage.Exact)
	}
	if !richdoc.ValidGroup(in.GroupID) {
		v.Add("group_id", "invalid_format", "Must be 1 to 64 letters, digits, underscores or hyphens, and not a reserved name.")
	}
	if err := v.OrNil(); err != nil {
		return nil, err
	}
	c, err := h.knowSvc().CreateComment(ctx, req.KnowledgeId, in)
	if err != nil {
		return nil, err
	}
	return gen.CreateKnowledgeComment201JSONResponse{Body: knowCommentOut(c), Headers: gen.CreateKnowledgeComment201ResponseHeaders{
		ETag: ETag(c.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func commentTextOf(body *gen.KnowledgeCommentText) (string, error) {
	if body == nil {
		return "", errEmptyBody
	}
	v := &apperr.ValidationError{}
	text := commentText(v, "text", strings.TrimSpace(body.Text), knowledge.MaxCommentText)
	return text, v.OrNil()
}

func (h *KnowledgeHandlers) CreateKnowledgeCommentReply(ctx context.Context, req gen.CreateKnowledgeCommentReplyRequestObject) (gen.CreateKnowledgeCommentReplyResponseObject, error) {
	text, err := commentTextOf(req.Body)
	if err != nil {
		return nil, err
	}
	c, err := h.knowSvc().ReplyToComment(ctx, req.KnowledgeId, req.CommentId, text)
	if err != nil {
		return nil, err
	}
	return gen.CreateKnowledgeCommentReply201JSONResponse{Body: knowCommentOut(c), Headers: gen.CreateKnowledgeCommentReply201ResponseHeaders{
		ETag: ETag(c.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *KnowledgeHandlers) UpdateKnowledgeComment(ctx context.Context, req gen.UpdateKnowledgeCommentRequestObject) (gen.UpdateKnowledgeCommentResponseObject, error) {
	version, err := ParseIfMatch(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	text, err := commentTextOf(req.Body)
	if err != nil {
		return nil, err
	}
	c, err := h.knowSvc().EditComment(ctx, req.KnowledgeId, req.CommentId, version, text)
	if err != nil {
		return nil, err
	}
	return gen.UpdateKnowledgeComment200JSONResponse{Body: knowCommentOut(c), Headers: gen.UpdateKnowledgeComment200ResponseHeaders{
		ETag: ETag(c.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *KnowledgeHandlers) DeleteKnowledgeComment(ctx context.Context, req gen.DeleteKnowledgeCommentRequestObject) (gen.DeleteKnowledgeCommentResponseObject, error) {
	version, err := projIfMatchOptional(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	if err := h.knowSvc().DeleteComment(ctx, req.KnowledgeId, req.CommentId, version); err != nil {
		return nil, err
	}
	return gen.DeleteKnowledgeComment204Response{Headers: gen.NoContentResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *KnowledgeHandlers) ResolveKnowledgeComment(ctx context.Context, req gen.ResolveKnowledgeCommentRequestObject) (gen.ResolveKnowledgeCommentResponseObject, error) {
	c, err := h.knowSvc().SetCommentResolved(ctx, req.KnowledgeId, req.CommentId, true)
	if err != nil {
		return nil, err
	}
	return gen.ResolveKnowledgeComment200JSONResponse{Body: knowCommentOut(c), Headers: gen.ResolveKnowledgeComment200ResponseHeaders{
		ETag: ETag(c.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *KnowledgeHandlers) ReopenKnowledgeComment(ctx context.Context, req gen.ReopenKnowledgeCommentRequestObject) (gen.ReopenKnowledgeCommentResponseObject, error) {
	c, err := h.knowSvc().SetCommentResolved(ctx, req.KnowledgeId, req.CommentId, false)
	if err != nil {
		return nil, err
	}
	return gen.ReopenKnowledgeComment200JSONResponse{Body: knowCommentOut(c), Headers: gen.ReopenKnowledgeComment200ResponseHeaders{
		ETag: ETag(c.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}
