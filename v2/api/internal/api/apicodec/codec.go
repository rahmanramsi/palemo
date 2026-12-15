package apicodec

import (
	"encoding/json/v2"
	"io"
	"sync"

	"github.com/oapi-codegen/runtime"

	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
)

var decodeOpts = json.JoinOptions(json.RejectUnknownMembers(true))

type Codec struct{}

var (
	_ runtime.JSONCodec          = Codec{}
	_ runtime.StreamingJSONCodec = Codec{}
)

func (Codec) Marshal(v any) ([]byte, error) { return json.Marshal(v, httpx.MarshalOptions) }

func (Codec) Unmarshal(data []byte, v any) error {
	if err := json.Unmarshal(data, v, decodeOpts); err != nil {
		return err
	}
	return httpx.RejectNulls(data, v)
}
func (Codec) MarshalWrite(w io.Writer, v any) error {
	return json.MarshalWrite(w, v, httpx.MarshalOptions)
}

func (c Codec) UnmarshalRead(r io.Reader, v any) error {
	data, err := io.ReadAll(r)
	if err != nil {
		return err
	}
	return c.Unmarshal(data, v)
}

var installOnce sync.Once

func Install() {
	installOnce.Do(func() { runtime.SetJSONCodec(Codec{}) })
}
