package objectives

import (
	"context"
	"errors"
	"slices"
	"strconv"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/kpiperiod"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/intconv"
	"github.com/palemo/palemo/v2/api/internal/platform/pagination"
	"github.com/palemo/palemo/v2/api/internal/progress"
)

type ObjectiveRef struct {
	ID         uuid.UUID
	Name       string
	Year       int32
	DivisionID uuid.UUID
}

type KPIWithObjective struct {
	KPI       KPI
	Objective ObjectiveRef
}

type KPIListParams struct {
	ObjectiveID  *uuid.UUID
	Year         *int32
	Risk         *progress.Risk
	PicMe        bool
	PicID        *uuid.UUID
	NeedsCheckin *bool
	WithoutPic   bool
	Q            string
	Cursor       *string
	Limit        int
}

type kpiAcrossRow = q.ListKpisAcrossRow

func kpiAcrossFrom(r kpiAcrossRow, today pgtype.Date, loc *time.Location) KPIWithObjective {
	k := kpiFrom(kpiRow{
		ID: r.ID, ObjectiveID: r.ObjectiveID, DivisionID: r.DivisionID, Name: r.Name, Unit: r.Unit,
		Baseline: r.Baseline, Target: r.Target, ActualSource: r.ActualSource,
		Direction: r.Direction, Weight: r.Weight, PicID: r.PicID, PicName: r.PicName, Position: r.Position,
		Version: r.Version, CreatedAt: r.CreatedAt, UpdatedAt: r.UpdatedAt, TasksDone: r.TasksDone, TasksTotal: r.TasksTotal,
		Frequency: r.Frequency, Aggregation: r.Aggregation, Definition: r.Definition, TrackingOnly: r.TrackingOnly, EvidenceRequired: r.EvidenceRequired,
		CheckinStarts: r.CheckinStarts, CheckinValues: r.CheckinValues, LastCheckinAt: r.LastCheckinAt,
	}, int(r.ObjectiveYear), today.Time, loc)
	return KPIWithObjective{KPI: k, Objective: ObjectiveRef{
		ID: r.ObjectiveID, Name: r.ObjectiveName, Year: int32(r.ObjectiveYear), DivisionID: r.DivisionID,
	}}
}

func (s *Service) ListKPIsAcross(ctx context.Context, lp KPIListParams) (pagination.Page[KPIWithObjective], error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return pagination.Page[KPIWithObjective]{}, err
	}
	sc, ok := authz.ScopeFrom(ctx)
	if !ok {
		return pagination.Page[KPIWithObjective]{}, apperr.ErrNotFound
	}
	if err := authz.Require(ctx, authz.ActionObjectiveList, authz.Resource{DivisionID: sc.DivisionID}); err != nil {
		return pagination.Page[KPIWithObjective]{}, err
	}
	today := pgDate(s.today())
	filters := pagination.Filters{"division_id": sc.DivisionID.String()}
	var pic *uuid.UUID
	switch {
	case lp.PicMe:
		me := p.UserID
		pic = &me
		filters["pic_id"] = "me:" + me.String()
	case lp.PicID != nil:
		pic = lp.PicID
		filters["pic_id"] = lp.PicID.String()
	}
	var needs pgtype.Bool
	if lp.NeedsCheckin != nil {
		needs = pgtype.Bool{Bool: *lp.NeedsCheckin, Valid: true}
		filters["needs_checkin"] = strconv.FormatBool(*lp.NeedsCheckin)
	}
	if lp.WithoutPic {
		filters["without_pic"] = "true"
	}
	if lp.Q != "" {
		filters["q"] = lp.Q
	}
	if lp.ObjectiveID != nil {
		filters["objective_id"] = lp.ObjectiveID.String()
	}
	if lp.Year != nil {
		filters["year"] = strconv.Itoa(int(*lp.Year))
	}
	var risk pgtype.Text
	if lp.Risk != nil {
		filters["risk"] = string(*lp.Risk)
		risk = pgtype.Text{String: string(*lp.Risk), Valid: true}
	}
	fh := pagination.FilterHash("kpis:objective_year_desc,objective_name,objective_id,position,id", filters)

	var year pgtype.Int2
	if lp.Year != nil {
		year = pgtype.Int2{Int16: intconv.SaturateInt16(int(*lp.Year)), Valid: true}
	}
	visible := func(div uuid.UUID, kpiPics []uuid.UUID) bool {
		if div != sc.DivisionID {
			return false
		}
		return !lp.PicMe || slices.Contains(kpiPics, p.UserID)
	}

	var out pagination.Page[KPIWithObjective]
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := scopedDivisionExists(ctx, qq, p.TenantID, sc.DivisionID); err != nil {
			return err
		}
		resolveBoundaryOnlyIfVisible := func(id uuid.UUID) ([]string, error) {
			r, err := qq.GetKpiAcrossBoundary(ctx, q.GetKpiAcrossBoundaryParams{TenantID: p.TenantID, ID: id})
			if err != nil {
				if errors.Is(err, pgx.ErrNoRows) {
					return nil, pagination.ErrInvalidCursor
				}
				return nil, err
			}
			if !visible(r.DivisionID, r.PicIds) {
				return nil, pagination.ErrInvalidCursor
			}
			return []string{strconv.Itoa(int(r.Year)), r.Name, r.ObjectiveID.String(), strconv.Itoa(int(r.Position))}, nil
		}
		fetch := func(after []string, id uuid.UUID, limit int32, backward bool) ([]kpiAcrossRow, error) {
			by, bn, bo, bp := int16(sentinelYearSortsFirst), "", uuid.Nil(), int32(-1)
			if after != nil {
				if len(after) != 4 {
					return nil, pagination.ErrInvalidCursor
				}
				y, err := strconv.ParseInt(after[0], 10, 16)
				if err != nil || y < 2000 || y > sentinelYearSortsFirst {
					return nil, pagination.ErrInvalidCursor
				}
				o, err := uuid.Parse(after[2])
				if err != nil {
					return nil, pagination.ErrInvalidCursor
				}
				pos, err := strconv.ParseInt(after[3], 10, 32)
				if err != nil {
					return nil, pagination.ErrInvalidCursor
				}
				by, bn, bo, bp = int16(y), after[1], o, int32(pos)
			}
			if lp.Risk == nil {
				if backward {
					rs, err := qq.ListKpisAcrossPageBefore(ctx, q.ListKpisAcrossPageBeforeParams{
						Today: today, Tz: p.Loc().String(), TenantID: p.TenantID, DivisionID: sc.DivisionID,
						Year: year, ObjectiveID: lp.ObjectiveID, Q: lp.Q, PicID: pic, NeedsCheckin: needs, WithoutPic: lp.WithoutPic, BeforeYear: by, BeforeName: bn, BeforeObjectiveID: bo,
						BeforePosition: bp, BeforeID: id, RowLimit: limit,
					})
					return convRows(rs, func(r q.ListKpisAcrossPageBeforeRow) kpiAcrossRow { return kpiAcrossRow(r) }), err
				}
				rs, err := qq.ListKpisAcrossPage(ctx, q.ListKpisAcrossPageParams{
					Today: today, Tz: p.Loc().String(), TenantID: p.TenantID, DivisionID: sc.DivisionID,
					Year: year, ObjectiveID: lp.ObjectiveID, Q: lp.Q, PicID: pic, NeedsCheckin: needs, WithoutPic: lp.WithoutPic, AfterYear: by, AfterName: bn, AfterObjectiveID: bo,
					AfterPosition: bp, AfterID: id, RowLimit: limit,
				})
				return convRows(rs, func(r q.ListKpisAcrossPageRow) kpiAcrossRow { return kpiAcrossRow(r) }), err
			}
			if backward {
				rs, err := qq.ListKpisAcrossBefore(ctx, q.ListKpisAcrossBeforeParams{
					Today: today, Tz: p.Loc().String(), TenantID: p.TenantID, DivisionID: sc.DivisionID,
					Year: year, ObjectiveID: lp.ObjectiveID, Q: lp.Q, PicID: pic, NeedsCheckin: needs, WithoutPic: lp.WithoutPic, BeforeYear: by, BeforeName: bn, BeforeObjectiveID: bo,
					BeforePosition: bp, BeforeID: id, Risk: risk, RowLimit: limit,
				})
				return convRows(rs, func(r q.ListKpisAcrossBeforeRow) kpiAcrossRow { return kpiAcrossRow(r) }), err
			}
			return qq.ListKpisAcross(ctx, q.ListKpisAcrossParams{
				Today: today, Tz: p.Loc().String(), TenantID: p.TenantID, DivisionID: sc.DivisionID,
				Year: year, ObjectiveID: lp.ObjectiveID, Q: lp.Q, PicID: pic, NeedsCheckin: needs, WithoutPic: lp.WithoutPic, AfterYear: by, AfterName: bn, AfterObjectiveID: bo,
				AfterPosition: bp, AfterID: id, Risk: risk, RowLimit: limit,
			})
		}
		key := func(r kpiAcrossRow) ([]string, uuid.UUID) {
			return []string{strconv.Itoa(int(r.ObjectiveYear)), r.ObjectiveName, r.ObjectiveID.String(), strconv.Itoa(int(r.Position))}, r.ID
		}
		page, err := pagination.Keyset(lp.Cursor, lp.Limit, fh, key, resolveBoundaryOnlyIfVisible, fetch)
		if err != nil {
			return err
		}
		out = pagination.MapPage(page, func(r kpiAcrossRow) KPIWithObjective { return kpiAcrossFrom(r, today, p.Loc()) })
		ptrs := make([]*KPI, 0, len(out.Items))
		for i := range out.Items {
			ptrs = append(ptrs, &out.Items[i].KPI)
		}
		return attachKpiPics(ctx, qq, p.TenantID, ptrs)
	})
	return out, err
}

func (s *Service) CountMyActualsToFill(ctx context.Context) (int, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return 0, err
	}
	sc, ok := authz.ScopeFrom(ctx)
	if !ok {
		return 0, apperr.ErrNotFound
	}
	if err := authz.Require(ctx, authz.ActionObjectiveList, authz.Resource{DivisionID: sc.DivisionID}); err != nil {
		return 0, err
	}
	if !authz.CanFillActual(p, authz.Resource{DivisionID: sc.DivisionID, IsPIC: true}, false) {
		return 0, nil
	}
	today := s.today()
	n := 0
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := scopedDivisionExists(ctx, qq, p.TenantID, sc.DivisionID); err != nil {
			return err
		}
		rows, err := qq.ListMyKpiFillStates(ctx, q.ListMyKpiFillStatesParams{
			TenantID: p.TenantID, UserID: p.UserID, DivisionID: sc.DivisionID,
			FromYear: intconv.SaturateInt16(today.Year() - 1), ToYear: intconv.SaturateInt16(today.Year()),
		})
		if err != nil {
			return err
		}
		for _, r := range rows {
			freq, year := kpiperiod.Frequency(r.Frequency), int(r.Year)
			have := make([]time.Time, 0, len(r.CheckinStarts))
			for _, d := range r.CheckinStarts {
				have = append(have, d.Time)
			}
			from := kpiperiod.TrackedFrom(freq, year, kpiperiod.Today(r.CreatedAt.Time, p.Loc()))
			n += len(kpiperiod.CheckinStatus(freq, year, today, from, have).FillableBy(p.IsAdmin()))
		}
		return nil
	})
	return n, err
}
