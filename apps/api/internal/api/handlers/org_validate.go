package handlers

import (
	"net/mail"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/oapi-codegen/nullable"

	"github.com/palemo/palemo/api/internal/api/gen"
	"github.com/palemo/palemo/api/internal/collab"
	"github.com/palemo/palemo/api/internal/org"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/httpx"
	"github.com/palemo/palemo/api/internal/platform/pagination"
)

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

func hasControl(s string) bool {
	return strings.ContainsFunc(s, func(r rune) bool {
		return unicode.IsControl(r) && r != '\n' && r != '\r' && r != '\t'
	})
}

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

func optionalMarkdown(v *apperr.ValidationError, field string, n nullable.Nullable[string], maxLen int) (val *string, set bool) {
	val, set = optionalText(v, field, n, maxLen)
	if val != nil && collab.NestedTooDeep(*val) {
		v.Add(field, "invalid_format", "Quotes and lists nest at most 50 levels.")
	}
	return val, set
}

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

func errParam(field, detail string) error {
	e := apperr.New(apperr.ErrBadRequest, httpx.CodeInvalidParameter, detail)
	e.Fields = []apperr.FieldError{{Field: field, Code: httpx.CodeInvalidParameter, Message: detail}}
	return e
}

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

func nameQuery(q *string) (string, error) {
	s, err := searchPrefix(q)
	if err != nil || s == nil {
		return "", err
	}
	return *s, nil
}

func nameSort[S ~string](raw *S, valid func(S) bool) (pagination.Sort, error) {
	if raw == nil {
		return pagination.ParseSort("", "name"), nil
	}
	if !valid(*raw) {
		return pagination.Sort{}, errParam("sort", "sort must be one of name, -name, created_at, -created_at.")
	}
	return pagination.ParseSort(string(*raw), "name"), nil
}

func projSort(raw *gen.ProjectSort) (pagination.Sort, error) {
	if raw == nil {
		return pagination.ParseSort("", "finish_date"), nil
	}
	if !raw.Valid() {
		return pagination.Sort{}, errParam("sort", "sort must be one of finish_date, start_date, name, created_at, updated_at (prefix - for descending).")
	}
	return pagination.ParseSort(string(*raw), "finish_date"), nil
}

func nameList(q *string, sort *gen.NameSort) (org.NameList, error) {
	qs, err := nameQuery(q)
	if err != nil {
		return org.NameList{}, err
	}
	so, err := nameSort(sort, gen.NameSort.Valid)
	return org.NameList{Q: qs, Sort: so}, err
}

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
