package knowledgeref

import (
	"context"
	"uuid"

	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/knowledge"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/db/q"
)

type Ref struct {
	ID    uuid.UUID
	Title string
}

func Readable(ctx context.Context, qq *q.Queries, p authz.Principal, id uuid.UUID) (Ref, error) {
	titles, err := ReadableTitles(ctx, qq, p, []uuid.UUID{id})
	if err != nil {
		return Ref{}, err
	}
	title, ok := titles[id]
	if !ok {
		return Ref{}, apperr.ErrNotFound
	}
	return Ref{ID: id, Title: title}, nil
}

func ReadableIDs(ctx context.Context, qq *q.Queries, p authz.Principal, ids []uuid.UUID) (map[uuid.UUID]bool, error) {
	titles, err := ReadableTitles(ctx, qq, p, ids)
	out := make(map[uuid.UUID]bool, len(titles))
	for id := range titles {
		out[id] = true
	}
	return out, err
}

func ReadableTitles(ctx context.Context, qq *q.Queries, p authz.Principal, ids []uuid.UUID) (map[uuid.UUID]string, error) {
	out := map[uuid.UUID]string{}
	if len(ids) == 0 {
		return out, nil
	}
	rows, err := qq.RefKnowledge(ctx, q.RefKnowledgeParams{TenantID: p.TenantID, Ids: ids})
	if err != nil {
		return nil, err
	}
	var teams []uuid.UUID
	loaded := false
	myTeams := func() ([]uuid.UUID, error) {
		if loaded {
			return teams, nil
		}
		mine, err := qq.KnowledgeCallerTeams(ctx, q.KnowledgeCallerTeamsParams{TenantID: p.TenantID, UserID: p.UserID})
		teams, loaded = mine, err == nil
		return mine, err
	}
	for _, r := range rows {
		shares := make([]knowledge.Share, 0, len(r.ShareDivisionIds)+len(r.ShareTeamIds))
		for _, d := range r.ShareDivisionIds {
			shares = append(shares, knowledge.Share{Type: knowledge.ShareDivision, ID: d})
		}
		for _, t := range r.ShareTeamIds {
			shares = append(shares, knowledge.Share{Type: knowledge.ShareTeam, ID: t})
		}
		res, err := knowledge.ReadResource(p, r.DivisionID, r.AuthorID, r.Status, shares, myTeams)
		if err != nil {
			return nil, err
		}
		if authz.Can(p, authz.ActionKnowledgeRead, res) {
			out[r.ID] = r.Title
		}
	}
	return out, nil
}
