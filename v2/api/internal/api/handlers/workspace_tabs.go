package handlers

import (
	"context"
	"encoding/json/v2"
	"errors"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/oapi-codegen/nullable"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
	"github.com/palemo/palemo/v2/api/internal/refnames"
)

// GET/PUT /me/workspace-tabs (WT-6): the caller's open pages, a singleton per
// (tenant, user). The scope always comes from the session principal (path
// /me, no ids in the request). Versioned with ETag/If-Match; version 0 = no
// row yet. UI state: no audit event and no Idempotency-Key (PUT is idempotent).

// storedTabs is the jsonb shape of user_workspace_tabs.state.
type storedTabs struct {
	Tabs        []storedTab `json:"tabs"`
	ActiveTabID *uuid.UUID  `json:"active_tab_id"`
}

type storedTab struct {
	ID      uuid.UUID            `json:"id"`
	RouteID string               `json:"route_id"`
	Params  map[string]uuid.UUID `json:"params"`
	Search  map[string]any       `json:"search"`
	Pinned  bool                 `json:"pinned"`
}

// GetWorkspaceTabs returns the caller's tabs; always 200 (empty, version 0,
// before the first write). Stored entries the allowlist no longer accepts
// are dropped so the response stays within the contract.
func (h *MeHandlers) GetWorkspaceTabs(ctx context.Context, _ gen.GetWorkspaceTabsRequestObject) (gen.GetWorkspaceTabsResponseObject, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return nil, err
	}
	var st storedTabs
	var version int32
	var titles refnames.Names
	err = h.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		row, err := qq.GetWorkspaceTabs(ctx, q.GetWorkspaceTabsParams{TenantID: p.TenantID, UserID: p.UserID})
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return fmt.Errorf("get workspace tabs: %w", err)
		}
		version = row.Version
		if err := json.Unmarshal(row.State, &st); err != nil {
			return fmt.Errorf("decode workspace tabs: %w", err)
		}
		st = sanitizeStoredTabs(st)
		titles, err = refnames.Resolve(ctx, qq, p, tabRefs(st))
		return err
	})
	if err != nil {
		return nil, err
	}
	return gen.GetWorkspaceTabs200JSONResponse{Body: workspaceTabsOut(st, version, titles),
		Headers: gen.GetWorkspaceTabs200ResponseHeaders{ETag: ETag(version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

// ReplaceWorkspaceTabs replaces the caller's tabs (If-Match required; "0"
// before the first write). Invalid input is 422; nothing is truncated.
func (h *MeHandlers) ReplaceWorkspaceTabs(ctx context.Context, req gen.ReplaceWorkspaceTabsRequestObject) (gen.ReplaceWorkspaceTabsResponseObject, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return nil, err
	}
	want, err := parseIfMatchFrom0(req.Params.IfMatch)
	if err != nil {
		return nil, err
	}
	if req.Body == nil {
		return nil, errEmptyBody
	}
	st, err := validateWorkspaceTabs(*req.Body)
	if err != nil {
		return nil, err
	}
	state, err := json.Marshal(st)
	if err != nil {
		return nil, fmt.Errorf("encode workspace tabs: %w", err)
	}
	var version int32
	var titles refnames.Names
	err = h.InTx(ctx, func(tx pgx.Tx) error {
		var err error
		qq := q.New(tx)
		if want == 0 {
			version, err = qq.InsertWorkspaceTabs(ctx, q.InsertWorkspaceTabsParams{TenantID: p.TenantID, UserID: p.UserID, State: state})
		} else {
			version, err = qq.UpdateWorkspaceTabs(ctx, q.UpdateWorkspaceTabsParams{TenantID: p.TenantID, UserID: p.UserID, Version: want, State: state})
		}
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrVersionMismatch
		}
		if err != nil {
			return fmt.Errorf("write workspace tabs: %w", err)
		}
		titles, err = refnames.Resolve(ctx, qq, p, tabRefs(st))
		return err
	})
	if err != nil {
		return nil, err
	}
	return gen.ReplaceWorkspaceTabs200JSONResponse{Body: workspaceTabsOut(st, version, titles),
		Headers: gen.ReplaceWorkspaceTabs200ResponseHeaders{ETag: ETag(version), XRequestId: reqctx.RequestID(ctx)}}, nil
}

// parseIfMatchFrom0 is ParseIfMatch that also accepts "0" (the ETag of the
// not-yet-written singleton).
func parseIfMatchFrom0(v string) (int32, error) {
	v = strings.TrimSpace(v)
	if len(v) < 3 || v[0] != '"' || v[len(v)-1] != '"' {
		return 0, errBadIfMatch
	}
	n, err := strconv.ParseInt(v[1:len(v)-1], 10, 32)
	if err != nil || n < 0 {
		return 0, errBadIfMatch
	}
	return int32(n), nil
}

// validateWorkspaceTabs checks the request against the route allowlist and
// returns the normalized state, or a 422 ValidationError listing every
// offending field.
func validateWorkspaceTabs(in gen.WorkspaceTabsUpdate) (storedTabs, error) {
	v := &apperr.ValidationError{}
	if in.Tabs == nil {
		v.Add("tabs", "required", "tabs is required.")
	}
	if len(in.Tabs) > MaxWorkspaceTabs {
		v.Add("tabs", "too_many", "At most 8 tabs.")
	}
	if !in.ActiveTabId.IsSpecified() {
		v.Add("active_tab_id", "required", "active_tab_id is required (null for none).")
	}
	if err := v.OrNil(); err != nil {
		return storedTabs{}, err
	}
	out := storedTabs{Tabs: make([]storedTab, 0, len(in.Tabs))}
	seen := make(map[uuid.UUID]bool, len(in.Tabs))
	for i, t := range in.Tabs {
		f := apperr.Index("tabs", i)
		if t.Id == (uuid.UUID{}) {
			v.Add(f+".id", "invalid_format", "Must be a UUID.")
		} else if seen[t.Id] {
			v.Add(f+".id", "not_allowed", "Duplicate tab id.")
		}
		seen[t.Id] = true
		st, ok := checkTab(t, f, v)
		if ok {
			out.Tabs = append(out.Tabs, st)
		}
	}
	if in.ActiveTabId.IsSpecified() && !in.ActiveTabId.IsNull() {
		id := in.ActiveTabId.MustGet()
		if !seen[id] {
			v.Add("active_tab_id", "not_allowed", "Must be the id of one of tabs, or null.")
		}
		out.ActiveTabID = &id
	}
	if err := v.OrNil(); err != nil {
		return storedTabs{}, err
	}
	return out, nil
}

// checkTab validates one tab (route, params, search). With v == nil it only
// reports whether the route and params are acceptable and silently drops
// search keys that are not (sanitizing stored state on read).
func checkTab(t gen.WorkspaceTab, f string, v *apperr.ValidationError) (storedTab, bool) {
	add := func(field, code, msg string) {
		if v != nil {
			v.Add(field, code, msg)
		}
	}
	route, ok := workspaceTabRoutes[t.RouteId]
	if !ok {
		add(f+".route_id", "not_allowed", "Route cannot be a workspace tab.")
		return storedTab{}, false
	}
	valid := true
	params := make(map[string]uuid.UUID, len(route.params))
	for name, id := range t.Params {
		if !slices.Contains(route.params, name) {
			add(f+".params."+name, "unknown_field", "Not a parameter of this route.")
			valid = false
			continue
		}
		if id == (uuid.UUID{}) {
			add(f+".params."+name, "invalid_format", "Must be a UUID.")
			valid = false
			continue
		}
		params[name] = id
	}
	for _, name := range route.params {
		if _, ok := t.Params[name]; !ok {
			add(f+".params."+name, "required", "Route parameter is required.")
			valid = false
		}
	}
	search := make(map[string]any, len(t.Search))
	for key, val := range t.Search {
		kind, ok := route.search[key]
		if !ok {
			if v != nil {
				add(f+".search."+key, "unknown_field", "Search key not allowed for this route.")
				valid = false
			}
			continue
		}
		norm, code, msg := checkSearchValue(kind, val)
		if code != "" {
			if v != nil {
				add(f+".search."+key, code, msg)
				valid = false
			}
			continue
		}
		search[key] = norm
	}
	return storedTab{ID: t.Id, RouteID: string(t.RouteId), Params: params, Search: search, Pinned: t.Pinned}, valid
}

// sanitizeStoredTabs drops stored tabs the allowlist no longer accepts (and
// their disallowed search keys), duplicates, and tabs beyond the limit; a
// dropped active tab becomes null.
func sanitizeStoredTabs(st storedTabs) storedTabs {
	out := storedTabs{Tabs: make([]storedTab, 0, len(st.Tabs))}
	seen := map[uuid.UUID]bool{}
	for _, s := range st.Tabs {
		if len(out.Tabs) == MaxWorkspaceTabs || s.ID == (uuid.UUID{}) || seen[s.ID] {
			continue
		}
		t, ok := checkTab(gen.WorkspaceTab{Id: s.ID, RouteId: gen.WorkspaceTabRouteId(s.RouteID),
			Params: s.Params, Search: s.Search, Pinned: s.Pinned}, "", nil)
		if !ok {
			continue
		}
		seen[s.ID] = true
		out.Tabs = append(out.Tabs, t)
	}
	if st.ActiveTabID != nil && seen[*st.ActiveTabID] {
		id := *st.ActiveTabID
		out.ActiveTabID = &id
	}
	return out
}

// tabParamKinds maps a route path parameter to the record it names. A
// tab's record is its route's last parameter (the KPI on the KPI edit page).
var tabParamKinds = map[string]refnames.Kind{
	"objectiveId": refnames.Objective, "kpiId": refnames.KPI, "projectId": refnames.Project,
	"templateId": refnames.Template, "taskId": refnames.Task, "reviewId": refnames.Review,
	"id": refnames.Knowledge, "divisionId": refnames.Division,
}

// tabSearchKinds maps a route's titleSearch key to the record it names.
var tabSearchKinds = map[string]refnames.Kind{"division": refnames.Division}

// tabRecord returns the record a (sanitized) tab points to: its route's last
// path parameter, or for routes without one the titleSearch key (e.g.
// ?division= → the division; no record without it).
func tabRecord(t storedTab) (refnames.Kind, uuid.UUID, bool) {
	rt := workspaceTabRoutes[gen.WorkspaceTabRouteId(t.RouteID)]
	ps := rt.params
	if len(ps) == 0 {
		k, ok := tabSearchKinds[rt.titleSearch]
		if !ok {
			return "", uuid.UUID{}, false
		}
		s, _ := t.Search[rt.titleSearch].(string)
		id, err := uuid.Parse(s)
		if err != nil || id == (uuid.UUID{}) {
			return "", uuid.UUID{}, false
		}
		return k, id, true
	}
	name := ps[len(ps)-1]
	k, ok := tabParamKinds[name]
	return k, t.Params[name], ok
}

// tabRefs collects the tabs' records for one lookup per record type (WT-7:
// titles are resolved per response, never stored).
func tabRefs(st storedTabs) refnames.Set {
	set := refnames.Set{}
	for _, t := range st.Tabs {
		if k, id, ok := tabRecord(t); ok {
			set.Add(k, id)
		}
	}
	return set
}

func workspaceTabsOut(st storedTabs, version int32, names refnames.Names) gen.WorkspaceTabs {
	out := gen.WorkspaceTabs{Tabs: make([]gen.WorkspaceTab, 0, len(st.Tabs)), Limit: MaxWorkspaceTabs, Version: version,
		Titles: make(map[string]*string, len(st.Tabs))}
	for _, t := range st.Tabs {
		out.Tabs = append(out.Tabs, gen.WorkspaceTab{Id: t.ID, RouteId: gen.WorkspaceTabRouteId(t.RouteID),
			Params: t.Params, Search: t.Search, Pinned: t.Pinned})
		var title *string
		if k, id, ok := tabRecord(t); ok {
			title = names.Get(k, id)
		}
		out.Titles[t.ID.String()] = title
	}
	if st.ActiveTabID != nil {
		out.ActiveTabId = nullable.NewNullableWithValue(*st.ActiveTabID)
	} else {
		out.ActiveTabId = nullable.NewNullNullable[uuid.UUID]()
	}
	return out
}
