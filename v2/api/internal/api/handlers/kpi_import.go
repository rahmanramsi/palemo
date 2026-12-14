package handlers

import (
	"bytes"
	"context"
	"io"
	"mime"
	"net/http"
	"strings"
	"time"
	"uuid"

	"github.com/oapi-codegen/nullable"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/idempotency"
	"github.com/palemo/palemo/v2/api/internal/kpiimport"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
)

// KpiImportHandlers implements the Excel import/export operations
// (package 5 R8/R9): getObjectiveImportTemplate, previewObjectiveImport,
// commitObjectiveImport, exportObjectives. The struct is composed into API
// (api.go).
type KpiImportHandlers struct{ *Deps }

// ImportUploadOperations are the operationIds with a raw .xlsx body: the
// server exempts them from the JSON-only check and gives them
// kpiimport.MaxFileBytes (global and per-operation body limits) and
// ImportTimeout.
var ImportUploadOperations = []string{"previewObjectiveImport", "commitObjectiveImport"}

// ImportTimeout is the request deadline of the import, export and template
// routes (parsing/writing a workbook and a few hundred statements).
const ImportTimeout = 30 * time.Second

// Contract bounds of the year parameters (ImportYear, exportObjectives year).
const (
	importMinYear = 2000
	importMaxYear = 2100
)

func (h *KpiImportHandlers) importSvc(ctx context.Context) *kpiimport.Service {
	return &kpiimport.Service{InTx: h.InTx, Today: func() time.Time { return h.TodayFor(ctx) }}
}

// importMediaOK: the declared .xlsx media type or application/octet-stream.
func importMediaOK(ct string) bool {
	mt, _, err := mime.ParseMediaType(ct)
	if err != nil {
		return false
	}
	mt = strings.ToLower(mt)
	return mt == strings.ToLower(kpiimport.MediaTypeXLSX) || mt == "application/octet-stream"
}

// readImportBody reads the raw upload (≤ kpiimport.MaxFileBytes; the route
// limit already turns a larger body into *http.MaxBytesError → 413).
func readImportBody(ctx context.Context, body io.Reader) ([]byte, error) {
	r, ok := RequestFrom(ctx)
	if !ok || body == nil {
		return nil, errEmptyBody
	}
	if !importMediaOK(r.Header.Get("Content-Type")) {
		return nil, apperr.New(apperr.ErrUnsupportedMedia, httpx.CodeUnsupportedMedia,
			"Content-Type must be "+kpiimport.MediaTypeXLSX+" or application/octet-stream.")
	}
	var buf bytes.Buffer
	if n := r.ContentLength; n > 0 && n <= kpiimport.MaxFileBytes {
		buf.Grow(int(n) + bytes.MinRead)
	}
	if _, err := buf.ReadFrom(io.LimitReader(body, kpiimport.MaxFileBytes+1)); err != nil {
		return nil, err
	}
	if buf.Len() > kpiimport.MaxFileBytes {
		return nil, &http.MaxBytesError{Limit: kpiimport.MaxFileBytes}
	}
	if buf.Len() == 0 {
		return nil, apperr.New(apperr.ErrValidation, kpiimport.CodeImportFileInvalid, "The request body is empty.")
	}
	return buf.Bytes(), nil
}

func importOptions(divisionID uuid.UUID, year int32, monitoring *int32) (kpiimport.Options, error) {
	if year < importMinYear || year > importMaxYear {
		return kpiimport.Options{}, errParam("year", "year must be between 2000 and 2100.")
	}
	o := kpiimport.Options{DivisionID: divisionID, Year: int(year), MonitoringObjectiveNo: 1}
	if monitoring != nil {
		if *monitoring < 1 || *monitoring > 200 {
			return kpiimport.Options{}, errParam("monitoring_objective_no", "monitoring_objective_no must be between 1 and 200.")
		}
		o.MonitoringObjectiveNo = int(*monitoring)
	}
	return o, nil
}

// PreviewObjectiveImport is the dry run (no writes, no Idempotency-Key).
func (h *KpiImportHandlers) PreviewObjectiveImport(ctx context.Context, req gen.PreviewObjectiveImportRequestObject) (gen.PreviewObjectiveImportResponseObject, error) {
	opts, err := importOptions(req.DivisionId, req.Params.Year, req.Params.MonitoringObjectiveNo)
	if err != nil {
		return nil, err
	}
	file, err := readImportBody(ctx, req.Body)
	if err != nil {
		return nil, err
	}
	res, err := h.importSvc(ctx).Preview(ctx, opts, file)
	if err != nil {
		return nil, err
	}
	return gen.PreviewObjectiveImport200JSONResponse{Body: importOut(res),
		Headers: gen.PreviewObjectiveImport200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

// CommitObjectiveImport applies the file in the idempotency transaction.
func (h *KpiImportHandlers) CommitObjectiveImport(ctx context.Context, req gen.CommitObjectiveImportRequestObject) (gen.CommitObjectiveImportResponseObject, error) {
	opts, err := importOptions(req.DivisionId, req.Params.Year, req.Params.MonitoringObjectiveNo)
	if err != nil {
		return nil, err
	}
	file, err := readImportBody(ctx, req.Body)
	if err != nil {
		return nil, err
	}
	res, err := h.importSvc(ctx).Commit(ctx, opts, file)
	if err != nil {
		return nil, err
	}
	return gen.CommitObjectiveImport200JSONResponse{Body: importOut(res),
		Headers: gen.CommitObjectiveImport200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}

// GetObjectiveImportTemplate downloads the empty workbook.
func (h *KpiImportHandlers) GetObjectiveImportTemplate(ctx context.Context, req gen.GetObjectiveImportTemplateRequestObject) (gen.GetObjectiveImportTemplateResponseObject, error) {
	f, err := h.importSvc(ctx).Template(ctx, req.DivisionId)
	if err != nil {
		return nil, err
	}
	return gen.GetObjectiveImportTemplate200ApplicationvndOpenxmlformatsOfficedocumentSpreadsheetmlSheetResponse{
		Body: bytes.NewReader(f.Bytes), ContentLength: int64(len(f.Bytes)),
		Headers: gen.GetObjectiveImportTemplate200ResponseHeaders{
			ContentDisposition:  ContentDisposition(strings.TrimSuffix(f.Name, ".xlsx"), ".xlsx"),
			XContentTypeOptions: "nosniff", XRequestId: reqctx.RequestID(ctx),
		},
	}, nil
}

// ExportObjectives downloads the division's year in the import format.
func (h *KpiImportHandlers) ExportObjectives(ctx context.Context, req gen.ExportObjectivesRequestObject) (gen.ExportObjectivesResponseObject, error) {
	if req.Params.Year < importMinYear || req.Params.Year > importMaxYear {
		return nil, errParam("year", "year must be between 2000 and 2100.")
	}
	f, err := h.importSvc(ctx).Export(ctx, req.DivisionId, int(req.Params.Year))
	if err != nil {
		return nil, err
	}
	return gen.ExportObjectives200ApplicationvndOpenxmlformatsOfficedocumentSpreadsheetmlSheetResponse{
		Body: bytes.NewReader(f.Bytes), ContentLength: int64(len(f.Bytes)),
		Headers: gen.ExportObjectives200ResponseHeaders{
			ContentDisposition:  ContentDisposition(strings.TrimSuffix(f.Name, ".xlsx"), ".xlsx"),
			XContentTypeOptions: "nosniff", XRequestId: reqctx.RequestID(ctx),
		},
	}, nil
}

func nullStr(s *string) nullable.Nullable[string] {
	if s == nil {
		return nullable.NewNullNullable[string]()
	}
	return nullable.NewNullableWithValue(*s)
}

func issuesOut(in []kpiimport.Issue) []gen.ImportIssue {
	out := make([]gen.ImportIssue, 0, len(in))
	for _, i := range in {
		g := gen.ImportIssue{Severity: gen.ImportIssueSeverity(i.Severity), Code: i.Code, Message: i.Message,
			Sheet: nullStr(i.Sheet), Column: nullStr(i.Column), Field: nullStr(i.Field), Row: nullable.NewNullNullable[int32]()}
		if i.Row != nil {
			g.Row = nullable.NewNullableWithValue(*i.Row)
		}
		out = append(out, g)
	}
	return out
}

func importOut(r kpiimport.Result) gen.ObjectiveImport {
	out := gen.ObjectiveImport{
		DivisionId: r.DivisionID, Year: r.Year, DryRun: r.DryRun, Committed: r.Committed,
		FileYear: nullable.NewNullNullable[int32](), FileDivision: nullStr(r.FileDivision), MonitoringObjectiveNo: nullable.NewNullNullable[int32](),
		Rows: make([]gen.ImportRow, 0, len(r.Rows)), Issues: issuesOut(r.Issues),
		Summary: gen.ImportSummary{CanCommit: r.Summary.CanCommit, ErrorCount: r.Summary.ErrorCount,
			WarningCount: r.Summary.WarningCount, Entities: make([]gen.ImportEntityCount, 0, len(r.Summary.Entities))},
	}
	if r.FileYear != nil {
		out.FileYear = nullable.NewNullableWithValue(*r.FileYear)
	}
	if r.MonitoringObjectiveNo != nil {
		out.MonitoringObjectiveNo = nullable.NewNullableWithValue(*r.MonitoringObjectiveNo)
	}
	for _, c := range r.Summary.Entities {
		out.Summary.Entities = append(out.Summary.Entities, gen.ImportEntityCount{Entity: gen.ImportEntity(c.Entity),
			Create: c.Create, Update: c.Update, Unchanged: c.Unchanged, Error: c.Errors})
	}
	for _, row := range r.Rows {
		g := gen.ImportRow{Sheet: row.Sheet, Row: row.Row, Entity: gen.ImportEntity(row.Entity), Status: gen.ImportRowStatus(row.Status),
			Key: row.Key, Name: row.Name, Id: nullable.NewNullNullable[uuid.UUID](), ParentKey: nullStr(row.ParentKey),
			PreviousName: nullStr(row.PreviousName), ChangedFields: row.ChangedFields, Issues: issuesOut(row.Issues)}
		if row.ID != nil {
			g.Id = nullable.NewNullableWithValue(*row.ID)
		}
		if g.ChangedFields == nil {
			g.ChangedFields = []string{}
		}
		out.Rows = append(out.Rows, g)
	}
	return out
}

// ImportPreparse is a strict middleware placed outside the idempotency
// middleware: for commitObjectiveImport it reads the upload and parses the
// workbook (kpiimport.Preparse) before the idempotency transaction is
// opened, so no pool connection or transaction is held while the file is
// parsed (the body is replayed to the inner middlewares). Requests the
// handler rejects anyway (bad parameters, key or media type) are passed
// through unparsed.
func ImportPreparse(f func(ctx context.Context, w http.ResponseWriter, r *http.Request, request any) (any, error), operation string) func(ctx context.Context, w http.ResponseWriter, r *http.Request, request any) (any, error) {
	if operation != "CommitObjectiveImport" {
		return f
	}
	return func(ctx context.Context, w http.ResponseWriter, r *http.Request, request any) (any, error) {
		req, ok := request.(gen.CommitObjectiveImportRequestObject)
		if !ok || req.Body == nil || idempotency.ValidKey(req.Params.IdempotencyKey) != nil ||
			!importMediaOK(r.Header.Get("Content-Type")) {
			return f(ctx, w, r, request)
		}
		if _, err := importOptions(req.DivisionId, req.Params.Year, req.Params.MonitoringObjectiveNo); err != nil {
			return f(ctx, w, r, request)
		}
		// Bounded by the route's body limit (*http.MaxBytesError → 413).
		raw, err := io.ReadAll(io.LimitReader(req.Body, kpiimport.MaxFileBytes+1))
		if err != nil {
			return nil, err
		}
		req.Body = bytes.NewReader(raw)
		return f(kpiimport.Preparse(ctx, req.DivisionId, raw), w, r, req)
	}
}
