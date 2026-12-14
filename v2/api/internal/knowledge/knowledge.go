package knowledge

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"slices"
	"strconv"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/docx"
	"github.com/palemo/palemo/v2/api/internal/knowledgelinks"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/platform/pagination"
)

// Limits (openapi.yaml Knowledge*; the body limit is also a DB CHECK).
const (
	MaxTitle     = 200
	MaxBodyBytes = 65536
	MaxShares    = 50
	MaxQuery     = 200
)

// SearchCandidateCap bounds the GIN candidate ids of one search
// (knowledge_search_ids, migration 000012).
const SearchCandidateCap = 1000

// Kinds (contract KnowledgeKind; DB CHECK).
var Kinds = []string{"sop", "guide", "reference", "note"}

// Share target types.
const (
	ShareDivision = "division"
	ShareTeam     = "team"
)

// TxRunner runs fn in the caller's tenant transaction (handlers.Deps.InTx).
type TxRunner func(ctx context.Context, fn func(tx pgx.Tx) error) error

// Service implements the knowledge use cases (PLAN phase 6).
type Service struct {
	InTx TxRunner
}

// Share is one share target.
type Share struct {
	Type string // division | team
	ID   uuid.UUID
	Name string
}

// Item is a knowledge item; Body/Shares/CanEdit are set on detail reads only.
type Item struct {
	ID           uuid.UUID
	DivisionID   uuid.UUID
	DivisionName string
	AuthorID     uuid.UUID
	AuthorName   string
	Kind         string
	Title        string
	Body         string
	Version      int32
	// VersionOffset is knowledge_items.version_offset (detail and list reads; 0 or
	// 1): DisplayVersion = Version − VersionOffset.
	VersionOffset int32
	CreatedAt     time.Time
	UpdatedAt     time.Time
	Shares        []Share
	CanEdit       bool
	// SharesCount is set on list reads: non-deleted share targets (one
	// grouped count per page, KnowledgeShareCounts).
	SharesCount int32
	// Format is knowledge_items.content_format (FormatMarkdown | FormatDocx).
	Format string
	// Detail reads only: the stored document (nil without one), its reading
	// view (nil without a document or when extraction failed) and the
	// readable linked records (knowledgelinks.ListForKnowledge).
	Document               *Document
	Reading                *docx.Reading
	LinkedTargets          []knowledgelinks.LinkedTarget
	LinkedTargetsTruncated bool
}

var errVersionMismatch = apperr.New(apperr.ErrPrecondition, httpx.CodeVersionMismatch,
	"The resource was changed by someone else. Reload and retry.")

func notFoundIfNoRows(err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return apperr.ErrNotFound
	}
	return err
}

func ptrText(s *string) pgtype.Text {
	if s == nil {
		return pgtype.Text{}
	}
	return pgtype.Text{String: *s, Valid: true}
}

func ts(t time.Time) pgtype.Timestamptz { return pgtype.Timestamptz{Time: t, Valid: true} }

// bodyDigest is what the audit log keeps of a body (never the text).
func bodyDigest(body string) (int, string) {
	sum := sha256.Sum256([]byte(body))
	return len(body), hex.EncodeToString(sum[:])
}

func shareKeys(s []Share) []string {
	out := make([]string, 0, len(s))
	for _, x := range s {
		out = append(out, x.Type+":"+x.ID.String())
	}
	slices.Sort(out)
	return out
}

// ---- visibility -----------------------------------------------------------

// callerTeams loads the non-deleted teams of the caller (team shares).
func callerTeams(ctx context.Context, qq *q.Queries, p authz.Principal) ([]uuid.UUID, error) {
	return qq.KnowledgeCallerTeams(ctx, q.KnowledgeCallerTeamsParams{TenantID: p.TenantID, UserID: p.UserID})
}

// resourceFor computes the authz facts of an item. IsShared is only
// evaluated when it can matter (the owning division is not readable and the
// caller is not the author), saving the team lookup otherwise.
func resourceFor(ctx context.Context, qq *q.Queries, p authz.Principal, divisionID, authorID uuid.UUID, shares []Share) (authz.Resource, error) {
	return ReadResource(p, divisionID, authorID, shares, func() ([]uuid.UUID, error) { return callerTeams(ctx, qq, p) })
}

// ReadResource is resourceFor for callers that check several items at once
// (internal/refnames): teams returns the caller's team ids; it is called
// only when a team share can matter, and may memoize across items.
func ReadResource(p authz.Principal, divisionID, authorID uuid.UUID, shares []Share, teams func() ([]uuid.UUID, error)) (authz.Resource, error) {
	res := authz.Resource{DivisionID: divisionID, IsCreator: authorID == p.UserID}
	if p.CanReadDivision(divisionID) || res.IsCreator {
		return res, nil
	}
	vis := authz.ReadableDivisions(p)
	var mine []uuid.UUID
	loaded := false
	for _, s := range shares {
		switch s.Type {
		case ShareDivision:
			if vis.All || slices.Contains(vis.IDs, s.ID) {
				res.IsShared = true
				return res, nil
			}
		case ShareTeam:
			if !loaded {
				t, err := teams()
				if err != nil {
					return res, err
				}
				mine, loaded = t, true
			}
			if slices.Contains(mine, s.ID) {
				res.IsShared = true
				return res, nil
			}
		}
	}
	return res, nil
}

func loadShares(ctx context.Context, qq *q.Queries, tenantID, itemID uuid.UUID) ([]Share, error) {
	rows, err := qq.ListKnowledgeShares(ctx, q.ListKnowledgeSharesParams{TenantID: tenantID, ItemID: itemID})
	if err != nil {
		return nil, err
	}
	out := make([]Share, 0, len(rows))
	for _, r := range rows {
		switch {
		case r.DivisionID != nil:
			out = append(out, Share{Type: ShareDivision, ID: *r.DivisionID, Name: r.Name})
		case r.TeamID != nil:
			out = append(out, Share{Type: ShareTeam, ID: *r.TeamID, Name: r.Name})
		}
	}
	return out, nil
}

// loadDetail reads an item with shares and computes can_edit; unreadable → 404.
func loadDetail(ctx context.Context, qq *q.Queries, p authz.Principal, id uuid.UUID) (Item, error) {
	r, err := qq.GetKnowledge(ctx, q.GetKnowledgeParams{TenantID: p.TenantID, ID: id})
	if err != nil {
		return Item{}, notFoundIfNoRows(err)
	}
	shares, err := loadShares(ctx, qq, p.TenantID, id)
	if err != nil {
		return Item{}, err
	}
	res, err := resourceFor(ctx, qq, p, r.DivisionID, r.AuthorID, shares)
	if err != nil {
		return Item{}, err
	}
	if err := authz.Require(ctx, authz.ActionKnowledgeRead, res); err != nil {
		return Item{}, err
	}
	links, truncated, err := knowledgelinks.ListForKnowledge(ctx, qq, p, id)
	if err != nil {
		return Item{}, err
	}
	doc, reading := documentOf(r)
	return Item{
		ID: r.ID, DivisionID: r.DivisionID, DivisionName: r.DivisionName, AuthorID: r.AuthorID,
		AuthorName: r.AuthorName, Kind: r.Kind, Title: r.Title, Body: r.BodyMarkdown, Version: r.Version,
		VersionOffset: int32(r.VersionOffset),
		CreatedAt:     r.CreatedAt.Time.UTC(), UpdatedAt: r.UpdatedAt.Time.UTC(), Shares: shares,
		CanEdit: authz.Decide(p, authz.ActionKnowledgeWrite, res).Allowed(),
		Format:  r.ContentFormat, Document: doc, Reading: reading,
		LinkedTargets: links, LinkedTargetsTruncated: truncated,
	}, nil
}

// DisplayVersion is the version shown to people (KnowledgeDetail.
// display_version, ≥ 1); If-Match/ETag keep using Version.
func (i Item) DisplayVersion() int32 {
	if v := i.Version - i.VersionOffset; v >= 1 {
		return v
	}
	return max(i.Version, 1)
}

// ---- list -----------------------------------------------------------------

// ListFilter is the validated listKnowledge query.
type ListFilter struct {
	DivisionID *uuid.UUID
	Kind       *string
	Q          *string
	Cursor     *string
	Limit      int
}

type listRow = q.ListKnowledgeAllRow

func idList(ids []uuid.UUID) string {
	s := "[" + strconv.Itoa(len(ids)) + "]"
	for _, id := range ids {
		s += id.String() + ","
	}
	return s
}

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

// farFuture is the open upper bound of the first page (updated_at DESC).
var farFuture = time.Date(9999, 12, 31, 0, 0, 0, 0, time.UTC)

// ListKnowledge lists readable items ordered by updated_at DESC, id DESC.
// The read predicate is applied in SQL: admins/managers read the tenant-wide
// list; everyone else gets the union of owning-division, own, division-share
// and team-share branches (each keyset-limited; no OR).
func (s *Service) ListKnowledge(ctx context.Context, f ListFilter) (pagination.Page[Item], error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return pagination.Page[Item]{}, err
	}
	if err := authz.Require(ctx, authz.ActionKnowledgeList, authz.Resource{}); err != nil {
		return pagination.Page[Item]{}, err
	}
	vis := authz.ReadableDivisions(p)
	filters := pagination.Filters{"kind": deref(f.Kind), "q": deref(f.Q)}
	if f.DivisionID != nil {
		filters["division_id"] = f.DivisionID.String()
	}
	if !vis.All {
		ids := slices.Clone(vis.IDs)
		slices.SortFunc(ids, uuid.UUID.Compare)
		filters["divisions"] = idList(ids)
	}
	fh := pagination.FilterHash("knowledge:updated_desc", filters)
	// Items owned by an archived division (000034) are hidden unless
	// ?division_id= scopes the list.
	hide := f.DivisionID == nil

	var out pagination.Page[Item]
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		all := vis.All && f.DivisionID == nil
		var sp q.ListKnowledgeScopedParams
		if !all {
			sp = q.ListKnowledgeScopedParams{TenantID: p.TenantID, DivisionIds: []uuid.UUID{}, AuthorID: uuid.Nil(),
				ShareDivisionIds: []uuid.UUID{}, TeamIds: []uuid.UUID{}, HideArchived: hide}
			switch {
			case vis.All: // admin/manager with ?division_id=
				sp.DivisionIds = []uuid.UUID{*f.DivisionID}
			case f.DivisionID != nil && slices.Contains(vis.IDs, *f.DivisionID):
				sp.DivisionIds = []uuid.UUID{*f.DivisionID} // every item of it is readable
			default:
				if f.DivisionID == nil {
					sp.DivisionIds = vis.IDs
				}
				sp.OwnerDivisionID = f.DivisionID
				sp.AuthorID = p.UserID
				sp.ShareDivisionIds = vis.IDs
				teams, err := callerTeams(ctx, qq, p)
				if err != nil {
					return err
				}
				sp.TeamIds = teams
			}
		}
		// Filters as index-friendly constants (no coalesce): all kinds when
		// unfiltered; search via GIN candidates, or the row filter when the
		// candidate cap is reached (a dense term fills pages quickly).
		kinds := Kinds
		if f.Kind != nil {
			kinds = []string{*f.Kind}
		}
		mode, matchIDs, qs := "", []uuid.UUID{}, deref(f.Q)
		if f.Q != nil {
			ids, err := qq.KnowledgeSearchIDs(ctx, q.KnowledgeSearchIDsParams{Q: qs, Cap: SearchCandidateCap, TenantID: p.TenantID})
			if err != nil {
				return err
			}
			mode, matchIDs = "ids", ids
			if len(ids) >= SearchCandidateCap {
				mode, matchIDs = "fts", []uuid.UUID{}
			}
		}
		fetch := func(after []string, id uuid.UUID, limit int32, backward bool) ([]listRow, error) {
			at := farFuture
			if backward {
				at = time.Time{}
			}
			if after != nil {
				if len(after) != 1 {
					return nil, pagination.ErrInvalidCursor
				}
				t, err := time.Parse(time.RFC3339Nano, after[0])
				if err != nil {
					return nil, pagination.ErrInvalidCursor
				}
				at = t
			}
			switch {
			case all && !backward:
				return qq.ListKnowledgeAll(ctx, q.ListKnowledgeAllParams{TenantID: p.TenantID, HideArchived: hide, Kinds: kinds,
					SearchMode: mode, MatchIds: matchIDs, Q: qs, AfterAt: ts(at), AfterID: id, RowLimit: limit})
			case all:
				rs, err := qq.ListKnowledgeAllBefore(ctx, q.ListKnowledgeAllBeforeParams{TenantID: p.TenantID, HideArchived: hide, Kinds: kinds,
					SearchMode: mode, MatchIds: matchIDs, Q: qs, BeforeAt: ts(at), BeforeID: id, RowLimit: limit})
				return conv(rs, func(r q.ListKnowledgeAllBeforeRow) listRow { return listRow(r) }), err
			case !backward:
				pp := sp
				pp.Kinds, pp.SearchMode, pp.MatchIds, pp.Q = kinds, mode, matchIDs, qs
				pp.AfterAt, pp.AfterID, pp.RowLimit = ts(at), id, limit
				rs, err := qq.ListKnowledgeScoped(ctx, pp)
				return conv(rs, func(r q.ListKnowledgeScopedRow) listRow { return listRow(r) }), err
			default:
				rs, err := qq.ListKnowledgeScopedBefore(ctx, q.ListKnowledgeScopedBeforeParams{
					TenantID: p.TenantID, DivisionIds: sp.DivisionIds, Kinds: kinds, SearchMode: mode, MatchIds: matchIDs,
					Q: qs, BeforeAt: ts(at), BeforeID: id,
					RowLimit: limit, AuthorID: sp.AuthorID, OwnerDivisionID: sp.OwnerDivisionID,
					ShareDivisionIds: sp.ShareDivisionIds, TeamIds: sp.TeamIds, HideArchived: sp.HideArchived,
				})
				return conv(rs, func(r q.ListKnowledgeScopedBeforeRow) listRow { return listRow(r) }), err
			}
		}
		key := func(r listRow) ([]string, uuid.UUID) {
			return []string{r.UpdatedAt.Time.UTC().Format(time.RFC3339Nano)}, r.ID
		}
		page, err := pagination.Keyset(f.Cursor, f.Limit, fh, key, nil, fetch)
		if err != nil {
			return err
		}
		out = pagination.MapPage(page, func(r listRow) Item {
			return Item{ID: r.ID, DivisionID: r.DivisionID, DivisionName: r.DivisionName, AuthorID: r.AuthorID,
				AuthorName: r.AuthorName, Kind: r.Kind, Title: r.Title, Version: r.Version, VersionOffset: int32(r.VersionOffset),
				CreatedAt: r.CreatedAt.Time.UTC(), UpdatedAt: r.UpdatedAt.Time.UTC(), Format: r.ContentFormat}
		})
		return fillShareCounts(ctx, qq, p.TenantID, out.Items)
	})
	return out, err
}

// fillShareCounts sets SharesCount for a list page with ONE grouped count
// over the page's ids (no N+1); items without shares stay 0.
func fillShareCounts(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, items []Item) error {
	if len(items) == 0 {
		return nil
	}
	ids := make([]uuid.UUID, 0, len(items))
	for _, it := range items {
		ids = append(ids, it.ID)
	}
	rows, err := qq.KnowledgeShareCounts(ctx, q.KnowledgeShareCountsParams{TenantID: tenantID, ItemIds: ids})
	if err != nil {
		return err
	}
	n := make(map[uuid.UUID]int32, len(rows))
	for _, r := range rows {
		n[r.ItemID] = r.SharesCount
	}
	for i := range items {
		items[i].SharesCount = n[items[i].ID]
	}
	return nil
}

func conv[A, B any](in []A, f func(A) B) []B {
	out := make([]B, 0, len(in))
	for _, a := range in {
		out = append(out, f(a))
	}
	return out
}

// ---- get --------------------------------------------------------------------

// GetKnowledge returns a readable item with its raw Markdown body (404 otherwise).
func (s *Service) GetKnowledge(ctx context.Context, id uuid.UUID) (Item, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Item{}, err
	}
	var out Item
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		out, err = loadDetail(ctx, q.New(tx), p, id)
		return err
	})
	return out, err
}

// ---- shares -----------------------------------------------------------------

// ShareInput is one validated share target (handler: type, no duplicates,
// not the owning division).
type ShareInput struct {
	Type string
	ID   uuid.UUID
}

// checkShares verifies the targets exist in the tenant (422 shares[i].id
// not_found) and that none is the owning division (not_allowed).
func checkShares(ctx context.Context, qq *q.Queries, tenantID, owner uuid.UUID, in []ShareInput) (divs, teams []uuid.UUID, err error) {
	divs, teams = []uuid.UUID{}, []uuid.UUID{}
	for _, s := range in {
		if s.Type == ShareDivision {
			divs = append(divs, s.ID)
		} else {
			teams = append(teams, s.ID)
		}
	}
	var okDivs, okTeams []uuid.UUID
	if len(divs) > 0 {
		if okDivs, err = qq.KnowledgeExistingDivisions(ctx, q.KnowledgeExistingDivisionsParams{TenantID: tenantID, Ids: divs}); err != nil {
			return nil, nil, err
		}
	}
	if len(teams) > 0 {
		if okTeams, err = qq.KnowledgeExistingTeams(ctx, q.KnowledgeExistingTeamsParams{TenantID: tenantID, Ids: teams}); err != nil {
			return nil, nil, err
		}
	}
	v := &apperr.ValidationError{}
	for i, s := range in {
		f := apperr.Index("shares", i) + ".id"
		switch {
		case s.Type == ShareDivision && s.ID == owner:
			v.Add(f, "not_allowed", "The owning division already reads the item.")
		case s.Type == ShareDivision && !slices.Contains(okDivs, s.ID),
			s.Type == ShareTeam && !slices.Contains(okTeams, s.ID):
			v.Add(f, "not_found", "Division or team not found.")
		}
	}
	return divs, teams, v.OrNil()
}

func writeShares(ctx context.Context, qq *q.Queries, tenantID, itemID uuid.UUID, divs, teams []uuid.UUID) error {
	if len(divs) > 0 {
		if err := qq.InsertKnowledgeDivisionShares(ctx, q.InsertKnowledgeDivisionSharesParams{TenantID: tenantID, ItemID: itemID, DivisionIds: divs}); err != nil {
			return err
		}
	}
	if len(teams) > 0 {
		return qq.InsertKnowledgeTeamShares(ctx, q.InsertKnowledgeTeamSharesParams{TenantID: tenantID, ItemID: itemID, TeamIds: teams})
	}
	return nil
}

func inputKeys(in []ShareInput) []string {
	s := make([]Share, 0, len(in))
	for _, x := range in {
		s = append(s, Share{Type: x.Type, ID: x.ID})
	}
	return shareKeys(s)
}

// ---- create -----------------------------------------------------------------

// CreateInput is a validated createKnowledge body.
type CreateInput struct {
	DivisionID uuid.UUID
	Kind       string
	Title      string
	Body       string
	Shares     []ShareInput
}

// CreateKnowledge creates an item (member/supervisor of the division,
// manager, admin; 404 when the division is not readable). Idempotency is
// provided by the middleware transaction (InTx reuses it).
func (s *Service) CreateKnowledge(ctx context.Context, in CreateInput) (Item, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Item{}, err
	}
	if err := authz.Require(ctx, authz.ActionKnowledgeCreate, authz.Resource{DivisionID: in.DivisionID}); err != nil {
		return Item{}, err
	}
	var out Item
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		ok, err := qq.KnowledgeExistingDivisions(ctx, q.KnowledgeExistingDivisionsParams{TenantID: p.TenantID, Ids: []uuid.UUID{in.DivisionID}})
		if err != nil {
			return err
		}
		if len(ok) == 0 {
			v := &apperr.ValidationError{}
			v.Add("division_id", "not_found", "Division not found.")
			return v
		}
		divs, teams, err := checkShares(ctx, qq, p.TenantID, in.DivisionID, in.Shares)
		if err != nil {
			return err
		}
		id, err := qq.CreateKnowledge(ctx, q.CreateKnowledgeParams{TenantID: p.TenantID, DivisionID: in.DivisionID,
			AuthorID: p.UserID, Kind: in.Kind, Title: in.Title, BodyMarkdown: in.Body})
		if err != nil {
			return err
		}
		if err := writeShares(ctx, qq, p.TenantID, id, divs, teams); err != nil {
			return err
		}
		if out, err = loadDetail(ctx, qq, p, id); err != nil {
			return err
		}
		n, sum := bodyDigest(in.Body)
		return audit.Record(ctx, tx, audit.Event{Action: "knowledge_item.create", EntityType: audit.EntityKnowledgeItem, EntityID: id,
			After: audit.Fields{"division_id": in.DivisionID.String(), "kind": in.Kind, "title": in.Title,
				"body_bytes": n, "body_sha256": sum, "shares": inputKeys(in.Shares)}})
	})
	return out, err
}

// ---- update -----------------------------------------------------------------

// Patch is a validated updateKnowledge body (nil = unchanged; Shares nil =
// unchanged, non-nil replaces the list).
type Patch struct {
	Kind   *string
	Title  *string
	Body   *string
	Shares *[]ShareInput
}

// lockForWrite locks a live item and authorizes ActionKnowledgeWrite
// (404 when not readable, 403 when readable but not writable).
func lockForWrite(ctx context.Context, qq *q.Queries, p authz.Principal, id uuid.UUID) (q.LockKnowledgeRow, []Share, error) {
	cur, err := qq.LockKnowledge(ctx, q.LockKnowledgeParams{TenantID: p.TenantID, ID: id})
	if err != nil {
		return cur, nil, notFoundIfNoRows(err)
	}
	shares, err := loadShares(ctx, qq, p.TenantID, id)
	if err != nil {
		return cur, nil, err
	}
	res, err := resourceFor(ctx, qq, p, cur.DivisionID, cur.AuthorID, shares)
	if err != nil {
		return cur, nil, err
	}
	return cur, shares, authz.Require(ctx, authz.ActionKnowledgeWrite, res)
}

// UpdateKnowledge applies a PATCH with If-Match (author, supervisor of the
// owning division, manager, admin). Audited without the body (length and
// SHA-256 only).
func (s *Service) UpdateKnowledge(ctx context.Context, id uuid.UUID, version int32, in Patch) (Item, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Item{}, err
	}
	var out Item
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		cur, curShares, err := lockForWrite(ctx, qq, p, id)
		if err != nil {
			return err
		}
		if version != cur.Version {
			return errVersionMismatch
		}
		var divs, teams []uuid.UUID
		if in.Shares != nil {
			if divs, teams, err = checkShares(ctx, qq, p.TenantID, cur.DivisionID, *in.Shares); err != nil {
				return err
			}
		}
		if _, err := qq.UpdateKnowledge(ctx, q.UpdateKnowledgeParams{Kind: ptrText(in.Kind), Title: ptrText(in.Title),
			BodyMarkdown: ptrText(in.Body), TenantID: p.TenantID, ID: id, Version: version}); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return errVersionMismatch
			}
			return err
		}
		if in.Shares != nil {
			if err := qq.DeleteKnowledgeShares(ctx, q.DeleteKnowledgeSharesParams{TenantID: p.TenantID, ItemID: id}); err != nil {
				return err
			}
			if err := writeShares(ctx, qq, p.TenantID, id, divs, teams); err != nil {
				return err
			}
		}
		if out, err = loadDetail(ctx, qq, p, id); err != nil {
			return err
		}
		before := audit.Fields{"kind": cur.Kind, "title": cur.Title, "body_bytes": int(cur.BodyBytes),
			"body_sha256": cur.BodySha256, "shares": shareKeys(curShares), "version": cur.Version}
		n, sum := bodyDigest(out.Body)
		after := audit.Fields{"kind": out.Kind, "title": out.Title, "body_bytes": n, "body_sha256": sum,
			"shares": shareKeys(out.Shares), "version": out.Version}
		return audit.Record(ctx, tx, audit.Event{Action: "knowledge_item.update", EntityType: audit.EntityKnowledgeItem, EntityID: id,
			Before: before, After: after})
	})
	return out, err
}

// ---- delete -----------------------------------------------------------------

// DeleteKnowledge soft-deletes an item (same permission as update, If-Match).
func (s *Service) DeleteKnowledge(ctx context.Context, id uuid.UUID, version int32) error {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return err
	}
	return s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		cur, _, err := lockForWrite(ctx, qq, p, id)
		if err != nil {
			return err
		}
		if version != cur.Version {
			return errVersionMismatch
		}
		if _, err := qq.SoftDeleteKnowledge(ctx, q.SoftDeleteKnowledgeParams{TenantID: p.TenantID, ID: id, Version: version}); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return errVersionMismatch
			}
			return err
		}
		return audit.Record(ctx, tx, audit.Event{Action: "knowledge_item.delete", EntityType: audit.EntityKnowledgeItem, EntityID: id,
			Before: audit.Fields{"division_id": cur.DivisionID.String(), "kind": cur.Kind, "title": cur.Title,
				"version": cur.Version}})
	})
}
