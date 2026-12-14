package handlers

import (
	"errors"
	"reflect"
	"slices"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
)

// API implements gen.StrictServerInterface. See the package doc.
type API struct {
	*SessionHandlers
	*MeHandlers
	*OrgHandlers
	*ObjectiveHandlers
	*ProjectHandlers
	*TaskHandlers
	*ReviewHandlers
	*TimeHandlers
	*KnowledgeHandlers
	*AuditHandlers
	*ActivityHandlers
	*DashboardHandlers
	*EcopaAuthHandlers
	*EcopaPlatformHandlers
	*KnowledgeLinkHandlers
	*KpiImportHandlers
	fallback
}

// fallback puts Unimplemented one level deeper than the feature structs.
type fallback struct{ Unimplemented }

// Unimplemented answers 501 not_implemented for every operation; its
// methods are generated (unimplemented_gen.go, `make handlers-fallback`).
type Unimplemented struct{}

var _ gen.StrictServerInterface = (*API)(nil)

// New composes the API.
func New(d *Deps) *API {
	return &API{
		SessionHandlers:       &SessionHandlers{Deps: d},
		MeHandlers:            &MeHandlers{Deps: d},
		OrgHandlers:           &OrgHandlers{Deps: d},
		ObjectiveHandlers:     &ObjectiveHandlers{Deps: d},
		ProjectHandlers:       &ProjectHandlers{Deps: d},
		TaskHandlers:          &TaskHandlers{Deps: d},
		ReviewHandlers:        &ReviewHandlers{Deps: d},
		TimeHandlers:          &TimeHandlers{Deps: d},
		KnowledgeHandlers:     &KnowledgeHandlers{Deps: d},
		AuditHandlers:         &AuditHandlers{Deps: d},
		ActivityHandlers:      &ActivityHandlers{Deps: d},
		DashboardHandlers:     &DashboardHandlers{Deps: d},
		EcopaAuthHandlers:     &EcopaAuthHandlers{Deps: d},
		EcopaPlatformHandlers: &EcopaPlatformHandlers{Deps: d},
		KnowledgeLinkHandlers: &KnowledgeLinkHandlers{Deps: d},
		KpiImportHandlers:     &KpiImportHandlers{Deps: d},
	}
}

// CodeNotImplemented is the problem code of the 501 fallback. It is not in
// openapi.yaml (no operation declares 501); see the wave-2 core report.
const CodeNotImplemented = "not_implemented"

// ErrNotImplemented is returned by the fallback; the server maps it to 501.
var ErrNotImplemented = errors.New("not implemented")

func notImplemented(op string) error {
	return &apperr.Error{Kind: ErrNotImplemented, Code: CodeNotImplemented,
		Detail: "This operation is not implemented yet.", Err: errors.New(authz.LowerFirst(op))}
}

// UnimplementedOperations returns the operationIds served by the fallback,
// sorted (used by the route parity test).
func UnimplementedOperations() []string {
	iface := reflect.TypeFor[gen.StrictServerInterface]()
	api := reflect.TypeFor[API]()
	var out []string
	for i := range iface.NumMethod() {
		name := iface.Method(i).Name
		implemented := false
		for j := range api.NumField() {
			f := api.Field(j)
			if !f.Anonymous || f.Type == reflect.TypeFor[fallback]() {
				continue
			}
			if _, ok := f.Type.MethodByName(name); ok {
				implemented = true
				break
			}
		}
		if !implemented {
			out = append(out, authz.LowerFirst(name))
		}
	}
	slices.Sort(out)
	return out
}
