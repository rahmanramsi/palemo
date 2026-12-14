package handlers

import (
	"net/mail"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/oapi-codegen/nullable"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/org"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/platform/pagination"
)

// Hand-written request validation for the org/users handlers (PLAN §4):
// 422 validation_failed with errors[].field equal to the request member.

var errEmptyBody = func() error {
	v := &apperr.ValidationError{}
	v.Add("body", "required", "A JSON request body is required.")
	return v
}()

func errNoFields() error {
	v := &apperr.ValidationError{}
	v.Add("body", "required", "Send at least one field.")
	return v
}

// hasControl reports control characters other than tab/newline/CR.
func hasControl(s string) bool {
	return strings.ContainsFunc(s, func(r rune) bool {
		return unicode.IsControl(r) && r != '\n' && r != '\r' && r != '\t'
	})
}

// requiredName trims s and checks 1..maxLen characters, single line.
func requiredName(v *apperr.ValidationError, field, s string, maxLen int) string {
	s = strings.TrimSpace(s)
	switch {
	case s == "":
		v.Add(field, "required", "Must not be empty.")
	case utf8.RuneCountInString(s) > maxLen:
		v.Add(field, "too_long", "Too long.")
	case !utf8.ValidString(s) || hasControl(s) || strings.ContainsAny(s, "\r\n"):
		v.Add(field, "invalid_format", "Must be a single line of text.")
	}
	return s
}

// optionalText validates a nullable long-text member. set reports whether
// the member was present; an explicit null or blank string clears it (nil).
func optionalText(v *apperr.ValidationError, field string, n nullable.Nullable[string], maxLen int) (val *string, set bool) {
	if !n.IsSpecified() {
		return nil, false
	}
	if n.IsNull() {
		return nil, true
	}
	s := strings.TrimSpace(n.MustGet())
	if s == "" {
		return nil, true
	}
	switch {
	case utf8.RuneCountInString(s) > maxLen:
		v.Add(field, "too_long", "Too long.")
	case !utf8.ValidString(s) || hasControl(s):
		v.Add(field, "invalid_format", "Contains invalid characters.")
	}
	return &s, true
}

// normalizeEmail lower-cases and trims an email and checks a plain
// addr-spec of 3..254 characters.
func normalizeEmail(v *apperr.ValidationError, field, s string) string {
	s = strings.ToLower(strings.TrimSpace(s))
	if s == "" {
		v.Add(field, "required", "Must not be empty.")
		return s
	}
	if len(s) < 3 || utf8.RuneCountInString(s) > 254 {
		v.Add(field, "out_of_range", "Must be 3 to 254 characters.")
		return s
	}
	a, err := mail.ParseAddress(s)
	at := strings.LastIndexByte(s, '@')
	if err != nil || a.Name != "" || a.Address != s || at < 1 || at == len(s)-1 || hasControl(s) {
		v.Add(field, "invalid_format", "Must be a valid email address.")
	}
	return s
}

// errParam is 400 invalid_parameter naming the parameter in errors[]
// (the same shape the generated binder's errors use).
func errParam(field, detail string) error {
	e := apperr.New(apperr.ErrBadRequest, httpx.CodeInvalidParameter, detail)
	e.Fields = []apperr.FieldError{{Field: field, Code: httpx.CodeInvalidParameter, Message: detail}}
	return e
}

// searchPrefix validates the q parameter (1..100 characters after trim)
// and lower-cases it for the prefix queries.
func searchPrefix(q *string) (*string, error) {
	if q == nil {
		return nil, nil
	}
	s := strings.ToLower(strings.TrimSpace(*q))
	if s == "" || utf8.RuneCountInString(s) > 100 || hasControl(s) {
		return nil, errParam("q", "q must be 1 to 100 characters.")
	}
	return &s, nil
}

// nameQuery validates the list q parameter (NameQuery: 1..100 characters
// after trim, no control characters) and lower-cases it; nil → "" (no
// filter). The queries match it as a literal substring of lower(name).
func nameQuery(q *string) (string, error) {
	s, err := searchPrefix(q)
	if err != nil || s == nil {
		return "", err
	}
	return *s, nil
}

// nameSort validates ?sort= of the name-sorted lists (NameSort; default name).
func nameSort[S ~string](raw *S, valid func(S) bool) (pagination.Sort, error) {
	if raw == nil {
		return pagination.ParseSort("", "name"), nil
	}
	if !valid(*raw) {
		return pagination.Sort{}, errParam("sort", "sort must be one of name, -name, created_at, -created_at.")
	}
	return pagination.ParseSort(string(*raw), "name"), nil
}

// projSort validates ?sort= of GET /projects (ProjectSort; default finish_date).
func projSort(raw *gen.ProjectSort) (pagination.Sort, error) {
	if raw == nil {
		return pagination.ParseSort("", "finish_date"), nil
	}
	if !raw.Valid() {
		return pagination.Sort{}, errParam("sort", "sort must be one of finish_date, start_date, name, created_at (prefix - for descending).")
	}
	return pagination.ParseSort(string(*raw), "finish_date"), nil
}

// nameList validates q + sort of GET /divisions, /teams, /project-templates.
func nameList(q *string, sort *gen.NameSort) (org.NameList, error) {
	qs, err := nameQuery(q)
	if err != nil {
		return org.NameList{}, err
	}
	so, err := nameSort(sort, gen.NameSort.Valid)
	return org.NameList{Q: qs, Sort: so}, err
}

// listQuery validates limit against the contract (1..MaxLimit; 400
// invalid_parameter otherwise, never silently clamped).
func listQuery(cursor *string, limit *int32) (org.ListQuery, error) {
	if limit != nil && (*limit < 1 || *limit > pagination.MaxLimit) {
		return org.ListQuery{}, errParam("limit", "limit must be between 1 and 100.")
	}
	return org.ListQuery{Cursor: cursor, Limit: pagination.PageSize(limit)}, nil
}

func nullableStr(s *string) nullable.Nullable[string] {
	if s == nil {
		return nullable.NewNullNullable[string]()
	}
	return nullable.NewNullableWithValue(*s)
}
