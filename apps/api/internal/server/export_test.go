package server

import (
	"log/slog"
	"testing"
)

type SpecOperation struct {
	ID              string
	Pattern         string
	Success         []int
	IdempotencyKey  bool
	IfMatch         bool
	IfMatchOptional bool
	HasBody         bool
}

func SpecOperations(t *testing.T) []SpecOperation {
	t.Helper()
	var out []SpecOperation
	for _, op := range loadSpecOps(t) {
		out = append(out, SpecOperation{ID: op.id, Pattern: op.pattern, Success: op.success, IdempotencyKey: op.idempotencyKey,
			IfMatch: op.ifMatch, IfMatchOptional: op.ifMatchOptional, HasBody: op.hasBody})
	}
	return out
}

func RegisteredPatterns() []string {
	return newRouter(Options{API: fullAPI{}}, slog.New(slog.DiscardHandler)).Patterns()
}
