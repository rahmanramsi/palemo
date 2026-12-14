package platformadmin

import (
	"context"
	"encoding/binary"
	"encoding/json/v2"
	"math"
	"strconv"
	"time"
	"unicode/utf8"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/ecopa/config"
	"github.com/palemo/palemo/v2/api/internal/ecopa/reconcile"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/platform/jobs"
	"github.com/palemo/palemo/v2/api/internal/platform/pagination"
)

// CodeReconcileUnavailable is the code of POST /platform/ecopa/reconcile while the §11
// prerequisites are missing (409).
const CodeReconcileUnavailable = "reconcile_unavailable"

// API token bounds (EcopaApiTokenPut).
const (
	TokenMin = 16
	TokenMax = 512
)

// Platform audit actions (never carry the token value).
const (
	ActionAPITokenSet        = "ecopa.api_token_set"     //nolint:gosec // audit action name, not a credential
	ActionAPITokenDeleted    = "ecopa.api_token_deleted" //nolint:gosec // audit action name, not a credential
	ActionReconcileRequested = "ecopa.reconcile_requested"
)

// maxErrorLen bounds the error text of a run in responses.
const maxErrorLen = 500

var (
	errUnavailable = apperr.New(apperr.ErrConflict, CodeReconcileUnavailable,
		"Reconciliation needs the integration on, an active registration and an API token.")
	errNoKeys = apperr.New(apperr.ErrUnavailable, httpx.CodeUnavailable,
		"Secret storage is not configured on this server (PALEMO_SECRET_KEYS).")
	errNoStore = apperr.New(apperr.ErrUnavailable, httpx.CodeUnavailable,
		"The Ecopa integration is not configured on this server.")
)

// Service implements the platform admin operations. Store and Jobs may be
// nil (integration not wired): reads answer "off", writes 503.
type Service struct {
	Store *config.Store
	Jobs  *jobs.Client
	DB    q.DBTX // pool for the runs list (instance-level River rows)
}

// require re-checks platform_admin (defense in depth; the route policy
// already decided before the handler).
func require(ctx context.Context, a authz.Action) error {
	return authz.Require(ctx, a, authz.Resource{})
}

// Integration returns the non-secret settings and has_* flags.
func (s *Service) Integration(ctx context.Context, tx pgx.Tx) (config.Values, error) {
	if err := require(ctx, authz.ActionPlatformRead); err != nil {
		return config.Values{}, err
	}
	if s.Store == nil {
		return config.Values{Has: map[string]bool{}}, nil
	}
	v, err := s.Store.Load(ctx, tx)
	if err != nil {
		return v, err
	}
	v.RegistrationMessageCode, err = s.Store.RegistrationMessageCode(ctx, tx)
	return v, err
}

// ValidateToken checks the write-only API token: 16–512 characters of
// printable ASCII without spaces (it is sent as an HTTP header value).
func ValidateToken(tok *string) error {
	v := &apperr.ValidationError{}
	switch {
	case tok == nil || *tok == "":
		v.Add("api_token", "required", "api_token is required.")
	case !utf8.ValidString(*tok) || utf8.RuneCountInString(*tok) > TokenMax:
		v.Add("api_token", "too_long", "api_token must be at most 512 characters.")
	case len(*tok) < TokenMin:
		v.Add("api_token", "out_of_range", "api_token must be at least 16 characters.")
	default:
		for i := 0; i < len(*tok); i++ {
			if c := (*tok)[i]; c <= 0x20 || c >= 0x7f {
				v.Add("api_token", "invalid_format", "api_token must be printable ASCII without spaces.")
				break
			}
		}
	}
	return v.OrNil()
}

// SetAPIToken stores the token encrypted and audits without the value.
func (s *Service) SetAPIToken(ctx context.Context, tx pgx.Tx, tok *string) error {
	if err := require(ctx, authz.ActionPlatformWrite); err != nil {
		return err
	}
	if err := ValidateToken(tok); err != nil {
		return err
	}
	if s.Store == nil {
		return errNoStore
	}
	if s.Store.Keyring() == nil {
		return errNoKeys
	}
	before, err := s.Store.Load(ctx, tx)
	if err != nil {
		return err
	}
	if err := s.Store.SetSecret(ctx, tx, config.KeyAPIToken, []byte(*tok)); err != nil {
		return err
	}
	return audit.RecordPlatform(ctx, tx, audit.PlatformEvent{Action: ActionAPITokenSet, ActorType: audit.PlatformActorUser,
		Before: audit.Fields{"has_api_token": before.Has[config.KeyAPIToken]},
		After:  audit.Fields{"has_api_token": true, "replaced": before.Has[config.KeyAPIToken]}})
}

// DeleteAPIToken removes the token (idempotent; audited only when a token
// was stored).
func (s *Service) DeleteAPIToken(ctx context.Context, tx pgx.Tx) error {
	if err := require(ctx, authz.ActionPlatformWrite); err != nil {
		return err
	}
	if s.Store == nil {
		return nil
	}
	before, err := s.Store.Load(ctx, tx)
	if err != nil {
		return err
	}
	if !before.Has[config.KeyAPIToken] {
		return nil
	}
	// Stored as NULL (palemo_app has no DELETE on ecopa_config_integration).
	if err := s.Store.SetSecret(ctx, tx, config.KeyAPIToken, nil); err != nil {
		return err
	}
	return audit.RecordPlatform(ctx, tx, audit.PlatformEvent{Action: ActionAPITokenDeleted, ActorType: audit.PlatformActorUser,
		Before: audit.Fields{"has_api_token": true}, After: audit.Fields{"has_api_token": false}})
}

// StartReconcile enqueues a manual run in tx (with its audit event) and
// returns the job id. 409 reconcile_unavailable when not ready.
func (s *Service) StartReconcile(ctx context.Context, tx pgx.Tx) (int64, error) {
	if err := require(ctx, authz.ActionPlatformWrite); err != nil {
		return 0, err
	}
	if s.Store == nil {
		return 0, errUnavailable
	}
	v, err := s.Store.Load(ctx, tx)
	if err != nil {
		return 0, err
	}
	if !v.ReconcileReady() {
		return 0, errUnavailable
	}
	if s.Jobs == nil {
		return 0, errNoStore
	}
	res, err := s.Jobs.InsertTx(ctx, tx, reconcile.Args{Trigger: reconcile.TriggerManual}, reconcile.ManualInsertOpts())
	if err != nil {
		return 0, err
	}
	after := audit.Fields{"job_id": res.Job.ID}
	if res.UniqueSkippedAsDuplicate {
		// A manual run is already queued or running: answer its id.
		after["already_queued"] = true
	}
	if err := audit.RecordPlatform(ctx, tx, audit.PlatformEvent{Action: ActionReconcileRequested, ActorType: audit.PlatformActorUser,
		After: after}); err != nil {
		return 0, err
	}
	return res.Job.ID, nil
}

// Run is one reconciliation run (EcopaReconcileRun).
type Run struct {
	ID          int64
	State       string
	Trigger     string
	Attempt     int32
	CreatedAt   time.Time
	AttemptedAt *time.Time
	FinishedAt  *time.Time
	// Output is the summary of a completed run (nil otherwise).
	Output *reconcile.Result
	Error  *string
	// ErrorCode / SkipReason: stable codes recorded by the worker with a
	// failed or skipped attempt ("" = none, or recorded before codes). River
	// keeps the last attempt's output while a retry is queued or running, so
	// the code then describes the previous attempt (as Error does).
	ErrorCode, SkipReason string
}

// runRow is the common shape of the two keyset queries.
type runRow = q.GlobalReconcileRunsBeforeRow

// idUUID encodes a River job id as the cursor's row id (pagination cursors
// carry a non-nil UUID; River ids are bigint).
func idUUID(id int64) uuid.UUID {
	var u uuid.UUID
	u[0] = 0x01                                   // never nil
	binary.BigEndian.PutUint64(u[8:], uint64(id)) //nolint:gosec // ids are positive
	return u
}

const runsSort = "id_desc"

// ListRuns lists reconcile runs, newest first (keyset by job id).
func (s *Service) ListRuns(ctx context.Context, cursor *string, limit int) (pagination.Page[Run], error) {
	if err := require(ctx, authz.ActionPlatformRead); err != nil {
		return pagination.Page[Run]{}, err
	}
	hash := pagination.FilterHash(runsSort, nil)
	page, err := pagination.Keyset(cursor, limit, hash,
		func(r runRow) ([]string, uuid.UUID) { return []string{strconv.FormatInt(r.ID, 10)}, idUUID(r.ID) },
		nil,
		func(after []string, id uuid.UUID, lim int32, backward bool) ([]runRow, error) {
			bound := int64(math.MaxInt64)
			if after != nil {
				if len(after) != 1 {
					return nil, pagination.ErrInvalidCursor
				}
				n, err := strconv.ParseInt(after[0], 10, 64)
				if err != nil || n < 1 || idUUID(n) != id {
					return nil, pagination.ErrInvalidCursor
				}
				bound = n
			}
			if backward {
				rows, err := q.New(s.DB).GlobalReconcileRunsAfter(ctx, q.GlobalReconcileRunsAfterParams{AfterID: bound, PageSize: lim})
				out := make([]runRow, len(rows))
				for i, r := range rows {
					out[i] = runRow(r)
				}
				return out, err
			}
			return q.New(s.DB).GlobalReconcileRunsBefore(ctx, q.GlobalReconcileRunsBeforeParams{BeforeID: bound, PageSize: lim})
		})
	if err != nil {
		return pagination.Page[Run]{}, err
	}
	return pagination.MapPage(page, runOf), nil
}

func optTime(t pgtype.Timestamptz) *time.Time {
	if !t.Valid {
		return nil
	}
	v := t.Time.UTC()
	return &v
}

func runOf(r runRow) Run {
	out := Run{ID: r.ID, State: r.State, Trigger: r.Trigger, Attempt: r.Attempt, CreatedAt: r.CreatedAt.Time.UTC(),
		AttemptedAt: optTime(r.AttemptedAt), FinishedAt: optTime(r.FinalizedAt)}
	if out.Trigger != reconcile.TriggerManual {
		out.Trigger = reconcile.TriggerPeriodic
	}
	if len(r.Output) > 0 && string(r.Output) != "null" {
		var res reconcile.Result
		if json.Unmarshal(r.Output, &res) == nil {
			if r.State == "completed" {
				out.Output = &res
			} else {
				// Failed/skipped attempts record only codes; counts stay null.
				out.ErrorCode, out.SkipReason = res.ErrorCode, res.SkipReason
			}
		}
	}
	if r.LastError != "" && r.State != "completed" {
		e := r.LastError
		if utf8.RuneCountInString(e) > maxErrorLen {
			e = string([]rune(e)[:maxErrorLen]) + "…"
		}
		out.Error = &e
	}
	return out
}
