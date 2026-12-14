package httpx

// ClassifyJSONDecodeError converts an error returned by a JSON decoder
// (encoding/json/v2, possibly wrapped with %w, e.g. by oapi-codegen's strict
// handlers) into the same client-safe error DecodeJSON returns:
// *http.MaxBytesError (413), *apperr.ValidationError for unknown members or
// type mismatches (422), or an apperr.ErrBadRequest malformed_json (400).
// Pass the result to WriteError.
func ClassifyJSONDecodeError(err error) error {
	if err == nil {
		return nil
	}
	return decodeError(err)
}
