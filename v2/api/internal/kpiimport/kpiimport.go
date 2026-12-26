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

const (
	CodeImportFileInvalid   = "import_file_invalid"
	CodeImportFileEmpty     = "import_file_empty"
	CodeImportFileEncrypted = "import_file_encrypted"
	CodeImportFileTooBig    = "import_file_too_big"
	CodeImportDataTooBig    = "import_data_too_big"
	CodeImportHasErrors     = "import_has_errors"
)

const (
	MaxFileBytes    = 10 << 20
	MaxRowsPerSheet = 2000
	MaxRows         = 10000
	MaxFileIssues   = 1000
	MaxRowIssues    = 50
	MediaTypeXLSX   = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
)

const (
	SheetObjectives = "Visi Misi Objective"
	SheetKPIDetail  = "KPI Detail"
	SheetKPIMain    = "KPI Utama"
	SheetGuide      = "Petunjuk"
)

type Entity string

const (
	EntityVision    Entity = "vision"
	EntityMission   Entity = "mission"
	EntityObjective Entity = "objective"
	EntityKPI       Entity = "kpi"
	EntityTask      Entity = "task"
	EntityCheckin   Entity = "checkin"
	EntityProject   Entity = "project"
)

var Entities = []Entity{EntityVision, EntityMission, EntityObjective, EntityKPI, EntityProject, EntityTask, EntityCheckin}

type Status string

const (
	StatusCreate    Status = "create"
	StatusUpdate    Status = "update"
	StatusUnchanged Status = "unchanged"
	StatusError     Status = "error"
	StatusSkipped   Status = "skipped"
)

type Severity string

const (
	SeverityError   Severity = "error"
	SeverityWarning Severity = "warning"
)

type Issue struct {
	Severity Severity
	Code     IssueCode
	Sheet    *string
	Row      *int32
	Column   *string
	Field    *string
	Value    *string
	Message  string
}

type Row struct {
	Sheet         string
	Row           int32
	Entity        Entity
	Status        Status
	Key           string
	Name          string
	ID            *uuid.UUID
	ParentKey     *string
	PreviousName  *string
	ChangedFields []string
	Issues        []Issue
}

type EntityCount struct {
	Entity                                     Entity
	Create, Update, Unchanged, Errors, Skipped int32
}

type Summary struct {
	CanCommit    bool
	ErrorCount   int32
	WarningCount int32
	Entities     []EntityCount
}

type Result struct {
	DivisionID            uuid.UUID
	Year                  int32
	FileYear              *int32
	FileDivision          *string
	DryRun                bool
	Committed             bool
	MonitoringObjectiveNo *int32
	Summary               Summary
	Rows                  []Row
	Issues                []Issue
}

type Options struct {
	DivisionID            uuid.UUID
	Year                  int
	MonitoringObjectiveNo int
}

type TxRunner func(ctx context.Context, fn func(tx pgx.Tx) error) error

type Service struct {
	InTx  TxRunner
	Today func() time.Time
}

type File struct {
	Name  string
	Bytes []byte
}

var errHasErrors = apperr.New(apperr.ErrValidation, CodeImportHasErrors,
	"The file has errors; nothing was imported. Run the preview to see them.")

func (s *Service) Preview(ctx context.Context, opts Options, file []byte) (Result, error) {
	return s.run(ctx, opts, file, false)
}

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
	wb, parseErrReportedAfterDivisionCheck := parsedFor(ctx, file)
	if parseErrReportedAfterDivisionCheck != nil && ctx.Err() != nil {
		return Result{}, parseErrReportedAfterDivisionCheck
	}
	var res Result
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if _, err := qq.ImportGetDivision(ctx, q.ImportGetDivisionParams{TenantID: p.TenantID, ID: opts.DivisionID}); err != nil {
			return notFound(err)
		}
		if parseErrReportedAfterDivisionCheck != nil {
			return parseErrReportedAfterDivisionCheck
		}
		st, err := loadState(ctx, qq, p.TenantID, opts.DivisionID, opts.Year, commit)
		if err != nil {
			return notFound(err)
		}
		pl := newPlanner(st, parseFile(wb), opts, today)
		pl.canCreateProjects = authz.Can(p, authz.ActionProjectCreate, authz.Resource{DivisionID: opts.DivisionID})
		pl.planObjectiveTable()
		if names := pl.projectNames(); len(names) > 0 {
			if err := loadProjects(ctx, qq, st, opts.Year, names, commit); err != nil {
				return err
			}
		}
		pl.planKPITables()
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

type preparsed struct {
	file []byte
	wb   *workbook
	err  error
}

func Preparse(ctx context.Context, divisionID uuid.UUID, file []byte) context.Context {
	p, ok := authz.PrincipalFrom(ctx)
	if !ok || len(file) == 0 || len(file) > MaxFileBytes ||
		authz.Decide(p, authz.ActionObjectiveWrite, authz.Resource{DivisionID: divisionID}).Err() != nil {
		return ctx
	}
	wb, err := readWorkbook(ctx, file, SheetObjectives, SheetKPIDetail, SheetKPIMain)
	return context.WithValue(ctx, preparsedKey{}, &preparsed{file: file, wb: wb, err: err})
}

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
