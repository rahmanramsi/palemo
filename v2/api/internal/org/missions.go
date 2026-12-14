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

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/progress"
)

// Mission list bounds (contract MissionInput / Division.missions; migration 000024).
const (
	MaxMissions       = 20
	MaxMissionLen     = 1000
	maxLegacyMission  = 4000 // Division.mission (deprecated) response cut
	maxSummaryMission = 200
)

// Mission is one item of a division's numbered mission list (PLAN §2b).
// Archived missions keep their last Position, which is meaningless then.
type Mission struct {
	ID         uuid.UUID
	DivisionID uuid.UUID
	Position   int32
	Text       string
	ArchivedAt *time.Time
}

// Number is the 1-based position in the active list; nil once archived.
func (m Mission) Number() *int32 {
	if m.ArchivedAt != nil {
		return nil
	}
	n := m.Position
	return &n
}

// MissionFrom builds a Mission from a division_missions row.
func MissionFrom(id, divisionID uuid.UUID, position int32, text string, archivedAt pgtype.Timestamptz) Mission {
	m := Mission{ID: id, DivisionID: divisionID, Position: position, Text: text}
	if archivedAt.Valid {
		t := archivedAt.Time.UTC()
		m.ArchivedAt = &t
	}
	return m
}

// MissionItem is one validated list item of a replacement (ID nil = new).
type MissionItem struct {
	ID   *uuid.UUID
	Text string
}

var missionMarker = regexp.MustCompile(`^\s*(\d+[.)]|[-•*])\s*`)

// SplitMissionText splits the deprecated free-text mission into items the
// same way migration 000024 did: one per line, list markers ("1." "1)" "-"
// "•" "*") removed, trimmed, blank lines dropped. The caller validates the
// count and lengths.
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

// LegacyMissionText is the deprecated Division.mission value: the active
// missions as numbered lines, cut to 4000 characters; nil without missions.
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

// activeMissionsOf loads the active missions of a page of divisions (one query).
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

// replaceMissions makes items the active list of the division (caller holds
// the division row lock and checked authorization and If-Match). Items with
// an id keep that active mission (renumbered/edited); items without one are
// added; active missions not listed are archived. matchText (deprecated
// `mission` text): an item without id whose text equals a not yet used
// active mission keeps that mission. Returns the active list before and after.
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
		pos := int32(i + 1) //nolint:gosec // i < MaxMissions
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

// missionsAudit records a mission list as ids with text length + digest
// (no free text in audit, wave-4 rule), in list order.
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

// MissionSummaryItem is one row of GET /divisions/{id}/mission-summary.
type MissionSummaryItem struct {
	Mission        Mission
	ObjectiveCount int32
	Achievement    *float64
	OnTrack        int32
	AtRisk         int32
	Late           int32
	NotMeasured    int32
	// ScoredKPIs / MeasuredKPIs: non-monitoring KPIs and those with an
	// achievement over the mission's objectives (R2 coverage).
	ScoredKPIs, MeasuredKPIs int32
}

// MissionSummary returns, for a readable division and year, every active
// mission (in order) and the archived missions with objectives that year,
// each with its objective count, average achievement and risk counts (one
// aggregate query). today is the organization calendar date.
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
		rows, err := qq.DivisionMissionSummary(ctx, q.DivisionMissionSummaryParams{
			TenantID: p.TenantID, DivisionID: divisionID, Year: int16(year), //nolint:gosec // validated 2000..2100
			Today: pgtype.Date{Time: today, Valid: true}, RowLimit: maxSummaryMission, AchievementCap: progress.AchievementCapPercent,
		})
		if err != nil {
			return err
		}
		out = make([]MissionSummaryItem, 0, len(rows))
		for _, r := range rows {
			it := MissionSummaryItem{
				Mission:        MissionFrom(r.ID, divisionID, r.Position, r.Text, r.ArchivedAt),
				ObjectiveCount: r.ObjectiveCount, OnTrack: r.OnTrack, AtRisk: r.AtRisk, Late: r.Late,
				NotMeasured: r.NotMeasured, ScoredKPIs: r.ScoredKpiCount, MeasuredKPIs: r.MeasuredKpiCount,
			}
			if r.Achievement.Valid {
				a := r.Achievement.Float64
				it.Achievement = &a
			}
			out = append(out, it)
		}
		return nil
	})
	return out, err
}
