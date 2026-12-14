package handlers

import (
	"strconv"
	"strings"

	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
)

// ETag returns the strong ETag `"<version>"` for a versioned resource.
func ETag(version int32) string { return `"` + strconv.FormatInt(int64(version), 10) + `"` }

// ErrVersionMismatch is 412 version_mismatch: If-Match is stale.
var ErrVersionMismatch = apperr.New(apperr.ErrPrecondition, httpx.CodeVersionMismatch,
	"The resource was changed by someone else. Reload and retry.")

var errBadIfMatch = apperr.New(apperr.ErrBadRequest, httpx.CodeInvalidParameter,
	"If-Match must be an ETag of the form \"<version>\".")

// ParseIfMatch parses a required If-Match value (the generated binder
// already answers 428 precondition_required when it is missing). A
// malformed value is 400 invalid_parameter. Only one strong ETag is accepted.
func ParseIfMatch(v string) (int32, error) {
	v = strings.TrimSpace(v)
	if len(v) < 3 || v[0] != '"' || v[len(v)-1] != '"' {
		return 0, errBadIfMatch
	}
	n, err := strconv.ParseInt(v[1:len(v)-1], 10, 32)
	if err != nil || n < 1 {
		return 0, errBadIfMatch
	}
	return int32(n), nil
}

// ParseIfMatchOptional parses an optional If-Match (IfMatchOptional);
// present is false when the header was absent.
func ParseIfMatchOptional(v *string) (version int32, present bool, err error) {
	if v == nil {
		return 0, false, nil
	}
	version, err = ParseIfMatch(*v)
	return version, err == nil, err
}

// CheckVersion returns ErrVersionMismatch when want != current. Prefer
// passing the version into the UPDATE … WHERE version = $n query and
// returning ErrVersionMismatch when it matched no row (after a GetX that
// distinguishes 404); CheckVersion is for reads under FOR UPDATE.
func CheckVersion(want, current int32) error {
	if want != current {
		return ErrVersionMismatch
	}
	return nil
}
