package handlers

import (
	"context"
	"slices"
	"strings"
	"time"
	"unicode/utf8"
	"uuid"

	"github.com/oapi-codegen/nullable"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/docx"
	"github.com/palemo/palemo/v2/api/internal/knowledge"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/intconv"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
)

type KnowledgeHandlers struct {
	*Deps
}

func (h *KnowledgeHandlers) knowSvc() *knowledge.Service {
	return &knowledge.Service{InTx: h.InTx, Store: h.ObjectStore, Logger: h.Logger}
}

func knowItemOut(i knowledge.Item) gen.KnowledgeItem {
	return gen.KnowledgeItem{
		Id: i.ID, DivisionId: i.DivisionID, DivisionName: i.DivisionName,
		Author: gen.UserSummary{Id: i.AuthorID, Name: i.AuthorName}, Kind: gen.KnowledgeKind(i.Kind),
		Title: i.Title, Version: i.Version, DisplayVersion: i.DisplayVersion(),
		CreatedAt: i.CreatedAt, UpdatedAt: i.UpdatedAt, SharesCount: i.SharesCount,
		Format: gen.KnowledgeFormat(i.Format), Status: gen.KnowledgeStatus(i.Status), OpenCommentCount: i.OpenCommentCount,
	}
}

func knowDetailOut(i knowledge.Item) gen.KnowledgeDetail {
	shares := make([]gen.KnowledgeShare, 0, len(i.Shares))
	for _, s := range i.Shares {
		shares = append(shares, gen.KnowledgeShare{Type: gen.KnowledgeShareType(s.Type), Id: s.ID, Name: s.Name})
	}
	return gen.KnowledgeDetail{
		Id: i.ID, DivisionId: i.DivisionID, DivisionName: i.DivisionName,
		Author: gen.UserSummary{Id: i.AuthorID, Name: i.AuthorName}, Kind: gen.KnowledgeKind(i.Kind),
		Title: i.Title, BodyMarkdown: i.Body, Shares: shares, CanEdit: i.CanEdit, Version: i.Version,
		DisplayVersion: i.DisplayVersion(), CreatedAt: i.CreatedAt, UpdatedAt: i.UpdatedAt, Permissions: knowPerms(i),
		Format: gen.KnowledgeFormat(i.Format), Document: knowDocumentOut(i.Document), Reading: knowReadingOut(i),

		Status: gen.KnowledgeStatus(i.Status), PublishedAt: nullableTime(i.PublishedAt), WorkingCopy: knowWorkingOut(i.Working),
		UpdatedBy: knowEditorOut(i), OpenCommentCount: i.OpenCommentCount,
	}
}

func knowEditorOut(i knowledge.Item) gen.UserSummary {
	if i.EditorName == "" {
		return gen.UserSummary{Id: i.AuthorID, Name: i.AuthorName}
	}
	return gen.UserSummary{Id: i.EditorID, Name: i.EditorName}
}

func nullableTime(t *time.Time) nullable.Nullable[time.Time] {
	if t == nil {
		return nullable.NewNullNullable[time.Time]()
	}
	return nullable.NewNullableWithValue(*t)
}

func knowWorkingOut(w *knowledge.Working) nullable.Nullable[gen.KnowledgeWorkingCopy] {
	if w == nil {
		return nullable.NewNullNullable[gen.KnowledgeWorkingCopy]()
	}
	return nullable.NewNullableWithValue(gen.KnowledgeWorkingCopy{
		MediaType: gen.KnowledgeDocumentMediaType(w.MediaType), SizeBytes: w.SizeBytes, Sha256: w.SHA256,
		ExtractionStatus: gen.KnowledgeExtractionStatus(w.ExtractionStatus), StartedAt: w.StartedAt,
		UpdatedAt: w.UpdatedAt, UpdatedBy: w.UpdatedBy,
	})
}

func knowDocumentOut(d *knowledge.Document) nullable.Nullable[gen.KnowledgeDocument] {
	if d == nil {
		return nullable.NewNullNullable[gen.KnowledgeDocument]()
	}
	return nullable.NewNullableWithValue(gen.KnowledgeDocument{
		VersionId: d.VersionID, VersionNumber: d.VersionNumber,
		MediaType: gen.KnowledgeDocumentMediaType(d.MediaType), SizeBytes: d.SizeBytes, Sha256: d.SHA256,
		UpdatedAt: d.UpdatedAt, UpdatedBy: d.UpdatedBy, ExtractionStatus: gen.KnowledgeExtractionStatus(d.ExtractionStatus),
	})
}

const pictureBlockType = gen.Paragraph

func knowReadingOut(i knowledge.Item) nullable.Nullable[gen.KnowledgeReading] {
	sha := i.ContentSHA256()
	if sha == "" {
		return readingOut(nil, nil)
	}
	base := apiBase + "/knowledge/" + i.ID.String() + "/document/media/"
	v := "?v=" + knowledge.MediaVersion(sha)
	return readingOut(i.Reading, func(name string) string { return base + name + v })
}

func readingOut(r *docx.Reading, src func(name string) string) nullable.Nullable[gen.KnowledgeReading] {
	if r == nil {
		return nullable.NewNullNullable[gen.KnowledgeReading]()
	}
	blocks := make([]gen.KnowledgeReadingBlock, 0, len(r.Blocks))
	for _, b := range r.Blocks {
		inl := make([]gen.KnowledgeReadingInline, 0, len(b.Inlines))
		for _, in := range b.Inlines {
			href := nullable.NewNullNullable[string]()
			if in.Href != nil {
				href = nullable.NewNullableWithValue(*in.Href)
			}
			inl = append(inl, gen.KnowledgeReadingInline{Text: in.Text, Href: href})
		}
		rows := b.Rows
		if rows == nil {
			rows = [][]string{}
		}
		img := nullable.NewNullNullable[gen.KnowledgeReadingImage]()
		typ := gen.KnowledgeReadingBlockType(b.Type)
		if b.Type == docx.BlockImage {
			if b.Image == nil || src == nil || !docx.ValidMediaName(b.Image.Name) {
				continue
			}
			img = nullable.NewNullableWithValue(knowImageOut(*b.Image, src(b.Image.Name)))
			typ = pictureBlockType
			inl = []gen.KnowledgeReadingInline{}
		}
		blocks = append(blocks, gen.KnowledgeReadingBlock{Type: typ,
			Level: intconv.SaturateInt32(min(max(b.Level, 0), 9)), Ordered: b.Ordered, Inlines: inl, Rows: rows, Image: img})
	}
	return nullable.NewNullableWithValue(gen.KnowledgeReading{Blocks: blocks, Truncated: r.Truncated})
}

func knowImageOut(im docx.Image, src string) gen.KnowledgeReadingImage {
	out := gen.KnowledgeReadingImage{
		Name: im.Name, Src: src,
		Alt: nullable.NewNullNullable[string](), Width: nullable.NewNullNullable[int32](), Height: nullable.NewNullNullable[int32](),
	}
	if im.Alt != nil {
		out.Alt = nullable.NewNullableWithValue(*im.Alt)
	}
	if im.Width != nil {
		out.Width = nullable.NewNullableWithValue(*im.Width)
	}
	if im.Height != nil {
		out.Height = nullable.NewNullableWithValue(*im.Height)
	}
	return out
}

func knowKind(v *apperr.ValidationError, k gen.KnowledgeKind) string {
	s := string(k)
	if !slices.Contains(knowledge.Kinds, s) {
		v.Add("kind", "not_allowed", "Unknown kind.")
	}
	return s
}

func knowBody(v *apperr.ValidationError, s string) string {
	switch {
	case len(s) > knowledge.MaxBodyBytes:
		v.Add("body_markdown", "too_long", "At most 65536 bytes.")
	case !utf8.ValidString(s) || strings.ContainsRune(s, 0):
		v.Add("body_markdown", "invalid_format", "Must be valid UTF-8 text without NUL characters.")
	}
	return s
}

func knowShares(v *apperr.ValidationError, in []gen.KnowledgeShareInput) []knowledge.ShareInput {
	if len(in) > knowledge.MaxShares {
		v.Add("shares", "too_many", "At most 50 shares.")
		return nil
	}
	out := make([]knowledge.ShareInput, 0, len(in))
	seen := make(map[string]struct{}, len(in))
	for i, s := range in {
		f := apperr.Index("shares", i)
		t := string(s.Type)
		if t != knowledge.ShareDivision && t != knowledge.ShareTeam {
			v.Add(f+".type", "not_allowed", "Must be division or team.")
			continue
		}
		key := t + ":" + s.Id.String()
		if _, dup := seen[key]; dup || s.Id == uuid.Nil() {
			v.Add(f+".id", "not_allowed", "Duplicate or empty id.")
			continue
		}
		seen[key] = struct{}{}
		out = append(out, knowledge.ShareInput{Type: t, ID: s.Id})
	}
	return out
}

func (h *KnowledgeHandlers) ListKnowledge(ctx context.Context, req gen.ListKnowledgeRequestObject) (gen.ListKnowledgeResponseObject, error) {
	lq, err := listQuery(req.Params.Cursor, req.Params.Limit)
	if err != nil {
		return nil, err
	}
	f := knowledge.ListFilter{Cursor: lq.Cursor, Limit: lq.Limit, OpenCommentsOnly: req.Params.HasOpenComments != nil && *req.Params.HasOpenComments}
	if st := req.Params.Status; st != nil {
		if !st.Valid() {
			return nil, errParam("status", "status must be draft or published.")
		}
		v := string(*st)
		f.Status = &v
	}
	if req.Params.Kind != nil {
		k := string(*req.Params.Kind)
		if !slices.Contains(knowledge.Kinds, k) {
			return nil, errParam("kind", "Unknown kind.")
		}
		f.Kind = &k
	}
	if f.Q, err = knowQuery(req.Params.Q); err != nil {
		return nil, err
	}
	page, err := h.knowSvc().ListKnowledge(ctx, f)
	if err != nil {
		return nil, err
	}
	next, prev := pageCursors(page)
	return gen.ListKnowledge200JSONResponse{Body: gen.KnowledgeList{
		Items: mapItems(page.Items, knowItemOut), NextCursor: next, PrevCursor: prev,
	}, Headers: gen.ListKnowledge200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func knowQuery(q *string) (*string, error) {
	if q == nil {
		return nil, nil
	}
	s := strings.TrimSpace(*q)
	if s == "" || utf8.RuneCountInString(s) > knowledge.MaxQuery || !utf8.ValidString(s) || hasControl(s) {
		return nil, errParam("q", "q must be 1 to 200 characters.")
	}
	return &s, nil
}

func (h *KnowledgeHandlers) ListSharedKnowledge(ctx context.Context, req gen.ListSharedKnowledgeRequestObject) (gen.ListSharedKnowledgeResponseObject, error) {
	lq, err := listQuery(req.Params.Cursor, req.Params.Limit)
	if err != nil {
		return nil, err
	}
	f := knowledge.SharedFilter{Cursor: lq.Cursor, Limit: lq.Limit}
	if f.Q, err = knowQuery(req.Params.Q); err != nil {
		return nil, err
	}
	page, err := h.knowSvc().ListShared(ctx, f)
	if err != nil {
		return nil, err
	}
	next, prev := pageCursors(page)
	return gen.ListSharedKnowledge200JSONResponse{Body: gen.KnowledgeList{
		Items: mapItems(page.Items, knowItemOut), NextCursor: next, PrevCursor: prev,
	}, Headers: gen.ListSharedKnowledge200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *KnowledgeHandlers) ListShareTargets(ctx context.Context, req gen.ListShareTargetsRequestObject) (gen.ListShareTargetsResponseObject, error) {
	pr := req.Params
	lq, err := listQuery(pr.Cursor, pr.Limit)
	if err != nil {
		return nil, err
	}
	f := knowledge.TargetFilter{Cursor: lq.Cursor, Limit: lq.Limit}
	if pr.Type != nil {
		if !pr.Type.Valid() {
			return nil, errParam("type", "type must be division or team.")
		}
		f.Type = string(*pr.Type)
	}
	if pr.Q != nil {
		s := strings.TrimSpace(*pr.Q)
		if s == "" || utf8.RuneCountInString(s) > knowledge.MaxTargetQuery || !utf8.ValidString(s) || hasControl(s) {
			return nil, errParam("q", "q must be 1 to 100 characters.")
		}
		f.Q = &s
	}
	page, err := h.knowSvc().ListShareTargets(ctx, f)
	if err != nil {
		return nil, err
	}
	next, prev := pageCursors(page)
	return gen.ListShareTargets200JSONResponse{Body: gen.ShareTargetList{
		Items: mapItems(page.Items, shareTargetOut), NextCursor: next, PrevCursor: prev,
	}, Headers: gen.ListShareTargets200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func shareTargetOut(t knowledge.ShareTarget) gen.ShareTarget {
	return gen.ShareTarget{Type: gen.KnowledgeShareType(t.Type), Id: t.ID, Name: t.Name, DivisionId: nullableOf(t.DivisionID)}
}

func (h *KnowledgeHandlers) GetKnowledge(ctx context.Context, req gen.GetKnowledgeRequestObject) (gen.GetKnowledgeResponseObject, error) {
	i, err := h.knowSvc().GetKnowledge(ctx, req.KnowledgeId)
	if err != nil {
		return nil, err
	}
	return gen.GetKnowledge200JSONResponse{Body: knowDetailOut(i), Headers: gen.GetKnowledge200ResponseHeaders{
		ETag: ETag(i.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *KnowledgeHandlers) CreateKnowledge(ctx context.Context, req gen.CreateKnowledgeRequestObject) (gen.CreateKnowledgeResponseObject, error) {
	if req.Body == nil {
		return nil, errEmptyBody
	}
	b := req.Body
	v := &apperr.ValidationError{}
	in := knowledge.CreateInput{DivisionID: b.DivisionId, Body: knowBody(v, optString(b.BodyMarkdown)),
		Locale: acceptLanguage(ctx)}
	if b.Kind != nil {
		in.Kind = knowKind(v, *b.Kind)
	}
	if b.Title != nil {
		in.Title = requiredName(v, "title", *b.Title, knowledge.MaxTitle)
	}
	if b.Status != nil {
		if !b.Status.Valid() {
			v.Add("status", "not_allowed", "Must be draft or published.")
		}
		in.Status = string(*b.Status)
	}
	if in.DivisionID == uuid.Nil() {
		v.Add("division_id", "required", "Required.")
	}
	if b.Shares != nil {
		in.Shares = knowShares(v, *b.Shares)
	}
	if err := v.OrNil(); err != nil {
		return nil, err
	}
	i, err := h.knowSvc().CreateKnowledge(ctx, in)
	if err != nil {
		return nil, err
	}
	return gen.CreateKnowledge201JSONResponse{Body: knowDetailOut(i), Headers: gen.CreateKnowledge201ResponseHeaders{
		ETag: ETag(i.Version), Location: apiBase + "/knowledge/" + i.ID.String(), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *KnowledgeHandlers) UpdateKnowledge(ctx context.Context, req gen.UpdateKnowledgeRequestObject) (gen.UpdateKnowledgeResponseObject, error) {
	version, err := ParseIfMatch(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	if req.Body == nil {
		return nil, errEmptyBody
	}
	b := req.Body
	if b.Kind == nil && b.Title == nil && b.BodyMarkdown == nil && b.Shares == nil && b.Status == nil {
		return nil, errNoFields()
	}
	v := &apperr.ValidationError{}
	var in knowledge.Patch
	if b.Status != nil {
		if *b.Status != gen.KnowledgeUpdateStatusPublished {
			v.Add("status", "not_allowed", "Must be published.")
		}
		in.Publish = true
	}
	if b.Kind != nil {
		k := knowKind(v, *b.Kind)
		in.Kind = &k
	}
	if b.Title != nil {
		t := requiredName(v, "title", *b.Title, knowledge.MaxTitle)
		in.Title = &t
	}
	if b.BodyMarkdown != nil {
		s := knowBody(v, *b.BodyMarkdown)
		in.Body = &s
	}
	if b.Shares != nil {
		s := knowShares(v, *b.Shares)
		in.Shares = &s
	}
	if err := v.OrNil(); err != nil {
		return nil, err
	}
	i, err := h.knowSvc().UpdateKnowledge(ctx, req.KnowledgeId, version, in)
	if err != nil {
		return nil, err
	}
	return gen.UpdateKnowledge200JSONResponse{Body: knowDetailOut(i), Headers: gen.UpdateKnowledge200ResponseHeaders{
		ETag: ETag(i.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *KnowledgeHandlers) DeleteKnowledge(ctx context.Context, req gen.DeleteKnowledgeRequestObject) (gen.DeleteKnowledgeResponseObject, error) {
	version, err := ParseIfMatch(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	if err := h.knowSvc().DeleteKnowledge(ctx, req.KnowledgeId, version); err != nil {
		return nil, err
	}
	return gen.DeleteKnowledge204Response{Headers: gen.NoContentResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func optString(p *string) string {
	if p == nil {
		return ""
	}
	return *p
}

func acceptLanguage(ctx context.Context) string {
	r, ok := RequestFrom(ctx)
	if !ok {
		return ""
	}
	for part := range strings.SplitSeq(r.Header.Get("Accept-Language"), ",") {
		tag, _, _ := strings.Cut(strings.TrimSpace(part), ";")
		lang, _, _ := strings.Cut(strings.ToLower(tag), "-")
		if lang == "id" || lang == "en" {
			return lang
		}
	}
	return ""
}

func (h *KnowledgeHandlers) CreateKnowledgeDocumentVersion(ctx context.Context, req gen.CreateKnowledgeDocumentVersionRequestObject) (gen.CreateKnowledgeDocumentVersionResponseObject, error) {
	version, err := ParseIfMatch(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	var name *string
	if req.Body != nil && req.Body.Name != nil {
		v := &apperr.ValidationError{}
		n := requiredName(v, "name", *req.Body.Name, knowledge.MaxVersionName)
		if err := v.OrNil(); err != nil {
			return nil, err
		}
		name = &n
	}
	i, err := h.knowSvc().CreateDocumentVersion(ctx, req.KnowledgeId, version, name)
	if err != nil {
		return nil, err
	}
	return gen.CreateKnowledgeDocumentVersion200JSONResponse{Body: knowDetailOut(i), Headers: gen.CreateKnowledgeDocumentVersion200ResponseHeaders{
		ETag: ETag(i.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *KnowledgeHandlers) CloseKnowledgeEditor(ctx context.Context, req gen.CloseKnowledgeEditorRequestObject) (gen.CloseKnowledgeEditorResponseObject, error) {
	res, err := h.knowSvc().CloseEditor(ctx, req.KnowledgeId)
	if err != nil {
		return nil, err
	}
	out := gen.KnowledgeCloseResult{Discarded: res.Discarded, Item: nullable.NewNullNullable[gen.KnowledgeDetail]()}
	if res.Item != nil {
		out.Item = nullable.NewNullableWithValue(knowDetailOut(*res.Item))
	}
	return gen.CloseKnowledgeEditor200JSONResponse{Body: out, Headers: gen.CloseKnowledgeEditor200ResponseHeaders{
		XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *KnowledgeHandlers) ListRecentKnowledge(ctx context.Context, _ gen.ListRecentKnowledgeRequestObject) (gen.ListRecentKnowledgeResponseObject, error) {
	items, err := h.knowSvc().ListRecent(ctx)
	if err != nil {
		return nil, err
	}
	return gen.ListRecentKnowledge200JSONResponse{Body: gen.RecentKnowledgeList{Items: mapItems(items, knowItemOut)},
		Headers: gen.ListRecentKnowledge200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

func (h *KnowledgeHandlers) RecordKnowledgeOpen(ctx context.Context, req gen.RecordKnowledgeOpenRequestObject) (gen.RecordKnowledgeOpenResponseObject, error) {
	if err := h.knowSvc().RecordOpen(ctx, req.KnowledgeId); err != nil {
		return nil, err
	}
	return gen.RecordKnowledgeOpen204Response{Headers: gen.NoContentResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}
