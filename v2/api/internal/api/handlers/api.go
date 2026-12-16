package handlers

import (
	"errors"
	"reflect"
	"slices"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
)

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
	*CollabHandlers
	fallback
}

type fallback struct{ Unimplemented }

type Unimplemented struct{}

var _ gen.StrictServerInterface = (*API)(nil)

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
		CollabHandlers:        &CollabHandlers{Deps: d},
	}
}

const CodeNotImplemented = "not_implemented"

var ErrNotImplemented = errors.New("not implemented")

func notImplemented(op string) error {
	return &apperr.Error{Kind: ErrNotImplemented, Code: CodeNotImplemented,
		Detail: "This operation is not implemented yet.", Err: errors.New(authz.LowerFirst(op))}
}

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
