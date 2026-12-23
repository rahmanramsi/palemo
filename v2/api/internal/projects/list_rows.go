package projects

import (
	"context"

	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/pagination"
)

type listKey struct {
	key   string
	shape pagination.Shape
	risk  bool
}

func listProjectRows(ctx context.Context, qq *q.Queries, key string, shape pagination.Shape, withRisk bool, a projListArgs) ([]projectListRow, error) {
	switch (listKey{key, shape, withRisk}) {
	case listKey{"finish_date", pagination.After, false}:
		rs, err := qq.ListProjectsPage(ctx, q.ListProjectsPageParams{Today: a.today, TenantID: a.tenant, DivisionID: a.division, Statuses: a.statuses, Mine: a.mine, UserID: a.user, Q: a.q, AfterDate: a.date, AfterID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsPageRow) projectListRow { return projectListRow(r) }), err
	case listKey{"finish_date", pagination.After, true}:
		rs, err := qq.ListProjects(ctx, q.ListProjectsParams{Today: a.today, TenantID: a.tenant, DivisionID: a.division, Statuses: a.statuses, Mine: a.mine, UserID: a.user, Q: a.q, Risk: a.risk, AfterDate: a.date, AfterID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsRow) projectListRow { return projectListRow(r) }), err
	case listKey{"finish_date", pagination.Before, false}:
		rs, err := qq.ListProjectsPageBefore(ctx, q.ListProjectsPageBeforeParams{Today: a.today, TenantID: a.tenant, DivisionID: a.division, Statuses: a.statuses, Mine: a.mine, UserID: a.user, Q: a.q, BeforeDate: a.date, BeforeID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsPageBeforeRow) projectListRow { return projectListRow(r) }), err
	case listKey{"finish_date", pagination.Before, true}:
		rs, err := qq.ListProjectsBefore(ctx, q.ListProjectsBeforeParams{Today: a.today, TenantID: a.tenant, DivisionID: a.division, Statuses: a.statuses, Mine: a.mine, UserID: a.user, Q: a.q, Risk: a.risk, BeforeDate: a.date, BeforeID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsBeforeRow) projectListRow { return projectListRow(r) }), err
	case listKey{"start_date", pagination.After, false}:
		rs, err := qq.ListProjectsPageByStart(ctx, q.ListProjectsPageByStartParams{Today: a.today, TenantID: a.tenant, DivisionID: a.division, Statuses: a.statuses, Mine: a.mine, UserID: a.user, Q: a.q, AfterDate: a.date, AfterID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsPageByStartRow) projectListRow { return projectListRow(r) }), err
	case listKey{"start_date", pagination.After, true}:
		rs, err := qq.ListProjectsByStart(ctx, q.ListProjectsByStartParams{Today: a.today, TenantID: a.tenant, DivisionID: a.division, Statuses: a.statuses, Mine: a.mine, UserID: a.user, Q: a.q, Risk: a.risk, AfterDate: a.date, AfterID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsByStartRow) projectListRow { return projectListRow(r) }), err
	case listKey{"start_date", pagination.Before, false}:
		rs, err := qq.ListProjectsPageByStartBefore(ctx, q.ListProjectsPageByStartBeforeParams{Today: a.today, TenantID: a.tenant, DivisionID: a.division, Statuses: a.statuses, Mine: a.mine, UserID: a.user, Q: a.q, BeforeDate: a.date, BeforeID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsPageByStartBeforeRow) projectListRow { return projectListRow(r) }), err
	case listKey{"start_date", pagination.Before, true}:
		rs, err := qq.ListProjectsByStartBefore(ctx, q.ListProjectsByStartBeforeParams{Today: a.today, TenantID: a.tenant, DivisionID: a.division, Statuses: a.statuses, Mine: a.mine, UserID: a.user, Q: a.q, Risk: a.risk, BeforeDate: a.date, BeforeID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsByStartBeforeRow) projectListRow { return projectListRow(r) }), err
	case listKey{"name", pagination.After, false}:
		rs, err := qq.ListProjectsPageByName(ctx, q.ListProjectsPageByNameParams{Today: a.today, TenantID: a.tenant, DivisionID: a.division, Statuses: a.statuses, Mine: a.mine, UserID: a.user, Q: a.q, AfterName: a.name, AfterID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsPageByNameRow) projectListRow { return projectListRow(r) }), err
	case listKey{"name", pagination.After, true}:
		rs, err := qq.ListProjectsByName(ctx, q.ListProjectsByNameParams{Today: a.today, TenantID: a.tenant, DivisionID: a.division, Statuses: a.statuses, Mine: a.mine, UserID: a.user, Q: a.q, Risk: a.risk, AfterName: a.name, AfterID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsByNameRow) projectListRow { return projectListRow(r) }), err
	case listKey{"name", pagination.Before, false}:
		rs, err := qq.ListProjectsPageByNameBefore(ctx, q.ListProjectsPageByNameBeforeParams{Today: a.today, TenantID: a.tenant, DivisionID: a.division, Statuses: a.statuses, Mine: a.mine, UserID: a.user, Q: a.q, BeforeName: a.name, BeforeID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsPageByNameBeforeRow) projectListRow { return projectListRow(r) }), err
	case listKey{"name", pagination.Before, true}:
		rs, err := qq.ListProjectsByNameBefore(ctx, q.ListProjectsByNameBeforeParams{Today: a.today, TenantID: a.tenant, DivisionID: a.division, Statuses: a.statuses, Mine: a.mine, UserID: a.user, Q: a.q, Risk: a.risk, BeforeName: a.name, BeforeID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsByNameBeforeRow) projectListRow { return projectListRow(r) }), err
	case listKey{"name", pagination.Last, false}:
		rs, err := qq.ListProjectsPageByNameLast(ctx, q.ListProjectsPageByNameLastParams{Today: a.today, TenantID: a.tenant, DivisionID: a.division, Statuses: a.statuses, Mine: a.mine, UserID: a.user, Q: a.q, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsPageByNameLastRow) projectListRow { return projectListRow(r) }), err
	case listKey{"name", pagination.Last, true}:
		rs, err := qq.ListProjectsByNameLast(ctx, q.ListProjectsByNameLastParams{Today: a.today, TenantID: a.tenant, DivisionID: a.division, Statuses: a.statuses, Mine: a.mine, UserID: a.user, Q: a.q, Risk: a.risk, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsByNameLastRow) projectListRow { return projectListRow(r) }), err
	case listKey{"created_at", pagination.After, false}:
		rs, err := qq.ListProjectsPageByCreated(ctx, q.ListProjectsPageByCreatedParams{Today: a.today, TenantID: a.tenant, DivisionID: a.division, Statuses: a.statuses, Mine: a.mine, UserID: a.user, Q: a.q, AfterAt: a.at, AfterID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsPageByCreatedRow) projectListRow { return projectListRow(r) }), err
	case listKey{"created_at", pagination.After, true}:
		rs, err := qq.ListProjectsByCreated(ctx, q.ListProjectsByCreatedParams{Today: a.today, TenantID: a.tenant, DivisionID: a.division, Statuses: a.statuses, Mine: a.mine, UserID: a.user, Q: a.q, Risk: a.risk, AfterAt: a.at, AfterID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsByCreatedRow) projectListRow { return projectListRow(r) }), err
	case listKey{"created_at", pagination.Before, false}:
		rs, err := qq.ListProjectsPageByCreatedBefore(ctx, q.ListProjectsPageByCreatedBeforeParams{Today: a.today, TenantID: a.tenant, DivisionID: a.division, Statuses: a.statuses, Mine: a.mine, UserID: a.user, Q: a.q, BeforeAt: a.at, BeforeID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsPageByCreatedBeforeRow) projectListRow { return projectListRow(r) }), err
	case listKey{"created_at", pagination.Before, true}:
		rs, err := qq.ListProjectsByCreatedBefore(ctx, q.ListProjectsByCreatedBeforeParams{Today: a.today, TenantID: a.tenant, DivisionID: a.division, Statuses: a.statuses, Mine: a.mine, UserID: a.user, Q: a.q, Risk: a.risk, BeforeAt: a.at, BeforeID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsByCreatedBeforeRow) projectListRow { return projectListRow(r) }), err
	case listKey{"updated_at", pagination.After, false}:
		rs, err := qq.ListProjectsPageByUpdated(ctx, q.ListProjectsPageByUpdatedParams{Today: a.today, TenantID: a.tenant, DivisionID: a.division, Statuses: a.statuses, Mine: a.mine, UserID: a.user, Q: a.q, AfterAt: a.at, AfterID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsPageByUpdatedRow) projectListRow { return projectListRow(r) }), err
	case listKey{"updated_at", pagination.After, true}:
		rs, err := qq.ListProjectsByUpdated(ctx, q.ListProjectsByUpdatedParams{Today: a.today, TenantID: a.tenant, DivisionID: a.division, Statuses: a.statuses, Mine: a.mine, UserID: a.user, Q: a.q, Risk: a.risk, AfterAt: a.at, AfterID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsByUpdatedRow) projectListRow { return projectListRow(r) }), err
	case listKey{"updated_at", pagination.Before, false}:
		rs, err := qq.ListProjectsPageByUpdatedBefore(ctx, q.ListProjectsPageByUpdatedBeforeParams{Today: a.today, TenantID: a.tenant, DivisionID: a.division, Statuses: a.statuses, Mine: a.mine, UserID: a.user, Q: a.q, BeforeAt: a.at, BeforeID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsPageByUpdatedBeforeRow) projectListRow { return projectListRow(r) }), err
	case listKey{"updated_at", pagination.Before, true}:
		rs, err := qq.ListProjectsByUpdatedBefore(ctx, q.ListProjectsByUpdatedBeforeParams{Today: a.today, TenantID: a.tenant, DivisionID: a.division, Statuses: a.statuses, Mine: a.mine, UserID: a.user, Q: a.q, Risk: a.risk, BeforeAt: a.at, BeforeID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsByUpdatedBeforeRow) projectListRow { return projectListRow(r) }), err
	default:
		return nil, pagination.ErrInvalidCursor
	}
}

func listCompactRows(ctx context.Context, qq *q.Queries, key string, shape pagination.Shape, a projListArgs) ([]compactListRow, error) {
	switch (listKey{key, shape, false}) {
	case listKey{"finish_date", pagination.After, false}:
		rs, err := qq.ListProjectsCompact(ctx, q.ListProjectsCompactParams{TenantID: a.tenant, DivisionID: a.division, Statuses: a.statuses, Mine: a.mine, UserID: a.user, Q: a.q, AfterDate: a.date, AfterID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsCompactRow) compactListRow { return compactListRow(r) }), err
	case listKey{"finish_date", pagination.Before, false}:
		rs, err := qq.ListProjectsCompactBefore(ctx, q.ListProjectsCompactBeforeParams{TenantID: a.tenant, DivisionID: a.division, Statuses: a.statuses, Mine: a.mine, UserID: a.user, Q: a.q, BeforeDate: a.date, BeforeID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsCompactBeforeRow) compactListRow { return compactListRow(r) }), err
	case listKey{"start_date", pagination.After, false}:
		rs, err := qq.ListProjectsCompactByStart(ctx, q.ListProjectsCompactByStartParams{TenantID: a.tenant, DivisionID: a.division, Statuses: a.statuses, Mine: a.mine, UserID: a.user, Q: a.q, AfterDate: a.date, AfterID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsCompactByStartRow) compactListRow { return compactListRow(r) }), err
	case listKey{"start_date", pagination.Before, false}:
		rs, err := qq.ListProjectsCompactByStartBefore(ctx, q.ListProjectsCompactByStartBeforeParams{TenantID: a.tenant, DivisionID: a.division, Statuses: a.statuses, Mine: a.mine, UserID: a.user, Q: a.q, BeforeDate: a.date, BeforeID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsCompactByStartBeforeRow) compactListRow { return compactListRow(r) }), err
	case listKey{"name", pagination.After, false}:
		rs, err := qq.ListProjectsCompactByName(ctx, q.ListProjectsCompactByNameParams{TenantID: a.tenant, DivisionID: a.division, Statuses: a.statuses, Mine: a.mine, UserID: a.user, Q: a.q, AfterName: a.name, AfterID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsCompactByNameRow) compactListRow { return compactListRow(r) }), err
	case listKey{"name", pagination.Before, false}:
		rs, err := qq.ListProjectsCompactByNameBefore(ctx, q.ListProjectsCompactByNameBeforeParams{TenantID: a.tenant, DivisionID: a.division, Statuses: a.statuses, Mine: a.mine, UserID: a.user, Q: a.q, BeforeName: a.name, BeforeID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsCompactByNameBeforeRow) compactListRow { return compactListRow(r) }), err
	case listKey{"name", pagination.Last, false}:
		rs, err := qq.ListProjectsCompactByNameLast(ctx, q.ListProjectsCompactByNameLastParams{TenantID: a.tenant, DivisionID: a.division, Statuses: a.statuses, Mine: a.mine, UserID: a.user, Q: a.q, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsCompactByNameLastRow) compactListRow { return compactListRow(r) }), err
	case listKey{"created_at", pagination.After, false}:
		rs, err := qq.ListProjectsCompactByCreated(ctx, q.ListProjectsCompactByCreatedParams{TenantID: a.tenant, DivisionID: a.division, Statuses: a.statuses, Mine: a.mine, UserID: a.user, Q: a.q, AfterAt: a.at, AfterID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsCompactByCreatedRow) compactListRow { return compactListRow(r) }), err
	case listKey{"created_at", pagination.Before, false}:
		rs, err := qq.ListProjectsCompactByCreatedBefore(ctx, q.ListProjectsCompactByCreatedBeforeParams{TenantID: a.tenant, DivisionID: a.division, Statuses: a.statuses, Mine: a.mine, UserID: a.user, Q: a.q, BeforeAt: a.at, BeforeID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsCompactByCreatedBeforeRow) compactListRow { return compactListRow(r) }), err
	case listKey{"updated_at", pagination.After, false}:
		rs, err := qq.ListProjectsCompactByUpdated(ctx, q.ListProjectsCompactByUpdatedParams{TenantID: a.tenant, DivisionID: a.division, Statuses: a.statuses, Mine: a.mine, UserID: a.user, Q: a.q, AfterAt: a.at, AfterID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsCompactByUpdatedRow) compactListRow { return compactListRow(r) }), err
	case listKey{"updated_at", pagination.Before, false}:
		rs, err := qq.ListProjectsCompactByUpdatedBefore(ctx, q.ListProjectsCompactByUpdatedBeforeParams{TenantID: a.tenant, DivisionID: a.division, Statuses: a.statuses, Mine: a.mine, UserID: a.user, Q: a.q, BeforeAt: a.at, BeforeID: a.id, RowLimit: a.limit})
		return convRows(rs, func(r q.ListProjectsCompactByUpdatedBeforeRow) compactListRow { return compactListRow(r) }), err
	default:
		return nil, pagination.ErrInvalidCursor
	}
}
