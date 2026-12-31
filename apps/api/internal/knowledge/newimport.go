package knowledge

import (
	"context"
	"strings"
	"unicode"
	"unicode/utf8"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/platform/db/q"
)

type ImportInput struct {
	DivisionID uuid.UUID
	FileName   string
	Locale     string
	File       DocumentUpload
}

type StagedImport struct {
	SHA256 []byte
	word   *stagedWord
	item   CreateInput
}

func isTextDirectionControl(r rune) bool {
	return r >= 0x202A && r <= 0x202E || r >= 0x2066 && r <= 0x2069 || r == 0x200E || r == 0x200F
}

func TitleFromFileName(name string) string {
	name = name[strings.LastIndexAny(name, `/\`)+1:]
	name = strings.Map(func(r rune) rune {
		switch {
		case r == utf8.RuneError, isTextDirectionControl(r):
			return -1
		case unicode.IsControl(r):
			return ' '
		}
		return r
	}, name)
	name = strings.Join(strings.Fields(name), " ")
	if dot := strings.LastIndexByte(name, '.'); dot >= 0 {
		if ext := strings.ToLower(name[dot:]); ext == ".docx" || ext == ".docm" {
			name = name[:dot]
		}
	}
	runes := []rune(strings.TrimSpace(name))
	return strings.TrimSpace(string(runes[:min(len(runes), MaxTitle)]))
}

func (s *Service) StageImport(ctx context.Context, in ImportInput) (StagedImport, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return StagedImport{}, err
	}
	if err := authz.Require(ctx, authz.ActionKnowledgeCreate, authz.Resource{DivisionID: in.DivisionID}); err != nil {
		return StagedImport{}, err
	}
	err = s.InTx(ctx, func(tx pgx.Tx) error { return requireDivision(ctx, q.New(tx), p, in.DivisionID) })
	if err != nil {
		return StagedImport{}, err
	}
	title := TitleFromFileName(in.FileName)
	word, err := s.stageWord(ctx, p, uuid.NewV7(), title, in.File)
	if err != nil {
		return StagedImport{}, err
	}
	return StagedImport{SHA256: word.original.sum, word: word, item: CreateInput{DivisionID: in.DivisionID, Kind: DefaultKind,
		Title: title, Status: StatusDraft, Locale: in.Locale}}, nil
}

func (s *Service) CommitImport(ctx context.Context, st StagedImport) (Item, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Item{}, err
	}
	var out Item
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		if err := createItem(ctx, tx, p, st.word.row.ItemID, st.item); err != nil {
			return err
		}
		out, err = st.word.addTo(ctx, tx, p, 1)
		return err
	})
	return out, err
}

func (s *Service) DiscardImport(ctx context.Context, st StagedImport) { st.word.objects.discard(ctx) }

func (s *Service) ImportCommitted(ctx context.Context, st StagedImport) {
	st.word.objects.committed(ctx)
}
