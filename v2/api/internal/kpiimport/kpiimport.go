// Package kpiimport implements the Excel import and export of a division's
// missions, objectives, KPIs, key activities (tasks) and check-ins (owner
// decision 2026-12-13, package 5 R8/R9; contract: previewObjectiveImport,
// commitObjectiveImport, getObjectiveImportTemplate, exportObjectives).
//
// The exported entry points and result types are fixed by the contract pass
// (the handlers in internal/api/handlers/kpi_import.go map them to
// gen.ObjectiveImport). Period, percent and
// aggregation rules come from internal/kpiperiod; check-in writes go through
// objectives.UpsertKpiCheckinsLockedTx (the same validation as the
// single-record endpoints, written in one batch) and KPI rule checks through
// objectives.ValidateKPIRules so the import and the single-record endpoints
// share one definition.
package kpiimport

import (
	"bytes"
	"context"
	"errors"
	"strconv"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/progress"
)

// Problem codes (documented in openapi.yaml previewObjectiveImport /
// commitObjectiveImport).
const (
	// CodeImportFileInvalid: the body is not a readable .xlsx (422).
	CodeImportFileInvalid = "import_file_invalid"
	// CodeImportHasErrors: commit refused because a row or the file has an
	// error (422; nothing written).
	CodeImportHasErrors = "import_has_errors"
	// CodeDivisionMismatch: file-level warning, the division named in the
	// file differs from the target division (never blocks the commit).
	CodeDivisionMismatch = "division_mismatch"
)

// Limits (contract).
const (
	// MaxFileBytes is the request body cap of preview/commit (10 MiB → 413).
	MaxFileBytes = 10 << 20
	// MaxRowsPerSheet: more data rows in a sheet → file issue too_many_rows.
	MaxRowsPerSheet = 2000
	// MaxRows / MaxFileIssues / MaxRowIssues bound the result
	// (ObjectiveImport.rows, .issues, ImportRow.issues).
	MaxRows       = 10000
	MaxFileIssues = 1000
	MaxRowIssues  = 50
	// MediaTypeXLSX is the accepted request / served response media type
	// (application/octet-stream is also accepted on upload).
	MediaTypeXLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
)

// Sheet names of the owner's file and the template.
const (
	SheetObjectives = "Visi Misi Objective"
	SheetKPIDetail  = "KPI Detail"
	SheetKPIMain    = "KPI Utama"
	SheetGuide      = "Petunjuk"
)

// Entity is contract ImportEntity.
type Entity string

const (
	EntityVision    Entity = "vision"
	EntityMission   Entity = "mission"
	EntityObjective Entity = "objective"
	EntityKPI       Entity = "kpi"
	EntityTask      Entity = "task"
	EntityCheckin   Entity = "checkin"
)

// Entities is the ImportEntity order (ImportSummary.entities).
var Entities = []Entity{EntityVision, EntityMission, EntityObjective, EntityKPI, EntityTask, EntityCheckin}

// Status is contract ImportRowStatus.
type Status string

const (
	StatusCreate    Status = "create"
	StatusUpdate    Status = "update"
	StatusUnchanged Status = "unchanged"
	StatusError     Status = "error"
)

// Severity is contract ImportIssueSeverity.
type Severity string

const (
	SeverityError   Severity = "error"
	SeverityWarning Severity = "warning"
)

// Issue is contract ImportIssue (nil pointers → null).
type Issue struct {
	Severity Severity
	Code     string
	Sheet    *string
	Row      *int32
	Column   *string // Excel letter
	Field    *string // contract field name
	Message  string
}

// Row is contract ImportRow.
type Row struct {
	Sheet     string
	Row       int32
	Entity    Entity
	Status    Status
	Key       string
	Name      string
	ID        *uuid.UUID
	ParentKey *string
	// PreviousName is the stored text of an update row whose name/text
	// field changes (ImportRow.previous_name); nil otherwise.
	PreviousName  *string
	ChangedFields []string
	Issues        []Issue
}

// EntityCount is contract ImportEntityCount.
type EntityCount struct {
	Entity                            Entity
	Create, Update, Unchanged, Errors int32
}

// Summary is contract ImportSummary.
type Summary struct {
	CanCommit    bool
	ErrorCount   int32
	WarningCount int32
	Entities     []EntityCount
}

// Result is contract ObjectiveImport.
type Result struct {
	DivisionID uuid.UUID
	Year       int32
	FileYear   *int32
	// FileDivision is the division name the file names (the "<division>:
	// Visi, Misi, dan Objective" title), as written; nil when none.
	FileDivision          *string
	DryRun                bool
	Committed             bool
	MonitoringObjectiveNo *int32
	Summary               Summary
	Rows                  []Row
	Issues                []Issue
}

// Options are the validated request parameters of preview/commit.
type Options struct {
	DivisionID uuid.UUID
	Year       int
	// MonitoringObjectiveNo is the 1-based file position of the objective
	// receiving unmatched "KPI Utama" rows (default 1).
	MonitoringObjectiveNo int
}

// TxRunner runs fn in a tenant transaction (handlers.Deps.InTx; reuses the
// idempotency transaction when there is one).
type TxRunner func(ctx context.Context, fn func(tx pgx.Tx) error) error

// Service implements the import/export. Handlers build it per request
// (like objectives.Service).
type Service struct {
	InTx TxRunner
	// Today is the organization calendar date (00:00 UTC; kpiperiod.Today).
	Today func() time.Time
}

// File is a generated workbook (template or export).
type File struct {
	// Name is the download file name (Content-Disposition), e.g.
	// "objectives-<division>-2027.xlsx" (ASCII-safe; the handler encodes it).
	Name  string
	Bytes []byte
}

var errHasErrors = apperr.New(apperr.ErrValidation, CodeImportHasErrors,
	"The file has errors; nothing was imported. Run the preview to see them.")

// Preview parses file and compares it with the division's data for
// opts.Year without writing (dry run). The caller has NOT authorized:
// Preview calls authz.Require(ActionObjectiveWrite, Resource{DivisionID,
// PastYear}) (404 unreadable, 403 not allowed) and loads the division (404
// when it is not a live division of the tenant).
func (s *Service) Preview(ctx context.Context, opts Options, file []byte) (Result, error) {
	return s.run(ctx, opts, file, false)
}

// Commit is Preview followed by applying every row in the current
// transaction (the idempotency transaction of commitObjectiveImport), with
// the division and the year's objectives locked; any error row → apperr
// 422 CodeImportHasErrors and nothing is written. Audits every
// created/changed record plus one division.import_objectives event.
func (s *Service) Commit(ctx context.Context, opts Options, file []byte) (Result, error) {
	return s.run(ctx, opts, file, true)
}

func (s *Service) run(ctx context.Context, opts Options, file []byte, commit bool) (Result, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Result{}, err
	}
	today := s.Today()
	if opts.MonitoringObjectiveNo < 1 {
		opts.MonitoringObjectiveNo = 1
	}
	if err := authz.Require(ctx, authz.ActionObjectiveWrite, authz.Resource{
		DivisionID: opts.DivisionID, PastYear: progress.IsPastYear(opts.Year, today),
	}); err != nil {
		return Result{}, err
	}
	// The workbook is parsed before any transaction is opened by this
	// service (no pool connection is held while parsing); commit uses the
	// result of Preparse, which ran before the idempotency transaction was
	// opened. The parse error is reported after the division check so an
	// unknown division stays 404.
	wb, parseErr := parsedFor(ctx, file)
	if parseErr != nil && ctx.Err() != nil {
		return Result{}, parseErr
	}
	var res Result
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if _, err := qq.ImportGetDivision(ctx, q.ImportGetDivisionParams{TenantID: p.TenantID, ID: opts.DivisionID}); err != nil {
			return notFound(err)
		}
		if parseErr != nil {
			return parseErr
		}
		st, err := loadState(ctx, qq, p.TenantID, opts.DivisionID, opts.Year, commit)
		if err != nil {
			return notFound(err)
		}
		pl := newPlanner(st, parseFile(wb), opts, today)
		pl.build()
		if !commit {
			res = pl.result(true, false)
			return nil
		}
		if !pl.result(false, false).Summary.CanCommit {
			return errHasErrors
		}
		if err := pl.apply(ctx, tx, p.UserID); err != nil {
			return err
		}
		res = pl.result(false, true)
		return nil
	})
	return res, err
}

type preparsedKey struct{}

// preparsed is the workbook read by Preparse for one upload.
type preparsed struct {
	file []byte
	wb   *workbook
	err  error
}

// Preparse reads file before the caller opens a database transaction (the
// commit's idempotency transaction is opened by a middleware before the
// handler runs) and returns ctx carrying the result, which Commit/Preview
// use when they get the same bytes. It parses only when the principal may
// write objectives of the division (the past-year rule is decided later by
// run; the parse is bounded either way) and never returns an error: run
// reports it in the documented order.
func Preparse(ctx context.Context, divisionID uuid.UUID, file []byte) context.Context {
	p, ok := authz.PrincipalFrom(ctx)
	if !ok || len(file) == 0 || len(file) > MaxFileBytes ||
		authz.Decide(p, authz.ActionObjectiveWrite, authz.Resource{DivisionID: divisionID}).Err() != nil {
		return ctx
	}
	wb, err := readWorkbook(ctx, file, SheetObjectives, SheetKPIDetail, SheetKPIMain)
	return context.WithValue(ctx, preparsedKey{}, &preparsed{file: file, wb: wb, err: err})
}

// parsedFor returns the Preparse result for file, else reads it now.
func parsedFor(ctx context.Context, file []byte) (*workbook, error) {
	if pp, ok := ctx.Value(preparsedKey{}).(*preparsed); ok && bytes.Equal(pp.file, file) {
		return pp.wb, pp.err
	}
	return readWorkbook(ctx, file, SheetObjectives, SheetKPIDetail, SheetKPIMain)
}

func notFound(err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return apperr.ErrNotFound
	}
	return err
}

// Template returns the empty import workbook with the "Petunjuk" sheet for
// the division (the route policy already decided division read; a division
// of another tenant or a deleted one is 404).
func (s *Service) Template(ctx context.Context, divisionID uuid.UUID) (File, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return File{}, err
	}
	if err := authz.Require(ctx, authz.ActionDivisionRead, authz.Resource{DivisionID: divisionID}); err != nil {
		return File{}, err
	}
	var name string
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		d, err := q.New(tx).ImportGetDivision(ctx, q.ImportGetDivisionParams{TenantID: p.TenantID, ID: divisionID})
		if err != nil {
			return notFound(err)
		}
		name = d.Name
		return nil
	})
	if err != nil {
		return File{}, err
	}
	b, err := writeWorkbook(&state{divName: name}, 0, false)
	if err != nil {
		return File{}, err
	}
	return File{Name: "Template impor KPI " + name + ".xlsx", Bytes: b}, nil
}

// Export returns the division's data of year in the import format
// (re-importable: importing it unchanged gives only unchanged rows).
func (s *Service) Export(ctx context.Context, divisionID uuid.UUID, year int) (File, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return File{}, err
	}
	if err := authz.Require(ctx, authz.ActionObjectiveRead, authz.Resource{DivisionID: divisionID}); err != nil {
		return File{}, err
	}
	var st *state
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		var err error
		st, err = loadState(ctx, q.New(tx), p.TenantID, divisionID, year, false)
		return notFound(err)
	})
	if err != nil {
		return File{}, err
	}
	b, err := writeWorkbook(st, year, true)
	if err != nil {
		return File{}, err
	}
	return File{Name: "KPI " + st.divName + " " + strconv.Itoa(year) + ".xlsx", Bytes: b}, nil
}
