package handlers

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"strings"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/objectives"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
)

// KPI check-ins (package 5, R4): listKpiCheckins, upsertKpiCheckin,
// updateKpiCheckin, deleteKpiCheckin on ObjectiveHandlers. Authorization in
// internal/objectives (ActionKpiRead / ActionKpiUpdateActual on the KPI).

// objCheckinNote trims a check-in note; blank → nil. Length (≤ 1000) and
// control characters are checked here.
func objCheckinNote(v *apperr.ValidationError, s *string) *string {
	if s == nil {
		return nil
	}
	t := strings.TrimSpace(*s)
	if t == "" {
		return nil
	}
	if hasControlExceptNewline(t) {
		v.Add("note", "invalid_format", "Contains invalid characters.")
	}
	if len([]rune(t)) > objectives.MaxCheckinNoteLen {
		v.Add("note", "too_long", "At most 1000 characters.")
	}
	return &t
}

func hasControlExceptNewline(s string) bool {
	for _, r := range s {
		if (r < 0x20 && r != '\n' && r != '\r' && r != '\t') || r == 0x7f {
			return true
		}
	}
	return false
}

// ListKpiCheckins lists a readable KPI's check-ins by period.
func (h *ObjectiveHandlers) ListKpiCheckins(ctx context.Context, req gen.ListKpiCheckinsRequestObject) (gen.ListKpiCheckinsResponseObject, error) {
	cs, err := h.objSvc(ctx).ListCheckins(ctx, req.KpiId)
	if err != nil {
		return nil, err
	}
	return gen.ListKpiCheckins200JSONResponse{Body: gen.KpiCheckinList{Items: mapItems(cs, objCheckinOut)},
		Headers: gen.ListKpiCheckins200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

// UpsertKpiCheckin records the value of a period (idempotent; 201 created,
// 200 replaced).
func (h *ObjectiveHandlers) UpsertKpiCheckin(ctx context.Context, req gen.UpsertKpiCheckinRequestObject) (gen.UpsertKpiCheckinResponseObject, error) {
	if req.Body == nil {
		return nil, errEmptyBody
	}
	b := req.Body
	v := &apperr.ValidationError{}
	in := objectives.CheckinInput{KpiID: req.KpiId, PeriodStart: dateIn(b.PeriodStart), Value: objNumber(v, "value", b.Value)}
	note, _ := nullableIn(b.Note)
	in.Note = objCheckinNote(v, note)
	if err := v.OrNil(); err != nil {
		return nil, err
	}
	c, created, err := h.objSvc(ctx).UpsertCheckin(ctx, in)
	if err != nil {
		return nil, err
	}
	if created {
		return gen.UpsertKpiCheckin201JSONResponse{Body: objCheckinOut(c), Headers: gen.UpsertKpiCheckin201ResponseHeaders{
			ETag: ETag(c.Version), Location: apiBase + "/kpis/" + c.KpiID.String() + "/checkins/" + c.ID.String(),
			XRequestId: reqctx.RequestID(ctx)}}, nil
	}
	return gen.UpsertKpiCheckin200JSONResponse{Body: objCheckinOut(c), Headers: gen.UpsertKpiCheckin200ResponseHeaders{
		ETag: ETag(c.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

// UpdateKpiCheckin changes the value or note of a check-in (If-Match).
func (h *ObjectiveHandlers) UpdateKpiCheckin(ctx context.Context, req gen.UpdateKpiCheckinRequestObject) (gen.UpdateKpiCheckinResponseObject, error) {
	version, err := ParseIfMatch(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	if req.Body == nil {
		return nil, errEmptyBody
	}
	b := req.Body
	if b.Value == nil && !b.Note.IsSpecified() {
		return nil, errNoFields()
	}
	v := &apperr.ValidationError{}
	var in objectives.CheckinPatch
	if b.Value != nil {
		x := objNumber(v, "value", *b.Value)
		in.Value = &x
	}
	var note *string
	note, in.SetNote = nullableIn(b.Note)
	in.Note = objCheckinNote(v, note)
	if err := v.OrNil(); err != nil {
		return nil, err
	}
	c, err := h.objSvc(ctx).UpdateCheckin(ctx, req.KpiId, req.CheckinId, version, in)
	if err != nil {
		return nil, err
	}
	return gen.UpdateKpiCheckin200JSONResponse{Body: objCheckinOut(c), Headers: gen.UpdateKpiCheckin200ResponseHeaders{
		ETag: ETag(c.Version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

// DeleteKpiCheckin deletes a check-in (If-Match).
func (h *ObjectiveHandlers) DeleteKpiCheckin(ctx context.Context, req gen.DeleteKpiCheckinRequestObject) (gen.DeleteKpiCheckinResponseObject, error) {
	version, err := ParseIfMatch(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	if err := h.objSvc(ctx).DeleteCheckin(ctx, req.KpiId, req.CheckinId, version); err != nil {
		return nil, err
	}
	return gen.DeleteKpiCheckin204Response{Headers: gen.NoContentResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

// operationRequiredMembers lists, per operation, the required members of a
// JSON request body whose generated Go field is not a pointer (a missing
// member would otherwise decode to its zero value, e.g. value 0).
var operationRequiredMembers = map[string][]string{
	"upsertKpiCheckin": {"period_start", "value"},
}

// RequiredMembers is a generated-route middleware (after routing and the
// body limits, before body decoding) that answers 422 with field code
// `required` when a JSON object body lacks a required member of
// operationRequiredMembers or sends it as null. Bodies that are not a JSON
// object are left to the generated decoder (400). basePath is the API base
// path.
func RequiredMembers(basePath string, logger *slog.Logger) func(http.Handler) http.Handler {
	ix := authz.NewPolicyIndex(basePath)
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			pol, ok := ix.Lookup(r.Pattern)
			if !ok || r.Body == nil || r.Body == http.NoBody {
				next.ServeHTTP(w, r)
				return
			}
			members := operationRequiredMembers[pol.OperationID]
			if len(members) == 0 {
				next.ServeHTTP(w, r)
				return
			}
			b, err := io.ReadAll(r.Body) // bounded by OperationBodyLimits
			if err != nil {
				httpx.WriteError(w, r, logger, err)
				return
			}
			r.Body = io.NopCloser(bytes.NewReader(b))
			var obj map[string]json.RawMessage
			if json.Unmarshal(b, &obj) == nil && obj != nil {
				v := &apperr.ValidationError{}
				for _, m := range members {
					if raw, ok := obj[m]; !ok || string(bytes.TrimSpace(raw)) == "null" {
						v.Add(m, "required", "Required.")
					}
				}
				if err := v.OrNil(); err != nil {
					httpx.WriteError(w, r, logger, err)
					return
				}
			}
			next.ServeHTTP(w, r)
		})
	}
}
