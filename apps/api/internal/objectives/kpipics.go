package objectives

import (
	"context"
	"slices"
	"uuid"

	"github.com/palemo/palemo/api/internal/org"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/db/q"
)

const MaxKpiPics = 10

type KpiPic struct {
	ID      uuid.UUID
	Name    string
	Primary bool
}

func kpiPicList(legacy *uuid.UUID, list []uuid.UUID) []uuid.UUID {
	if list != nil {
		return list
	}
	if legacy == nil {
		return []uuid.UUID{}
	}
	return []uuid.UUID{*legacy}
}

func primaryPic(ids []uuid.UUID) *uuid.UUID {
	if len(ids) == 0 {
		return nil
	}
	id := ids[0]
	return &id
}

func checkPICs(ctx context.Context, qq *q.Queries, tenantID, divisionID uuid.UUID, ids []uuid.UUID, listField bool) error {
	if len(ids) == 0 {
		return nil
	}
	if err := org.HoldMembership(ctx, qq, tenantID, divisionID); err != nil {
		return err
	}
	ok, err := qq.TaskUsersInDivision(ctx, q.TaskUsersInDivisionParams{TenantID: tenantID, DivisionID: divisionID, UserIds: ids})
	if err != nil {
		return err
	}
	for i, id := range ids {
		if slices.Contains(ok, id) {
			continue
		}
		field := "pic_id"
		if listField {
			field = apperr.Index("pic_ids", i)
		}
		e := apperr.New(apperr.ErrValidation, CodePicNotInDivision, "The PIC must be an active member of the objective's division.")
		e.Fields = []apperr.FieldError{{Field: field, Code: "not_allowed", Message: "Not an active member of the division."}}
		return e
	}
	return nil
}

func writeKpiPics(ctx context.Context, qq *q.Queries, tenantID, kpiID uuid.UUID, ids []uuid.UUID) error {
	if _, err := qq.DeleteKpiSecondaryPics(ctx, q.DeleteKpiSecondaryPicsParams{TenantID: tenantID, KpiID: kpiID}); err != nil {
		return err
	}
	if len(ids) < 2 {
		return nil
	}
	_, err := qq.InsertKpiSecondaryPics(ctx, q.InsertKpiSecondaryPicsParams{TenantID: tenantID, KpiID: kpiID, UserIds: ids[1:]})
	return err
}

func attachKpiPics(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, ks []*KPI) error {
	if len(ks) == 0 {
		return nil
	}
	ids := make([]uuid.UUID, 0, len(ks))
	for _, k := range ks {
		ids = append(ids, k.ID)
	}
	rows, err := qq.KpiPicsFor(ctx, q.KpiPicsForParams{TenantID: tenantID, KpiIds: ids})
	if err != nil {
		return err
	}
	by := make(map[uuid.UUID][]KpiPic, len(ks))
	for _, r := range rows {
		by[r.KpiID] = append(by[r.KpiID], KpiPic{ID: r.UserID, Name: r.DisplayName, Primary: r.IsPrimary})
	}
	for _, k := range ks {
		k.PICs = by[k.ID]
		if k.PICs == nil {
			k.PICs = []KpiPic{}
		}
	}
	return nil
}
