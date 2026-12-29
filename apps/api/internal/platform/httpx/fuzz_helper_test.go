package httpx_test

import (
	"encoding/json/jsontext"
	"encoding/json/v2"
)

func decodeObject(b []byte) (map[string]jsontext.Value, bool) {
	var m map[string]jsontext.Value
	if err := json.Unmarshal(b, &m); err != nil {
		return nil, false
	}
	return m, m != nil
}
