// Package apicodec installs the process-wide JSON codec used by the code that
// oapi-codegen generates (internal/api/gen) and maps generated request errors
// to RFC 9457 problems.
//
// oapi-codegen's strict handlers decode request bodies with
// runtime.BindJSONBody, which by default uses encoding/json v1 and accepts
// unknown members, case-insensitive names, duplicate names and trailing data
// (phase-0 spike). Install replaces that codec with encoding/json/v2 plus
// RejectUnknownMembers(true) (PLAN §4), so generated handlers reject all of
// those like httpx.DecodeJSON does.
package apicodec

import (
	"encoding/json/v2"
	"io"
	"sync"

	"github.com/oapi-codegen/runtime"

	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
)

// decodeOpts is applied to every request body decode.
var decodeOpts = json.JoinOptions(json.RejectUnknownMembers(true))

// Codec implements runtime.JSONCodec and runtime.StreamingJSONCodec with
// encoding/json/v2. Marshalling uses v2 defaults (nil slices encode as [],
// nil maps as {}) plus httpx.MarshalOptions, which encode an unspecified or
// null nullable.Nullable[T] as JSON null (omitted when tagged omitempty)
// instead of the zero T, so handlers cannot leak "" or a zero time.
type Codec struct{}

var (
	_ runtime.JSONCodec          = Codec{}
	_ runtime.StreamingJSONCodec = Codec{}
)

func (Codec) Marshal(v any) ([]byte, error) { return json.Marshal(v, httpx.MarshalOptions) }

// Unmarshal decodes strictly and then rejects explicit nulls the contract
// does not allow (httpx.RejectNulls: null body, null for non-nullable members).
func (Codec) Unmarshal(data []byte, v any) error {
	if err := json.Unmarshal(data, v, decodeOpts); err != nil {
		return err
	}
	return httpx.RejectNulls(data, v)
}
func (Codec) MarshalWrite(w io.Writer, v any) error {
	return json.MarshalWrite(w, v, httpx.MarshalOptions)
}

// UnmarshalRead reads the whole body (already capped by the body limit
// middlewares) and decodes it like Unmarshal.
func (c Codec) UnmarshalRead(r io.Reader, v any) error {
	data, err := io.ReadAll(r)
	if err != nil {
		return err
	}
	return c.Unmarshal(data, v)
}

var installOnce sync.Once

// Install sets Codec as the oapi-codegen runtime codec. It is process-wide
// and idempotent; call it before serving generated routes.
func Install() {
	installOnce.Do(func() { runtime.SetJSONCodec(Codec{}) })
}
