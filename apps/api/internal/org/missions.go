package org

import (
	"context"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/api/internal/audit"
	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/platform/intconv"
	"github.com/palemo/palemo/api/internal/progress"
)

const (
	MaxMissions       = 20
	MaxMissionLen     = 1000
	maxLegacyMission  = 4000
	maxSummaryMission = 200
)

type Mission struct {
	ID         uuid.UUID
	DivisionID uuid.UUID
	Position   int32
	Text       string
	ArchivedAt *time.Time
}

func (m Mission) Number() *int32 {
	if m.ArchivedAt != nil {
		return nil
	}
	n := m.Position
	return &n
}

func MissionFrom(id, divisionID uuid.UUID, position int32, text string, archivedAt pgtype.Timestamptz) Mission {
	m := Mission{ID: id, DivisionID: divisionID, Position: position, Text: text}
	if archivedAt.Valid {
		t := archivedAt.Time.UTC()
		m.ArchivedAt = &t
	}
	return m
}

type MissionItem struct {
	ID   *uuid.UUID
	Text string
}

var missionMarker = regexp.MustCompile(`^\s*(\d+[.)]|[-•*])\s*`)

func SplitMissionText(s string) []string {
	out := []string{}
	for line := range strings.SplitSeq(strings.ReplaceAll(s, "\r\n", "\n"), "\n") {
		t := strings.TrimSpace(missionMarker.ReplaceAllString(line, ""))
		if t != "" {
			out = append(out, t)
		}
	}
	return out
}

func LegacyMissionText(ms []Mission) *string {
	if len(ms) == 0 {
		return nil
	}
	var b strings.Builder
	for i, m := range ms {
		if i > 0 {
			b.WriteByte('\n')
		}
		b.WriteString(strconv.Itoa(i + 1))
		b.WriteString(". ")
		b.WriteString(m.Text)
	}
	s := b.String()
	if utf8.RuneCountInString(s) > maxLegacyMission {
		s = strings.TrimSpace(string([]rune(s)[:maxLegacyMission]))
	}
	return &s
}

func activeMissionsOf(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, ids []uuid.UUID) (map[uuid.UUID][]Mission, error) {
	out := make(map[uuid.UUID][]Mission, len(ids))
	if len(ids) == 0 {
		return out, nil
	}
	rows, err := qq.ListActiveMissionsForDivisions(ctx, q.ListActiveMissionsForDivisionsParams{TenantID: tenantID, DivisionIds: ids})
	if err != nil {
		return nil, err
	}
	for _, r := range rows {
		out[r.DivisionID] = append(out[r.DivisionID], MissionFrom(r.ID, r.DivisionID, r.Position, r.Text, r.ArchivedAt))
	}
	return out, nil
}

func replaceMissions(ctx context.Context, qq *q.Queries, tenantID, divisionID uuid.UUID, items []MissionItem, matchText bool) (before, after []Mission, err error) {
	rows, err := qq.LockActiveMissions(ctx, q.LockActiveMissionsParams{TenantID: tenantID, DivisionID: divisionID})
	if err != nil {
		return nil, nil, err
	}
	before = make([]Mission, 0, len(rows))
	active := make(map[uuid.UUID]bool, len(rows))
	for _, r := range rows {
		before = append(before, MissionFrom(r.ID, r.DivisionID, r.Position, r.Text, r.ArchivedAt))
		active[r.ID] = true
	}
	used := make(map[uuid.UUID]bool, len(items))
	if matchText {
		for i := range items {
			for _, m := range before {
				if items[i].ID == nil && !used[m.ID] && m.Text == items[i].Text {
					id := m.ID
					items[i].ID = &id
					used[m.ID] = true
				}
			}
		}
	}
	v := &apperr.ValidationError{}
	var keepIDs []uuid.UUID
	var keepPos, newPos []int32
	var keepText, newText []string
	for i, it := range items {
		pos := intconv.SaturateInt32(i + 1)
		if it.ID == nil {
			newPos, newText = append(newPos, pos), append(newText, it.Text)
			continue
		}
		if !active[*it.ID] {
			v.Add(apperr.Index("missions", i)+".id", "not_found", "Not an active mission of this division.")
			continue
		}
		used[*it.ID] = true
		keepIDs, keepPos, keepText = append(keepIDs, *it.ID), append(keepPos, pos), append(keepText, it.Text)
	}
	if err := v.OrNil(); err != nil {
		return nil, nil, err
	}
	var archive []uuid.UUID
	for _, m := range before {
		if !used[m.ID] {
			archive = append(archive, m.ID)
		}
	}
	if len(archive) > 0 {
		if _, err := qq.ArchiveMissions(ctx, q.ArchiveMissionsParams{TenantID: tenantID, DivisionID: divisionID, Ids: archive}); err != nil {
			return nil, nil, err
		}
	}
	if len(keepIDs) > 0 {
		if _, err := qq.UpdateMissions(ctx, q.UpdateMissionsParams{
			TenantID: tenantID, DivisionID: divisionID, Ids: keepIDs, Positions: keepPos, Texts: keepText,
		}); err != nil {
			return nil, nil, err
		}
	}
	if len(newPos) > 0 {
		if _, err := qq.InsertMissions(ctx, q.InsertMissionsParams{
			TenantID: tenantID, DivisionID: divisionID, Positions: newPos, Texts: newText,
		}); err != nil {
			return nil, nil, err
		}
	}
	m, err := activeMissionsOf(ctx, qq, tenantID, []uuid.UUID{divisionID})
	if err != nil {
		return nil, nil, err
	}
	return before, m[divisionID], nil
}

func missionsAudit(ms []Mission) []audit.Fields {
	out := make([]audit.Fields, 0, len(ms))
	for _, m := range ms {
		f := audit.Fields{"id": m.ID.String()}
		t := m.Text
		audit.PutText(f, "text", &t)
		out = append(out, f)
	}
	return out
}

type MissionSummaryItem struct {
	Mission                  Mission
	ObjectiveCount           int32
	Achievement              *float64
	OnTrack                  int32
	Late                     int32
	NotMeasured              int32
	KPIs                     int32
	ScoredKPIs, MeasuredKPIs int32
}

func (s *Service) MissionSummary(ctx context.Context, divisionID uuid.UUID, year int32, today time.Time) ([]MissionSummaryItem, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return nil, err
	}
	if err := authz.Require(ctx, authz.ActionDivisionRead, authz.Resource{DivisionID: divisionID}); err != nil {
		return nil, err
	}
	var out []MissionSummaryItem
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if _, err := qq.GetDivision(ctx, q.GetDivisionParams{TenantID: p.TenantID, ID: divisionID}); err != nil {
			return notFoundIfNoRows(err)
		}
		var err error
		out, err = MissionSummaryOf(ctx, qq, p.TenantID, divisionID, int16(year), today) //nolint:gosec
		return err
	})
	return out, err
}

func MissionSummaryOf(ctx context.Context, qq *q.Queries, tenantID, divisionID uuid.UUID, year int16, today time.Time) ([]MissionSummaryItem, error) {
	rows, err := qq.DivisionMissionSummary(ctx, q.DivisionMissionSummaryParams{
		TenantID: tenantID, DivisionID: divisionID, Year: year,
		Today: pgtype.Date{Time: today, Valid: true}, RowLimit: maxSummaryMission, AchievementCap: progress.AchievementCapPercent,
	})
	if err != nil {
		return nil, err
	}
	out := make([]MissionSummaryItem, 0, len(rows))
	for _, r := range rows {
		it := MissionSummaryItem{
			Mission:        MissionFrom(r.ID, divisionID, r.Position, r.Text, r.ArchivedAt),
			ObjectiveCount: r.ObjectiveCount, OnTrack: r.OnTrack, Late: r.Late,
			NotMeasured: r.NotMeasured, KPIs: r.KpiCount, ScoredKPIs: r.ScoredKpiCount, MeasuredKPIs: r.MeasuredKpiCount,
		}
		if r.Achievement.Valid {
			a := r.Achievement.Float64
			it.Achievement = &a
		}
		out = append(out, it)
	}
	return out, nil
}
