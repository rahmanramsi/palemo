package budget

import (
	_ "embed"
	"encoding/json/v2"
	"fmt"
	"maps"
	"net/http"
	"slices"
	"strings"

	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/loadtest/calls"
)

//go:embed budgets.json
var file []byte

type Limit struct {
	Queries    int   `json:"queries"`
	ResponseKB int64 `json:"response_kb,omitzero"`
	Blocks     int64 `json:"blocks,omitzero"`
}

type Budgets struct {
	Defaults struct {
		ResponseKB int64 `json:"response_kb"`
		Blocks     int64 `json:"blocks"`
	} `json:"defaults"`
	ScanRows      int64             `json:"scan_rows"`
	ScanExceptOf  []string          `json:"scan_except_of"`
	Operations    map[string]Limit  `json:"operations"`
	NotMeasured   map[string]string `json:"not_measured"`
	ScanException map[string]string `json:"scan_exceptions"`
}

func Load() (*Budgets, error) {
	b := &Budgets{}
	if err := json.Unmarshal(file, b, json.RejectUnknownMembers(true)); err != nil {
		return nil, fmt.Errorf("budgets.json: %w", err)
	}
	return b, nil
}

func (b *Budgets) Limit(key string) (Limit, bool) {
	l, ok := b.Operations[key]
	if l.ResponseKB == 0 {
		l.ResponseKB = b.Defaults.ResponseKB
	}
	if l.Blocks == 0 {
		l.Blocks = b.Defaults.Blocks
	}
	return l, ok
}

func (b *Budgets) Problems(policies map[string]authz.Policy, measured []calls.Call) []string {
	var out []string
	called, keys := map[string]bool{}, map[string]bool{}
	for _, c := range measured {
		called[c.Operation], keys[c.Key()] = true, true
		if _, ok := b.Operations[c.Key()]; !ok {
			out = append(out, fmt.Sprintf("%s has no row in budgets.json", c.Key()))
		}
	}
	for _, id := range slices.Sorted(maps.Keys(policies)) {
		reason, skipped := b.NotMeasured[id]
		switch {
		case called[id] && skipped:
			out = append(out, fmt.Sprintf("%s is measured and also listed in not_measured", id))
		case skipped && strings.TrimSpace(reason) == "":
			out = append(out, fmt.Sprintf("%s is in not_measured without a reason", id))
		case !called[id] && !skipped && strings.HasPrefix(policies[id].Pattern, http.MethodGet+" "):
			out = append(out, fmt.Sprintf("%s has no request in internal/loadtest/calls: add one and give it a row in budgets.json", id))
		case !called[id] && !skipped:
			out = append(out, fmt.Sprintf("%s has no request in internal/loadtest/calls and no reason in not_measured", id))
		}
	}
	for _, key := range slices.Sorted(maps.Keys(b.Operations)) {
		if !keys[key] {
			out = append(out, fmt.Sprintf("budgets.json row %s matches no request", key))
		}
	}
	for _, id := range slices.Sorted(maps.Keys(b.NotMeasured)) {
		if _, ok := policies[id]; !ok {
			out = append(out, fmt.Sprintf("not_measured lists %s, which is not an operation", id))
		}
	}
	return out
}
