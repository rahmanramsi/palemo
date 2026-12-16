package projects

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"unicode/utf8"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
)

const (
	MaxBoardColumns    = 12
	MaxBoardColumnName = 40
)

var BoardCategories = []string{"todo", "in_progress", "review", "done"}

type BoardColumn struct {
	ID       *uuid.UUID
	Name     string
	Category string
}

type BoardColumns struct {
	Customized bool
	CanManage  bool
	Items      []BoardColumn
}

func defaultColumns() []BoardColumn {
	return []BoardColumn{
		{Name: "To do", Category: "todo"},
		{Name: "In progress", Category: "in_progress"},
		{Name: "In review", Category: "review"},
		{Name: "Done", Category: "done"},
	}
}

func boardColumnsFrom(rows []q.ListProjectBoardColumnsRow) BoardColumns {
	if len(rows) == 0 {
		return BoardColumns{Items: defaultColumns()}
	}
	out := BoardColumns{Customized: true, Items: make([]BoardColumn, 0, len(rows))}
	for _, r := range rows {
		id := r.ID
		out.Items = append(out.Items, BoardColumn{ID: &id, Name: r.Name, Category: r.Category})
	}
	return out
}

func columnsAudit(cs BoardColumns) audit.Fields {
	items := make([]map[string]any, 0, len(cs.Items))
	for _, c := range cs.Items {
		var id any
		if c.ID != nil {
			id = c.ID.String()
		}
		items = append(items, map[string]any{"id": id, "name": c.Name, "category": c.Category})
	}
	return audit.Fields{"board_columns": items, "customized": cs.Customized}
}

func (s *Service) ListBoardColumns(ctx context.Context, projectID uuid.UUID) (BoardColumns, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return BoardColumns{}, err
	}
	var out BoardColumns
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		r, err := qq.GetProject(ctx, q.GetProjectParams{TenantID: p.TenantID, ID: projectID})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if err := authz.Require(ctx, authz.ActionProjectRead, authz.Resource{DivisionID: r.DivisionID}); err != nil {
			return err
		}
		rows, err := qq.ListProjectBoardColumns(ctx, q.ListProjectBoardColumnsParams{TenantID: p.TenantID, ProjectID: projectID})
		if err != nil {
			return err
		}
		out = boardColumnsFrom(rows)
		out.CanManage = r.Status == StatusActive && authz.Can(p, authz.ActionProjectWrite,
			authz.Resource{DivisionID: r.DivisionID, IsCreator: r.CreatedBy == p.UserID})
		return nil
	})
	return out, err
}

func validateColumns(in []BoardColumn) ([]BoardColumn, error) {
	v := &apperr.ValidationError{}
	if len(in) > MaxBoardColumns {
		v.Add("columns", "too_many", fmt.Sprintf("A board has at most %d columns.", MaxBoardColumns))
		return nil, v
	}
	out := make([]BoardColumn, 0, len(in))
	var seen []uuid.UUID
	for i, c := range in {
		name := strings.TrimSpace(c.Name)
		switch n := utf8.RuneCountInString(name); {
		case n < 1:
			v.Add(fmt.Sprintf("columns[%d].name", i), "required", "Name is required.")
		case n > MaxBoardColumnName:
			v.Add(fmt.Sprintf("columns[%d].name", i), "too_long", "Use at most 40 characters.")
		}
		if !slices.Contains(BoardCategories, c.Category) {
			v.Add(fmt.Sprintf("columns[%d].category", i), "not_allowed", "Pick To do, In progress, In review, or Done.")
		}
		if c.ID != nil {
			if slices.Contains(seen, *c.ID) {
				v.Add(fmt.Sprintf("columns[%d].id", i), "not_allowed", "Each column appears once.")
			}
			seen = append(seen, *c.ID)
		}
		out = append(out, BoardColumn{ID: c.ID, Name: name, Category: c.Category})
	}
	if len(out) > 0 {
		for _, cat := range BoardCategories {
			if !slices.ContainsFunc(out, func(c BoardColumn) bool { return c.Category == cat }) {
				v.Add("columns", "required", "Keep at least one column for To do, In progress, In review, and Done.")
				break
			}
		}
	}
	if err := v.OrNil(); err != nil {
		return nil, err
	}
	return out, nil
}

func (s *Service) ReplaceBoardColumns(ctx context.Context, projectID uuid.UUID, in []BoardColumn) (BoardColumns, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return BoardColumns{}, err
	}
	cols, err := validateColumns(in)
	if err != nil {
		return BoardColumns{}, err
	}
	var out BoardColumns
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		cur, err := qq.LockProjectForColumns(ctx, q.LockProjectForColumnsParams{TenantID: p.TenantID, ID: projectID})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if err := authz.Require(ctx, authz.ActionProjectRead, authz.Resource{DivisionID: cur.DivisionID}); err != nil {
			return err
		}
		if err := authz.Require(ctx, authz.ActionProjectWrite, authz.Resource{
			DivisionID: cur.DivisionID, IsCreator: cur.CreatedBy == p.UserID,
		}); err != nil {
			return err
		}
		if cur.Status != StatusActive {
			return apperr.New(apperr.ErrConflict, CodeProjectClosed, "The project is completed or cancelled. Reopen it first.")
		}
		rows, err := qq.ListProjectBoardColumns(ctx, q.ListProjectBoardColumnsParams{TenantID: p.TenantID, ProjectID: projectID})
		if err != nil {
			return err
		}
		before := boardColumnsFrom(rows)
		existing := make(map[uuid.UUID]string, len(rows))
		for _, r := range rows {
			existing[r.ID] = r.Category
		}
		v := &apperr.ValidationError{}
		keep := make([]uuid.UUID, 0, len(cols))
		for i, c := range cols {
			if c.ID == nil {
				continue
			}
			cat, ok := existing[*c.ID]
			switch {
			case !ok:
				v.Add(fmt.Sprintf("columns[%d].id", i), "not_found", "This column is not on the project board.")
			case cat != c.Category:
				v.Add(fmt.Sprintf("columns[%d].category", i), "not_allowed", "A column keeps its category. Add a new column instead.")
			default:
				keep = append(keep, *c.ID)
			}
		}
		if err := v.OrNil(); err != nil {
			return err
		}
		if err := qq.DeleteBoardColumnsExcept(ctx, q.DeleteBoardColumnsExceptParams{TenantID: p.TenantID, ProjectID: projectID,
			KeepIds: keep}); err != nil {
			return err
		}
		for i, c := range cols {
			pos := int16(i)
			if c.ID != nil {
				if err := qq.UpdateBoardColumn(ctx, q.UpdateBoardColumnParams{TenantID: p.TenantID, ProjectID: projectID, ID: *c.ID,
					Name: c.Name, Position: pos}); err != nil {
					return err
				}
				continue
			}
			if _, err := qq.InsertBoardColumn(ctx, q.InsertBoardColumnParams{TenantID: p.TenantID, ProjectID: projectID,
				Name: c.Name, Category: c.Category, Position: pos, CreatedBy: p.UserID}); err != nil {
				return err
			}
		}
		rows, err = qq.ListProjectBoardColumns(ctx, q.ListProjectBoardColumnsParams{TenantID: p.TenantID, ProjectID: projectID})
		if err != nil {
			return err
		}
		out = boardColumnsFrom(rows)
		out.CanManage = true
		return audit.Record(ctx, tx, audit.Event{Action: "project.board_columns", EntityType: audit.EntityProject, EntityID: projectID,
			Before: columnsAudit(before), After: columnsAudit(out)})
	})
	return out, err
}
