package handlers

import (
	"context"
	"slices"
	"strings"
	"unicode/utf8"
	"uuid"

	"github.com/oapi-codegen/nullable"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/docx"
	"github.com/palemo/palemo/v2/api/internal/knowledge"
	"github.com/palemo/palemo/v2/api/internal/knowledgelinks"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
)

// KnowledgeHandlers implements knowledge (PLAN phase 6): listKnowledge,
// getKnowledge, createKnowledge, updateKnowledge, deleteKnowledge. Service
// layer: internal/knowledge. Owner: wave-4 knowledge agent (this file and
// knowledge_*.go only). The API returns raw Markdown only, never HTML.
type KnowledgeHandlers struct {
	*Deps
}

func (h *KnowledgeHandlers) knowSvc() *knowledge.Service {
	return &knowledge.Service{InTx: h.InTx}
}

// ---- mapping ----------------------------------------------------------

func knowItemOut(i knowledge.Item) gen.KnowledgeItem {
	return gen.KnowledgeItem{
		Id: i.ID, DivisionId: i.DivisionID, DivisionName: i.DivisionName,
		Author: gen.UserSummary{Id: i.AuthorID, Name: i.AuthorName}, Kind: gen.KnowledgeKind(i.Kind),
		Title: i.Title, Version: i.Version, DisplayVersion: i.DisplayVersion(),
		CreatedAt: i.CreatedAt, UpdatedAt: i.UpdatedAt, SharesCount: i.SharesCount,
		Format: gen.KnowledgeFormat(i.Format),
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
		LinkedTargets: knowLinkedOut(i.LinkedTargets), LinkedTargetsTruncated: i.LinkedTargetsTruncated,
	}
}

// knowDocumentOut maps the document metadata (explicit null without one: a
// zero nullable.Nullable does not encode).
func knowDocumentOut(d *knowledge.Document) nullable.Nullable[gen.KnowledgeDocument] {
	if d == nil {
		return nullable.NewNullNullable[gen.KnowledgeDocument]()
	}
	return nullable.NewNullableWithValue(gen.KnowledgeDocument{
		MediaType: gen.KnowledgeDocumentMediaType(d.MediaType), SizeBytes: d.SizeBytes, Sha256: d.SHA256,
		UpdatedAt: d.UpdatedAt, UpdatedBy: d.UpdatedBy, ExtractionStatus: gen.KnowledgeExtractionStatus(d.ExtractionStatus),
	})
}

// knowReadingOut maps the reading view; image blocks get their picture URL
// (getKnowledgeDocumentMedia, pinned to the current document digest), and
// an image block without a valid picture is dropped.
func knowReadingOut(i knowledge.Item) nullable.Nullable[gen.KnowledgeReading] {
	r := i.Reading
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
			if b.Image == nil || i.Document == nil || !docx.ValidMediaName(b.Image.Name) {
				continue
			}
			img = nullable.NewNullableWithValue(knowImageOut(i, *b.Image))
			// The contract has no `image` block type (a new response enum value);
			// a picture is a paragraph with empty inlines and `image` set.
			typ = gen.Paragraph
			inl = []gen.KnowledgeReadingInline{}
		}
		blocks = append(blocks, gen.KnowledgeReadingBlock{Type: typ,
			Level: int32(min(max(b.Level, 0), 9)), Ordered: b.Ordered, Inlines: inl, Rows: rows, Image: img}) //nolint:gosec // clamped to 0..9
	}
	return nullable.NewNullableWithValue(gen.KnowledgeReading{Blocks: blocks, Truncated: r.Truncated})
}

func knowImageOut(i knowledge.Item, im docx.Image) gen.KnowledgeReadingImage {
	out := gen.KnowledgeReadingImage{
		Name: im.Name,
		Src: apiBase + "/knowledge/" + i.ID.String() + "/document/media/" + im.Name +
			"?v=" + knowledge.MediaVersion(i.Document.SHA256),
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

func knowLinkedOut(ts []knowledgelinks.LinkedTarget) []gen.KnowledgeLinkedTarget {
	out := make([]gen.KnowledgeLinkedTarget, 0, len(ts))
	for _, t := range ts {
		out = append(out, gen.KnowledgeLinkedTarget{Type: gen.KnowledgeLinkTargetType(t.Type), Id: t.ID, Name: t.Name,
			DivisionId: t.DivisionID, LinkedAt: t.LinkedAt})
	}
	return out
}

// ---- validation -------------------------------------------------------

func knowKind(v *apperr.ValidationError, k gen.KnowledgeKind) string {
	s := string(k)
	if !slices.Contains(knowledge.Kinds, s) {
		v.Add("kind", "not_allowed", "Unknown kind.")
	}
	return s
}

// knowBody checks a raw Markdown body: ≤ 64 KiB, valid UTF-8, no NUL. It
// is stored exactly as sent (no trimming, no sanitizing; never rendered here).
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

// ---- handlers -----------------------------------------------------------

// ListKnowledge lists readable items (filters division_id, kind, q).
func (h *KnowledgeHandlers) ListKnowledge(ctx context.Context, req gen.ListKnowledgeRequestObject) (gen.ListKnowledgeResponseObject, error) {
	lq, err := listQuery(req.Params.Cursor, req.Params.Limit)
	if err != nil {
		return nil, err
	}
	f := knowledge.ListFilter{Cursor: lq.Cursor, Limit: lq.Limit}
	if req.Params.DivisionId != nil {
		d := uuid.UUID(*req.Params.DivisionId)
		f.DivisionID = &d
	}
	if req.Params.Kind != nil {
		k := string(*req.Params.Kind)
		if !slices.Contains(knowledge.Kinds, k) {
			return nil, errParam("kind", "Unknown kind.")
		}
		f.Kind = &k
	}
	if req.Params.Q != nil {
		s := strings.TrimSpace(*req.Params.Q)
		if s == "" || utf8.RuneCountInString(s) > knowledge.MaxQuery || !utf8.ValidString(s) || hasControl(s) {
			return nil, errParam("q", "q must be 1 to 200 characters.")
		}
		f.Q = &s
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

// ListShareTargets lists the tenant's divisions and teams by name for the
// share picker (any member; names only; not limited by division visibility).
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

// GetKnowledge returns a readable item with its raw Markdown body.
func (h *KnowledgeHandlers) GetKnowledge(ctx context.Context, req gen.GetKnowledgeRequestObject) (gen.GetKnowledgeResponseObject, error) {
	i, err := h.knowSvc().GetKnowledge(ctx, req.KnowledgeId)
	if err != nil {
		return nil, err
	}
	return gen.GetKnowledge200JSONResponse{Body: knowDetailOut(i), Headers: gen.GetKnowledge200ResponseHeaders{
		ETag: ETag(i.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

// CreateKnowledge creates an item (idempotent).
func (h *KnowledgeHandlers) CreateKnowledge(ctx context.Context, req gen.CreateKnowledgeRequestObject) (gen.CreateKnowledgeResponseObject, error) {
	if req.Body == nil {
		return nil, errEmptyBody
	}
	b := req.Body
	v := &apperr.ValidationError{}
	in := knowledge.CreateInput{DivisionID: b.DivisionId, Kind: knowKind(v, b.Kind),
		Title: requiredName(v, "title", b.Title, knowledge.MaxTitle), Body: knowBody(v, optString(b.BodyMarkdown))}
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

// UpdateKnowledge changes an item (If-Match; shares replace the list).
func (h *KnowledgeHandlers) UpdateKnowledge(ctx context.Context, req gen.UpdateKnowledgeRequestObject) (gen.UpdateKnowledgeResponseObject, error) {
	version, err := ParseIfMatch(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	if req.Body == nil {
		return nil, errEmptyBody
	}
	b := req.Body
	if b.Kind == nil && b.Title == nil && b.BodyMarkdown == nil && b.Shares == nil {
		return nil, errNoFields()
	}
	v := &apperr.ValidationError{}
	var in knowledge.Patch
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

// DeleteKnowledge soft-deletes an item (If-Match).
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

// optString returns *p, or "" when p is nil (optional request strings).
func optString(p *string) string {
	if p == nil {
		return ""
	}
	return *p
}
