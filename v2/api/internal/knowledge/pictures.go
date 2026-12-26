package knowledge

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"log/slog"
	"maps"
	"net/http"
	"slices"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/canvasdoc"
	"github.com/palemo/palemo/v2/api/internal/docx"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
)

const (
	CodeMediaLimit     = "document_media_limit_reached"
	codeTypeNotAllowed = "file_type_not_allowed"

	MaxPictureBytes      = docx.MaxMediaBytes
	maxItemPictures      = 2000
	maxItemPicturesBytes = 1 << 30
)

var (
	errMediaLimit = apperr.New(apperr.ErrConflict, CodeMediaLimit,
		"This item has reached its limit of 2000 pictures or 1 GiB of pictures.")
	errPictureType = apperr.New(apperr.ErrUnsupportedMedia, codeTypeNotAllowed, "Only PNG, JPEG, GIF and WebP pictures are accepted.")
)

func MediaKey(tenantID, itemID, mediaID uuid.UUID) string {
	return "tenants/" + tenantID.String() + "/knowledge/" + itemID.String() + "/media/" + mediaID.String()
}

type stagedPicture struct {
	id    uuid.UUID
	name  string
	key   string
	media string
	size  int64
	sum   []byte
}

type stagedObjects struct {
	s        *Service
	tenant   uuid.UUID
	item     uuid.UUID
	by       uuid.UUID
	logger   *slog.Logger
	keys     []string
	pictures []stagedPicture
	unused   []string
}

func (s *Service) stage(tenant, item, by uuid.UUID, logger *slog.Logger) *stagedObjects {
	return &stagedObjects{s: s, tenant: tenant, item: item, by: by, logger: logger}
}

func (o *stagedObjects) put(ctx context.Context, key string, body io.Reader, size int64, media string) error {
	store, err := o.s.store()
	if err != nil {
		return err
	}
	if err := store.Put(ctx, key, body, size, media); err != nil {
		o.discard(ctx)
		return err
	}
	o.keys = append(o.keys, key)
	return nil
}

func (o *stagedObjects) discard(ctx context.Context) {
	for _, key := range o.keys {
		o.s.dropObject(ctx, key, o.logger)
	}
	o.keys = nil
}

func (o *stagedObjects) committed(ctx context.Context) {
	for _, key := range o.unused {
		o.s.dropObject(ctx, key, o.logger)
	}
	o.keys, o.unused = nil, nil
}

func storedPictureNames(ctx context.Context, qq *q.Queries, tenant, item uuid.UUID, names []string) (map[string]bool, error) {
	stored := map[string]bool{}
	if len(names) == 0 {
		return stored, nil
	}
	rows, err := qq.ListKnowledgeMediaByNames(ctx, q.ListKnowledgeMediaByNamesParams{TenantID: tenant, ItemID: item, Names: names})
	for _, r := range rows {
		stored[r.Name] = true
	}
	return stored, err
}

func (o *stagedObjects) addPictures(ctx context.Context, files map[string]canvasdoc.Picture) error {
	if len(files) == 0 {
		return nil
	}
	names := slices.Sorted(maps.Keys(files))
	var stored map[string]bool
	err := o.s.InTx(ctx, func(tx pgx.Tx) error {
		var err error
		stored, err = storedPictureNames(ctx, q.New(tx), o.tenant, o.item, names)
		return err
	})
	if err != nil {
		o.discard(ctx)
		return err
	}
	for _, name := range names {
		if stored[name] {
			continue
		}
		f := files[name]
		sum := sha256.Sum256(f.Bytes)
		p := stagedPicture{id: uuid.NewV7(), name: name, media: f.MediaType, size: int64(len(f.Bytes)), sum: sum[:]}
		p.key = MediaKey(o.tenant, o.item, p.id)
		if err := o.put(ctx, p.key, bytes.NewReader(f.Bytes), p.size, p.media); err != nil {
			return err
		}
		o.pictures = append(o.pictures, p)
	}
	return nil
}

func (o *stagedObjects) recordPictures(ctx context.Context, qq *q.Queries) error {
	if len(o.pictures) == 0 {
		return nil
	}
	names := make([]string, 0, len(o.pictures))
	for _, p := range o.pictures {
		names = append(names, p.name)
	}
	stored, err := storedPictureNames(ctx, qq, o.tenant, o.item, names)
	if err != nil {
		return err
	}
	usage, err := qq.KnowledgeMediaUsage(ctx, q.KnowledgeMediaUsageParams{TenantID: o.tenant, ItemID: o.item})
	if err != nil {
		return err
	}
	in := q.InsertKnowledgeMediaParams{TenantID: o.tenant, ItemID: o.item, CreatedBy: o.by}
	count, total := int(usage.PictureCount), usage.TotalBytes
	for _, p := range o.pictures {
		if stored[p.name] {
			o.unused = append(o.unused, p.key)
			continue
		}
		count, total = count+1, total+p.size
		in.Ids, in.Names, in.ObjectKeys = append(in.Ids, p.id), append(in.Names, p.name), append(in.ObjectKeys, p.key)
		in.MediaTypes, in.Sizes, in.Sha256s = append(in.MediaTypes, p.media), append(in.Sizes, p.size), append(in.Sha256s, p.sum)
	}
	if len(in.Ids) == 0 {
		return nil
	}
	if count > maxItemPictures || total > maxItemPicturesBytes {
		return errMediaLimit
	}
	_, err = qq.InsertKnowledgeMedia(ctx, in)
	return err
}

type Picture struct {
	Name      string
	MediaType string
	Size      int64
}

type StagedPicture struct {
	Picture
	SHA256  []byte
	item    uuid.UUID
	objects *stagedObjects
}

func (s *Service) StagePicture(ctx context.Context, id uuid.UUID, body io.Reader, contentLength int64) (StagedPicture, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return StagedPicture{}, err
	}
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		_, _, err := lockForWrite(ctx, q.New(tx), p, id)
		return err
	})
	if err != nil {
		return StagedPicture{}, err
	}
	releaseUser, err := uploaders.acquire(ctx, userKey{p.TenantID, p.UserID})
	if err != nil {
		return StagedPicture{}, err
	}
	defer releaseUser()
	release, err := acquire(ctx, transferSem)
	if err != nil {
		return StagedPicture{}, err
	}
	defer release()
	if contentLength == 0 || body == nil || body == http.NoBody {
		return StagedPicture{}, errPictureType
	}
	data, err := readBody(body, contentLength, MaxPictureBytes)
	if errors.Is(err, errDocumentInvalid) {
		return StagedPicture{}, errPictureType
	}
	if err != nil {
		return StagedPicture{}, err
	}
	name, picture, err := canvasdoc.NewPicture(data)
	if err != nil {
		return StagedPicture{}, errPictureType
	}
	sum := sha256.Sum256(data)
	out := StagedPicture{Picture: Picture{Name: name, MediaType: picture.MediaType, Size: int64(len(data))}, SHA256: sum[:],
		item: id, objects: s.stage(p.TenantID, id, p.UserID, nil)}
	return out, out.objects.addPictures(ctx, map[string]canvasdoc.Picture{name: picture})
}

func (s *Service) DiscardPicture(ctx context.Context, st StagedPicture) { st.objects.discard(ctx) }

func (s *Service) CommitPicture(ctx context.Context, st StagedPicture) (Picture, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Picture{}, err
	}
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if _, _, err := lockForWrite(ctx, qq, p, st.item); err != nil {
			return err
		}
		if err := st.objects.recordPictures(ctx, qq); err != nil {
			return err
		}
		if len(st.objects.pictures) == len(st.objects.unused) {
			return nil
		}
		return audit.Record(ctx, tx, audit.Event{Action: "knowledge_item.add_document_media", EntityType: audit.EntityKnowledgeItem,
			EntityID: st.item, After: audit.Fields{"name": st.Name, "size_bytes": st.Size, "media_type": st.MediaType,
				"sha256": hex.EncodeToString(st.SHA256)}})
	})
	return st.Picture, err
}

func (s *Service) PictureCommitted(ctx context.Context, st StagedPicture) { st.objects.committed(ctx) }
