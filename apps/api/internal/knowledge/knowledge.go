package knowledge

import (
	"context"
	"errors"
	"log/slog"
	"slices"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/api/internal/audit"
	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/objectstore"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/platform/httpx"
	"github.com/palemo/palemo/api/internal/platform/pagination"
)

const (
	MaxTitle  = 200
	MaxShares = 50
	MaxQuery  = 200
)

const SearchCandidateCap = 1000

var Kinds = []string{"sop", "guide", "reference", "note"}

const (
	ShareDivision = "division"
	ShareTeam     = "team"
)

const (
	StatusDraft     = "draft"
	StatusPublished = "published"
)

const DefaultKind = "note"

var untitled = map[string]string{"en": "Untitled document", "id": "Dokumen tanpa judul"}

type TxRunner func(ctx context.Context, fn func(tx pgx.Tx) error) error

type Service struct {
	InTx   TxRunner
	Store  objectstore.Store
	Logger *slog.Logger
}

type Share struct {
	Type string
	ID   uuid.UUID
	Name string
}

type Item struct {
	ID               uuid.UUID
	DivisionID       uuid.UUID
	DivisionName     string
	AuthorID         uuid.UUID
	AuthorName       string
	EditorID         uuid.UUID
	EditorName       string
	Kind             string
	Title            string
	Version          int32
	VersionOffset    int32
	CreatedAt        time.Time
	UpdatedAt        time.Time
	Shares           []Share
	CanEdit          bool
	CanComment       bool
	SharesCount      int32
	Status           string
	PublishedAt      *time.Time
	Document         *Document
	Working          *Working
	OpenCommentCount int32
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

func tsPtr(t pgtype.Timestamptz) *time.Time {
	if !t.Valid {
		return nil
	}
	u := t.Time.UTC()
	return &u
}

func shareKeys(s []Share) []string {
	out := make([]string, 0, len(s))
	for _, x := range s {
		out = append(out, x.Type+":"+x.ID.String())
	}
	slices.Sort(out)
	return out
}

func callerTeams(ctx context.Context, qq *q.Queries, p authz.Principal) ([]uuid.UUID, error) {
	return qq.KnowledgeCallerTeams(ctx, q.KnowledgeCallerTeamsParams{TenantID: p.TenantID, UserID: p.UserID})
}

func resourceFor(ctx context.Context, qq *q.Queries, p authz.Principal, divisionID, authorID uuid.UUID, status string, shares []Share) (authz.Resource, error) {
	return ReadResource(p, divisionID, authorID, status, shares, func() ([]uuid.UUID, error) { return callerTeams(ctx, qq, p) })
}

func ReadResource(p authz.Principal, divisionID, authorID uuid.UUID, status string, shares []Share, teams func() ([]uuid.UUID, error)) (authz.Resource, error) {
	res := authz.Resource{DivisionID: divisionID, IsCreator: authorID == p.UserID, PrivateDraft: status == StatusDraft}
	if res.PrivateDraft || p.CanReadDivision(divisionID) {
		return res, nil
	}
	var mine []uuid.UUID
	loaded := false
	for _, s := range shares {
		switch s.Type {
		case ShareDivision:
			if p.CanReadDivision(s.ID) {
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

func loadDetail(ctx context.Context, qq *q.Queries, p authz.Principal, id uuid.UUID) (Item, error) {
	r, err := qq.GetKnowledge(ctx, q.GetKnowledgeParams{TenantID: p.TenantID, ID: id})
	if err != nil {
		return Item{}, notFoundIfNoRows(err)
	}
	shares, err := loadShares(ctx, qq, p.TenantID, id)
	if err != nil {
		return Item{}, err
	}
	res, err := resourceFor(ctx, qq, p, r.DivisionID, r.AuthorID, r.Status, shares)
	if err != nil {
		return Item{}, err
	}
	if err := authz.Require(ctx, authz.ActionKnowledgeRead, res); err != nil {
		return Item{}, err
	}
	doc, err := documentOf(r)
	if err != nil {
		return Item{}, err
	}
	return Item{
		ID: r.ID, DivisionID: r.DivisionID, DivisionName: r.DivisionName, AuthorID: r.AuthorID,
		AuthorName: r.AuthorName, EditorID: r.EditorID, EditorName: r.EditorName,
		Kind: r.Kind, Title: r.Title, Version: r.Version,
		VersionOffset: int32(r.VersionOffset),
		CreatedAt:     r.CreatedAt.Time.UTC(), UpdatedAt: r.UpdatedAt.Time.UTC(), Shares: shares,
		CanEdit: canWrite(p, res), CanComment: authz.Can(p, authz.ActionKnowledgeComment, res),
		Status: r.Status, PublishedAt: tsPtr(r.PublishedAt),
		Document: doc, Working: workingOf(r),
		OpenCommentCount: r.OpenCommentCount,
	}, nil
}

func (i Item) DisplayVersion() int32 {
	if v := i.Version - i.VersionOffset; v >= 1 {
		return v
	}
	return max(i.Version, 1)
}

type ListFilter struct {
	Sort   pagination.Sort
	Status *string
	Kind   *string
	Q      *string
	Cursor *string
	Limit  int

	OpenCommentsOnly bool
}

type SharedFilter struct {
	Sort   pagination.Sort
	Q      *string
	Cursor *string
	Limit  int
}

type listRow = q.ListDivisionKnowledgeRow

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

var farFuture = time.Date(9999, 12, 31, 0, 0, 0, 0, time.UTC)

func searchMode(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, query *string) (string, []uuid.UUID, error) {
	if query == nil {
		return "", []uuid.UUID{}, nil
	}
	ids, err := qq.KnowledgeSearchIDs(ctx, q.KnowledgeSearchIDsParams{Q: *query, Cap: SearchCandidateCap, TenantID: tenantID})
	if err != nil {
		return "", nil, err
	}
	if len(ids) >= SearchCandidateCap {
		return "fts", []uuid.UUID{}, nil
	}
	return "ids", ids, nil
}

func cursorAt(after []string, backward bool) (time.Time, error) {
	if after == nil {
		if backward {
			return time.Time{}, nil
		}
		return farFuture, nil
	}
	if len(after) != 1 {
		return time.Time{}, pagination.ErrInvalidCursor
	}
	t, err := time.Parse(time.RFC3339Nano, after[0])
	if err != nil {
		return time.Time{}, pagination.ErrInvalidCursor
	}
	return t, nil
}

func listItem(r listRow) Item {
	return Item{ID: r.ID, DivisionID: r.DivisionID, DivisionName: r.DivisionName, AuthorID: r.AuthorID,
		AuthorName: r.AuthorName, EditorID: r.EditorID, EditorName: r.EditorName, Kind: r.Kind, Title: r.Title,
		Version: r.Version, VersionOffset: int32(r.VersionOffset),
		CreatedAt: r.CreatedAt.Time.UTC(), UpdatedAt: r.UpdatedAt.Time.UTC(), Status: r.Status,
		OpenCommentCount: r.OpenCommentCount}
}

func (s *Service) ListKnowledge(ctx context.Context, f ListFilter) (pagination.Page[Item], error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return pagination.Page[Item]{}, err
	}
	sc, ok := authz.ScopeFrom(ctx)
	if !ok {
		return pagination.Page[Item]{}, apperr.ErrNotFound
	}
	division := sc.DivisionID
	if err := authz.Require(ctx, authz.ActionKnowledgeList, authz.Resource{DivisionID: division}); err != nil {
		return pagination.Page[Item]{}, err
	}
	filters := pagination.Filters{"division_id": division.String(), "kind": deref(f.Kind), "q": deref(f.Q), "status": deref(f.Status)}
	minOpen := int32(0)
	if f.OpenCommentsOnly {
		filters["has_open_comments"] = "true"
		minOpen = 1
	}
	statuses := []string{StatusDraft, StatusPublished}
	if f.Status != nil {
		statuses = []string{*f.Status}
	}
	kinds := Kinds
	if f.Kind != nil {
		kinds = []string{*f.Kind}
	}
	fh := pagination.FilterHash("knowledge:"+f.Sort.Tag(), filters)

	var out pagination.Page[Item]
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		found, err := qq.KnowledgeExistingDivisions(ctx, q.KnowledgeExistingDivisionsParams{TenantID: p.TenantID, Ids: []uuid.UUID{division}})
		if err != nil {
			return err
		}
		if len(found) == 0 {
			return apperr.ErrNotFound
		}
		mode, matchIDs, err := searchMode(ctx, qq, p.TenantID, f.Q)
		if err != nil {
			return err
		}
		qs := deref(f.Q)
		page, err := keysetPage(f.Sort, f.Cursor, f.Limit, fh, sortedList{
			resolve: sortValueOf(ctx, qq, p.TenantID, f.Sort, func(id uuid.UUID) (bool, error) {
				res, err := s.readAccess(ctx, qq, p, id)
				return res.DivisionID == division, err
			}),
			timeAsc: func(b timeBound) ([]listRow, error) {
				rs, err := qq.ListDivisionKnowledgeBefore(ctx, q.ListDivisionKnowledgeBeforeParams{TenantID: p.TenantID, DivisionID: division,
					Kinds: kinds, MinOpenComments: minOpen, Statuses: statuses, CallerID: p.UserID,
					SearchMode: mode, MatchIds: matchIDs, Q: qs, BeforeAt: b.at, BeforeID: b.id, RowLimit: b.limit})
				return conv(rs, func(r q.ListDivisionKnowledgeBeforeRow) listRow { return listRow(r) }), err
			},
			timeDesc: func(b timeBound) ([]listRow, error) {
				return qq.ListDivisionKnowledge(ctx, q.ListDivisionKnowledgeParams{TenantID: p.TenantID, DivisionID: division,
					Kinds: kinds, MinOpenComments: minOpen, Statuses: statuses, CallerID: p.UserID,
					SearchMode: mode, MatchIds: matchIDs, Q: qs, AfterAt: b.at, AfterID: b.id, RowLimit: b.limit})
			},
			textAsc: func(b textBound) ([]listRow, error) {
				rs, err := qq.ListDivisionKnowledgeByText(ctx, q.ListDivisionKnowledgeByTextParams{TenantID: p.TenantID, DivisionID: division,
					Kinds: kinds, MinOpenComments: minOpen, Statuses: statuses, CallerID: p.UserID, SortKey: f.Sort.Key,
					SearchMode: mode, MatchIds: matchIDs, Q: qs, AfterValue: b.value, AfterID: b.id, RowLimit: b.limit})
				return conv(rs, func(r q.ListDivisionKnowledgeByTextRow) listRow { return listRow(r) }), err
			},
			textDesc: func(b textBound) ([]listRow, error) {
				rs, err := qq.ListDivisionKnowledgeByTextBefore(ctx, q.ListDivisionKnowledgeByTextBeforeParams{TenantID: p.TenantID, DivisionID: division,
					Kinds: kinds, MinOpenComments: minOpen, Statuses: statuses, CallerID: p.UserID, SortKey: f.Sort.Key,
					SearchMode: mode, MatchIds: matchIDs, Q: qs, FirstPage: b.first, BeforeValue: b.value, BeforeID: b.id, RowLimit: b.limit})
				return conv(rs, func(r q.ListDivisionKnowledgeByTextBeforeRow) listRow { return listRow(r) }), err
			},
		})
		if err != nil {
			return err
		}
		out = pagination.MapPage(page, listItem)
		return fillShareCounts(ctx, qq, p.TenantID, out.Items)
	})
	return out, err
}

func (s *Service) ListShared(ctx context.Context, f SharedFilter) (pagination.Page[Item], error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return pagination.Page[Item]{}, err
	}
	if err := authz.Require(ctx, authz.ActionKnowledgeList, authz.Resource{}); err != nil {
		return pagination.Page[Item]{}, err
	}
	fh := pagination.FilterHash("knowledge_shared:"+f.Sort.Tag(), pagination.Filters{"q": deref(f.Q)})

	var out pagination.Page[Item]
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		mode, matchIDs, err := searchMode(ctx, qq, p.TenantID, f.Q)
		if err != nil {
			return err
		}
		qs := deref(f.Q)
		page, err := keysetPage(f.Sort, f.Cursor, f.Limit, fh, sortedList{
			resolve: sortValueOf(ctx, qq, p.TenantID, f.Sort, func(id uuid.UUID) (bool, error) {
				_, err := s.readAccess(ctx, qq, p, id)
				return true, err
			}),
			timeAsc: func(b timeBound) ([]listRow, error) {
				rs, err := qq.ListSharedKnowledgeBefore(ctx, q.ListSharedKnowledgeBeforeParams{TenantID: p.TenantID, ViewerID: p.UserID,
					SearchMode: mode, MatchIds: matchIDs, Q: qs, BeforeAt: b.at, BeforeID: b.id, RowLimit: b.limit})
				return conv(rs, func(r q.ListSharedKnowledgeBeforeRow) listRow { return listRow(r) }), err
			},
			timeDesc: func(b timeBound) ([]listRow, error) {
				rs, err := qq.ListSharedKnowledge(ctx, q.ListSharedKnowledgeParams{TenantID: p.TenantID, ViewerID: p.UserID,
					SearchMode: mode, MatchIds: matchIDs, Q: qs, AfterAt: b.at, AfterID: b.id, RowLimit: b.limit})
				return conv(rs, func(r q.ListSharedKnowledgeRow) listRow { return listRow(r) }), err
			},
			textAsc: func(b textBound) ([]listRow, error) {
				rs, err := qq.ListSharedKnowledgeByText(ctx, q.ListSharedKnowledgeByTextParams{TenantID: p.TenantID, ViewerID: p.UserID, SortKey: f.Sort.Key,
					SearchMode: mode, MatchIds: matchIDs, Q: qs, AfterValue: b.value, AfterID: b.id, RowLimit: b.limit})
				return conv(rs, func(r q.ListSharedKnowledgeByTextRow) listRow { return listRow(r) }), err
			},
			textDesc: func(b textBound) ([]listRow, error) {
				rs, err := qq.ListSharedKnowledgeByTextBefore(ctx, q.ListSharedKnowledgeByTextBeforeParams{TenantID: p.TenantID, ViewerID: p.UserID, SortKey: f.Sort.Key,
					SearchMode: mode, MatchIds: matchIDs, Q: qs, FirstPage: b.first, BeforeValue: b.value, BeforeID: b.id, RowLimit: b.limit})
				return conv(rs, func(r q.ListSharedKnowledgeByTextBeforeRow) listRow { return listRow(r) }), err
			},
		})
		if err != nil {
			return err
		}
		out = pagination.MapPage(page, listItem)
		return fillShareCounts(ctx, qq, p.TenantID, out.Items)
	})
	return out, err
}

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

type ShareInput struct {
	Type string
	ID   uuid.UUID
}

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

type CreateInput struct {
	DivisionID uuid.UUID
	Kind       string
	Title      string
	Shares     []ShareInput
	Status     string
	Locale     string
}

func defaultTitle(ctx context.Context, qq *q.Queries, p authz.Principal, hint string) (string, error) {
	l, err := qq.KnowledgeCallerLocale(ctx, q.KnowledgeCallerLocaleParams{TenantID: p.TenantID, ID: p.UserID})
	if err != nil {
		return "", err
	}
	lang := l.Locale
	if l.LocaleFollowBrowser && hint != "" {
		lang = hint
	}
	if t, ok := untitled[lang]; ok {
		return t, nil
	}
	return untitled["en"], nil
}

func (s *Service) CreateKnowledge(ctx context.Context, in CreateInput) (Item, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Item{}, err
	}
	if in.Kind == "" {
		in.Kind = DefaultKind
	}
	if in.Status == "" {
		in.Status = StatusPublished
	}
	if err := authz.Require(ctx, authz.ActionKnowledgeCreate, authz.Resource{DivisionID: in.DivisionID}); err != nil {
		return Item{}, err
	}
	id := uuid.NewV7()
	var out Item
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		if err := createItem(ctx, tx, p, id, in); err != nil {
			return err
		}
		out, err = loadDetail(ctx, q.New(tx), p, id)
		return err
	})
	return out, err
}

func requireDivision(ctx context.Context, qq *q.Queries, p authz.Principal, division uuid.UUID) error {
	ok, err := qq.KnowledgeExistingDivisions(ctx, q.KnowledgeExistingDivisionsParams{TenantID: p.TenantID, Ids: []uuid.UUID{division}})
	if err != nil {
		return err
	}
	if len(ok) == 0 {
		v := &apperr.ValidationError{}
		v.Add("division_id", "not_found", "Division not found.")
		return v
	}
	return nil
}

func createItem(ctx context.Context, tx pgx.Tx, p authz.Principal, id uuid.UUID, in CreateInput) error {
	qq := q.New(tx)
	if in.Title == "" {
		t, err := defaultTitle(ctx, qq, p, in.Locale)
		if err != nil {
			return err
		}
		in.Title = t
	}
	if err := requireDivision(ctx, qq, p, in.DivisionID); err != nil {
		return err
	}
	divs, teams, err := checkShares(ctx, qq, p.TenantID, in.DivisionID, in.Shares)
	if err != nil {
		return err
	}
	if err := qq.CreateKnowledge(ctx, q.CreateKnowledgeParams{TenantID: p.TenantID, ID: id, DivisionID: in.DivisionID,
		AuthorID: p.UserID, Kind: in.Kind, Title: in.Title, Status: in.Status}); err != nil {
		return err
	}
	if err := writeShares(ctx, qq, p.TenantID, id, divs, teams); err != nil {
		return err
	}
	return audit.Record(ctx, tx, audit.Event{Action: "knowledge_item.create", EntityType: audit.EntityKnowledgeItem, EntityID: id,
		After: audit.Fields{"division_id": in.DivisionID.String(), "kind": in.Kind, "title": in.Title,
			"shares": inputKeys(in.Shares), "status": in.Status}})
}

type Patch struct {
	Kind    *string
	Title   *string
	Shares  *[]ShareInput
	Publish bool
}

func lockForWrite(ctx context.Context, qq *q.Queries, p authz.Principal, id uuid.UUID) (q.LockKnowledgeRow, []Share, error) {
	cur, shares, _, err := lockFor(ctx, qq, p, id, authz.ActionKnowledgeWrite)
	return cur, shares, err
}

func lockFor(ctx context.Context, qq *q.Queries, p authz.Principal, id uuid.UUID, action authz.Action) (q.LockKnowledgeRow, []Share, authz.Resource, error) {
	cur, err := qq.LockKnowledge(ctx, q.LockKnowledgeParams{TenantID: p.TenantID, ID: id})
	if err != nil {
		return cur, nil, authz.Resource{}, notFoundIfNoRows(err)
	}
	shares, err := loadShares(ctx, qq, p.TenantID, id)
	if err != nil {
		return cur, nil, authz.Resource{}, err
	}
	res, err := resourceFor(ctx, qq, p, cur.DivisionID, cur.AuthorID, cur.Status, shares)
	if err != nil {
		return cur, nil, res, err
	}
	return cur, shares, res, authz.Require(ctx, action, res)
}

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
			Publish: in.Publish, TenantID: p.TenantID, ID: id, Version: version}); err != nil {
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
		before := audit.Fields{"kind": cur.Kind, "title": cur.Title, "shares": shareKeys(curShares), "version": cur.Version, "status": cur.Status}
		after := audit.Fields{"kind": out.Kind, "title": out.Title, "shares": shareKeys(out.Shares), "version": out.Version, "status": out.Status}
		return audit.Record(ctx, tx, audit.Event{Action: "knowledge_item.update", EntityType: audit.EntityKnowledgeItem, EntityID: id,
			Before: before, After: after})
	})
	return out, err
}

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
				"version": cur.Version, "status": cur.Status}})
	})
}
