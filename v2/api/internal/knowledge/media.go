package knowledge

import (
	"context"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/canvasdoc"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
)

const (
	mediaSlots     = 4
	mediaUserSlots = 2
)

var (
	mediaSem   = make(chan struct{}, mediaSlots)
	mediaUsers = &userLocks{m: map[userKey]*userLock{}, slots: mediaUserSlots}
)

type Media struct {
	MediaType string
	Bytes     []byte
}

func (s *Service) GetDocumentMedia(ctx context.Context, id uuid.UUID, name string) (Media, error) {
	return s.media(ctx, id, name, func(context.Context, pgx.Tx, authz.Principal) error { return nil })
}

func (s *Service) GetDocumentVersionMedia(ctx context.Context, id, versionID uuid.UUID, name string) (Media, error) {
	return s.media(ctx, id, name, func(ctx context.Context, tx pgx.Tx, p authz.Principal) error {
		_, err := q.New(tx).GetKnowledgeVersionContentHead(ctx, q.GetKnowledgeVersionContentHeadParams{TenantID: p.TenantID, ItemID: id, VersionID: versionID})
		return notFoundIfNoRows(err)
	})
}

func (s *Service) media(ctx context.Context, id uuid.UUID, name string, check func(context.Context, pgx.Tx, authz.Principal) error) (Media, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Media{}, err
	}
	if !canvasdoc.ValidPictureName(name) {
		return Media{}, apperr.ErrNotFound
	}
	store, err := s.store()
	if err != nil {
		return Media{}, err
	}
	releaseUser, err := mediaUsers.acquire(ctx, userKey{p.TenantID, p.UserID})
	if err != nil {
		return Media{}, err
	}
	defer releaseUser()
	release, err := acquire(ctx, mediaSem)
	if err != nil {
		return Media{}, err
	}
	defer release()
	var m q.GetKnowledgeMediaRow
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := s.requireRead(ctx, qq, p, id); err != nil {
			return err
		}
		if err := check(ctx, tx, p); err != nil {
			return err
		}
		m, err = qq.GetKnowledgeMedia(ctx, q.GetKnowledgeMediaParams{TenantID: p.TenantID, ItemID: id, Name: name})
		return notFoundIfNoRows(err)
	})
	if err != nil {
		return Media{}, err
	}
	data, err := readObject(ctx, store, m.ObjectKey, m.SizeBytes)
	return Media{MediaType: m.MediaType, Bytes: data}, err
}
