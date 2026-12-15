package knowledge

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"log/slog"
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
	"github.com/palemo/palemo/v2/api/internal/objectstore"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/platform/pagination"
)

const (
	MaxTitle     = 200
	MaxBodyBytes = 65536
	MaxShares    = 50
	MaxQuery     = 200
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
	ID                     uuid.UUID
	DivisionID             uuid.UUID
	DivisionName           string
	AuthorID               uuid.UUID
	AuthorName             string
	EditorID               uuid.UUID
	EditorName             string
	Kind                   string
	Title                  string
	Body                   string
	Version                int32
	VersionOffset          int32
	CreatedAt              time.Time
	UpdatedAt              time.Time
	Shares                 []Share
	CanEdit                bool
	SharesCount            int32
	Format                 string
	Status                 string
	PublishedAt            *time.Time
	Document               *Document
	Working                *Working
	Reading                *docx.Reading
	LinkedTargets          []knowledgelinks.LinkedTarget
	LinkedTargetsTruncated bool
	OpenCommentCount       int32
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

func callerTeams(ctx context.Context, qq *q.Queries, p authz.Principal) ([]uuid.UUID, error) {
	return qq.KnowledgeCallerTeams(ctx, q.KnowledgeCallerTeamsParams{TenantID: p.TenantID, UserID: p.UserID})
}

func resourceFor(ctx context.Context, qq *q.Queries, p authz.Principal, divisionID, authorID uuid.UUID, status string, shares []Share) (authz.Resource, error) {
	return ReadResource(p, divisionID, authorID, status, shares, func() ([]uuid.UUID, error) { return callerTeams(ctx, qq, p) })
}

func ReadResource(p authz.Principal, divisionID, authorID uuid.UUID, status string, shares []Share, teams func() ([]uuid.UUID, error)) (authz.Resource, error) {
	res := authz.Resource{DivisionID: divisionID, IsCreator: authorID == p.UserID, PrivateDraft: status == StatusDraft}
	if res.PrivateDraft || p.CanReadDivision(divisionID) || res.IsCreator {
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
	links, truncated, err := knowledgelinks.ListForKnowledge(ctx, qq, p, id)
	if err != nil {
		return Item{}, err
	}
	doc, reading := documentOf(r)
	working, workReading := workingOf(r)
	if working != nil {
		reading = workReading
	}
	return Item{
		ID: r.ID, DivisionID: r.DivisionID, DivisionName: r.DivisionName, AuthorID: r.AuthorID,
		AuthorName: r.AuthorName, EditorID: r.EditorID, EditorName: r.EditorName,
		Kind: r.Kind, Title: r.Title, Body: r.BodyMarkdown, Version: r.Version,
		VersionOffset: int32(r.VersionOffset),
		CreatedAt:     r.CreatedAt.Time.UTC(), UpdatedAt: r.UpdatedAt.Time.UTC(), Shares: shares,
		CanEdit: authz.Decide(p, authz.ActionKnowledgeWrite, res).Allowed(),
		Format:  r.ContentFormat, Status: r.Status, PublishedAt: tsPtr(r.PublishedAt),
		Document: doc, Working: working, Reading: reading,
		LinkedTargets: links, LinkedTargetsTruncated: truncated, OpenCommentCount: r.OpenCommentCount,
	}, nil
}

func (i Item) DisplayVersion() int32 {
	if v := i.Version - i.VersionOffset; v >= 1 {
		return v
	}
	return max(i.Version, 1)
}

type ListFilter struct {
	Status     *string
	DivisionID *uuid.UUID
	Kind       *string
	Q          *string
	Cursor     *string
	Limit      int

	OpenCommentsOnly bool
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

var farFuture = time.Date(9999, 12, 31, 0, 0, 0, 0, time.UTC)

func (s *Service) ListKnowledge(ctx context.Context, f ListFilter) (pagination.Page[Item], error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return pagination.Page[Item]{}, err
	}
	if err := authz.Require(ctx, authz.ActionKnowledgeList, authz.Resource{}); err != nil {
		return pagination.Page[Item]{}, err
	}
	vis := authz.ReadableDivisions(p)
	filters := pagination.Filters{"kind": deref(f.Kind), "q": deref(f.Q), "status": deref(f.Status)}
	minOpen := int32(0)
	if f.OpenCommentsOnly {
		filters["has_open_comments"] = "true"
		minOpen = 1
	}
	statuses := []string{StatusDraft, StatusPublished}
	if f.Status != nil {
		statuses = []string{*f.Status}
	}
	if f.DivisionID != nil {
		filters["division_id"] = f.DivisionID.String()
	}
	if !vis.All {
		ids := slices.Clone(vis.IDs)
		slices.SortFunc(ids, uuid.UUID.Compare)
		filters["divisions"] = idList(ids)
	}
	fh := pagination.FilterHash("knowledge:updated_desc", filters)
	hideArchivedDivisionItems := f.DivisionID == nil

	var out pagination.Page[Item]
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		all := vis.All && f.DivisionID == nil
		var sp q.ListKnowledgeScopedParams
		if !all {
			sp = q.ListKnowledgeScopedParams{TenantID: p.TenantID, DivisionIds: []uuid.UUID{}, AuthorID: uuid.Nil(),
				ShareDivisionIds: []uuid.UUID{}, TeamIds: []uuid.UUID{}, HideArchived: hideArchivedDivisionItems,
				MinOpenComments: minOpen}
			switch {
			case vis.All:
				sp.DivisionIds = []uuid.UUID{*f.DivisionID}
			case f.DivisionID != nil && slices.Contains(vis.IDs, *f.DivisionID):
				sp.DivisionIds = []uuid.UUID{*f.DivisionID}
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
				return qq.ListKnowledgeAll(ctx, q.ListKnowledgeAllParams{TenantID: p.TenantID, HideArchived: hideArchivedDivisionItems, Kinds: kinds,
					SearchMode: mode, MatchIds: matchIDs, Q: qs, AfterAt: ts(at), AfterID: id, RowLimit: limit,
					Statuses: statuses, CallerID: p.UserID, MinOpenComments: minOpen})
			case all:
				rs, err := qq.ListKnowledgeAllBefore(ctx, q.ListKnowledgeAllBeforeParams{TenantID: p.TenantID, HideArchived: hideArchivedDivisionItems, Kinds: kinds,
					SearchMode: mode, MatchIds: matchIDs, Q: qs, BeforeAt: ts(at), BeforeID: id, RowLimit: limit,
					Statuses: statuses, CallerID: p.UserID, MinOpenComments: minOpen})
				return conv(rs, func(r q.ListKnowledgeAllBeforeRow) listRow { return listRow(r) }), err
			case !backward:
				pp := sp
				pp.Kinds, pp.SearchMode, pp.MatchIds, pp.Q = kinds, mode, matchIDs, qs
				pp.AfterAt, pp.AfterID, pp.RowLimit = ts(at), id, limit
				pp.Statuses, pp.CallerID = statuses, p.UserID
				rs, err := qq.ListKnowledgeScoped(ctx, pp)
				return conv(rs, func(r q.ListKnowledgeScopedRow) listRow { return listRow(r) }), err
			default:
				rs, err := qq.ListKnowledgeScopedBefore(ctx, q.ListKnowledgeScopedBeforeParams{
					TenantID: p.TenantID, DivisionIds: sp.DivisionIds, Kinds: kinds, SearchMode: mode, MatchIds: matchIDs,
					Q: qs, BeforeAt: ts(at), BeforeID: id,
					RowLimit: limit, AuthorID: sp.AuthorID, OwnerDivisionID: sp.OwnerDivisionID,
					ShareDivisionIds: sp.ShareDivisionIds, TeamIds: sp.TeamIds, HideArchived: sp.HideArchived,
					Statuses: statuses, CallerID: p.UserID, MinOpenComments: minOpen,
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
				CreatedAt: r.CreatedAt.Time.UTC(), UpdatedAt: r.UpdatedAt.Time.UTC(), Format: r.ContentFormat, Status: r.Status,
				OpenCommentCount: r.OpenCommentCount}
		})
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
	DivisionID *uuid.UUID
	Kind       string
	Title      string
	Body       string
	Shares     []ShareInput
	Status     string
	Locale     string
}

func homeDivision(p authz.Principal) (uuid.UUID, bool) {
	for _, ids := range [][]uuid.UUID{p.MemberDivisionIDs, p.SupervisedDivisionIDs} {
		for _, d := range ids {
			if !p.DivisionArchived(d) {
				return d, true
			}
		}
	}
	return uuid.Nil(), false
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
	if in.DivisionID == nil {
		d, ok := homeDivision(p)
		if !ok {
			v := &apperr.ValidationError{}
			v.Add("division_id", "required", "Required.")
			return Item{}, v
		}
		in.DivisionID = &d
	}
	division := *in.DivisionID
	if in.Kind == "" {
		in.Kind = DefaultKind
	}
	if in.Status == "" {
		in.Status = StatusPublished
	}
	if err := authz.Require(ctx, authz.ActionKnowledgeCreate, authz.Resource{DivisionID: division}); err != nil {
		return Item{}, err
	}
	var out Item
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if in.Title == "" {
			t, err := defaultTitle(ctx, qq, p, in.Locale)
			if err != nil {
				return err
			}
			in.Title = t
		}
		ok, err := qq.KnowledgeExistingDivisions(ctx, q.KnowledgeExistingDivisionsParams{TenantID: p.TenantID, Ids: []uuid.UUID{division}})
		if err != nil {
			return err
		}
		if len(ok) == 0 {
			v := &apperr.ValidationError{}
			v.Add("division_id", "not_found", "Division not found.")
			return v
		}
		divs, teams, err := checkShares(ctx, qq, p.TenantID, division, in.Shares)
		if err != nil {
			return err
		}
		id, err := qq.CreateKnowledge(ctx, q.CreateKnowledgeParams{TenantID: p.TenantID, DivisionID: division,
			AuthorID: p.UserID, Kind: in.Kind, Title: in.Title, BodyMarkdown: in.Body, Status: in.Status})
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
			After: audit.Fields{"division_id": division.String(), "kind": in.Kind, "title": in.Title,
				"body_bytes": n, "body_sha256": sum, "shares": inputKeys(in.Shares), "status": in.Status}})
	})
	return out, err
}

type Patch struct {
	Kind    *string
	Title   *string
	Body    *string
	Shares  *[]ShareInput
	Publish bool
}

func lockForWrite(ctx context.Context, qq *q.Queries, p authz.Principal, id uuid.UUID) (q.LockKnowledgeRow, []Share, error) {
	cur, err := qq.LockKnowledge(ctx, q.LockKnowledgeParams{TenantID: p.TenantID, ID: id})
	if err != nil {
		return cur, nil, notFoundIfNoRows(err)
	}
	shares, err := loadShares(ctx, qq, p.TenantID, id)
	if err != nil {
		return cur, nil, err
	}
	res, err := resourceFor(ctx, qq, p, cur.DivisionID, cur.AuthorID, cur.Status, shares)
	if err != nil {
		return cur, nil, err
	}
	return cur, shares, authz.Require(ctx, authz.ActionKnowledgeWrite, res)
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
			BodyMarkdown: ptrText(in.Body), Publish: in.Publish, TenantID: p.TenantID, ID: id, Version: version}); err != nil {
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
			"body_sha256": cur.BodySha256, "shares": shareKeys(curShares), "version": cur.Version, "status": cur.Status}
		n, sum := bodyDigest(out.Body)
		after := audit.Fields{"kind": out.Kind, "title": out.Title, "body_bytes": n, "body_sha256": sum,
			"shares": shareKeys(out.Shares), "version": out.Version, "status": out.Status}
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
				"version": cur.Version}})
	})
}
