package handlers

import (
	"net/http"

	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
)

type EcopaRootHandlers struct{ *Deps }

func NewEcopaRoot(d *Deps) *EcopaRootHandlers { return &EcopaRootHandlers{Deps: d} }

func writeRootProblem(w http.ResponseWriter, r *http.Request, status int, code, detail string) {
	httpx.WriteProblem(w, r, httpx.NewProblem(status, code, detail))
}
