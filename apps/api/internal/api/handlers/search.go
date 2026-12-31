package handlers

import (
	"context"
	"strings"
	"unicode/utf8"

	"github.com/oapi-codegen/nullable"

	"github.com/palemo/palemo/api/internal/api/gen"
	"github.com/palemo/palemo/api/internal/platform/reqctx"
	"github.com/palemo/palemo/api/internal/search"
)

type SearchHandlers struct {
	*Deps
}

func globalQuery(raw string) (string, error) {
	s := strings.TrimSpace(raw)
	if n := utf8.RuneCountInString(s); n < search.MinQuery || n > search.MaxQuery || !utf8.ValidString(s) || hasControl(s) {
		return "", errParam("q", "q must be 2 to 100 characters.")
	}
	return s, nil
}

func searchDivisionOut(d search.Division) gen.DivisionRef {
	return gen.DivisionRef{Id: d.ID, Name: d.Name}
}

func (h *SearchHandlers) Search(ctx context.Context, req gen.SearchRequestObject) (gen.SearchResponseObject, error) {
	text, err := globalQuery(req.Params.Q)
	if err != nil {
		return nil, err
	}
	r, err := (&search.Service{InTx: h.InTx}).Search(ctx, text)
	if err != nil {
		return nil, err
	}
	return gen.Search200JSONResponse{Body: gen.SearchResults{
		Tasks: mapItems(r.Tasks, func(t search.Task) gen.SearchTask {
			return gen.SearchTask{Id: t.ID, Key: t.Key, Title: t.Title, Status: gen.TaskStatus(t.Status), Division: searchDivisionOut(t.Division)}
		}),
		Projects: mapItems(r.Projects, func(p search.Project) gen.SearchProject {
			return gen.SearchProject{Id: p.ID, Name: p.Name, Status: gen.ProjectStatus(p.Status), Division: searchDivisionOut(p.Division)}
		}),
		Kpis: mapItems(r.KPIs, func(k search.KPI) gen.SearchKpi {
			return gen.SearchKpi{Id: k.ID, Name: k.Name, ObjectiveId: k.ObjectiveID, Year: int32(k.Year), Division: searchDivisionOut(k.Division)}
		}),
		People: mapItems(r.People, func(p search.Person) gen.SearchPerson {
			out := gen.SearchPerson{Id: p.ID, Name: p.Name, Division: nullable.NewNullNullable[gen.DivisionRef]()}
			if p.Division != nil {
				out.Division = nullable.NewNullableWithValue(searchDivisionOut(*p.Division))
			}
			return out
		}),
		Knowledge: mapItems(r.Knowledge, func(k search.Knowledge) gen.SearchKnowledge {
			return gen.SearchKnowledge{Id: k.ID, Title: k.Title, Kind: gen.KnowledgeKind(k.Kind), Status: gen.KnowledgeStatus(k.Status), Division: searchDivisionOut(k.Division)}
		}),
	}, Headers: gen.Search200ResponseHeaders{XRequestId: reqctx.RequestID(ctx)}}, nil
}
