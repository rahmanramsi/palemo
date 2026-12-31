package main

import (
	"context"
	"fmt"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/kpiperiod"
)

const trendPeriods = 2

const seedMissionID = "0193f0d2-7a3c-7000-8000-00000000d301"

type seedKPI struct {
	id, name, unit, freq, agg, direction string
	baseline, target                     *float64
	weight                               int
	picUserID                            string
	tracking                             bool
	definition                           string
	values                               []float64
	overdueTrailingPeriods               int
}

type seedObjective struct {
	id, name          string
	yearsAfterCurrent int
	kpis              []seedKPI
}

func f64(v float64) *float64 { return &v }

func checkinObjectives() []seedObjective {
	staff, sup := users[3].id, users[2].id
	return []seedObjective{
		{id: "0193f0d2-7a3c-7000-8000-00000000d311", name: "Menjaga layanan operasional tepat waktu", yearsAfterCurrent: 0, kpis: []seedKPI{
			{id: "0193f0d2-7a3c-7000-8000-00000000d321", name: "Tiket selesai tepat waktu", unit: "%", freq: "monthly", agg: "average",
				direction: "higher_is_better", baseline: f64(70), target: f64(95), weight: 40, picUserID: staff,
				definition: "Tiket selesai dalam SLA ÷ semua tiket bulan itu × 100.",
				values:     []float64{72, 74, 75, 78, 80, 81, 83, 85, 86, 88, 90, 91}},
			{id: "0193f0d2-7a3c-7000-8000-00000000d322", name: "Skor kepuasan pelanggan", unit: "skor", freq: "quarterly", agg: "average",
				direction: "higher_is_better", baseline: f64(3), target: f64(4.5), weight: 30, picUserID: sup,
				definition: "Rata-rata skor survei pelanggan (1–5) per kuartal.",
				values:     []float64{4.2, 4.0, 3.7, 3.6}},
			{id: "0193f0d2-7a3c-7000-8000-00000000d323", name: "Inspeksi keselamatan dilakukan", unit: "inspeksi", freq: "monthly", agg: "sum",
				direction: "higher_is_better", baseline: f64(0), target: f64(120), weight: 15, picUserID: staff,
				definition: "Jumlah inspeksi keselamatan lapangan yang tercatat.",
				values:     []float64{9, 10, 11, 10, 9, 10, 11, 10, 9, 10, 11, 10}},
			{id: "0193f0d2-7a3c-7000-8000-00000000d324", name: "Laporan audit internal selesai", unit: "laporan", freq: "monthly", agg: "sum",
				direction: "higher_is_better", baseline: f64(0), target: f64(24), weight: 15, picUserID: sup,
				definition: "Laporan audit internal yang sudah disetujui.",
				values:     []float64{2, 2, 1, 2, 3, 2, 2, 1, 2, 2, 2, 2}, overdueTrailingPeriods: 2},
			{id: "0193f0d2-7a3c-7000-8000-00000000d325", name: "Volume permintaan layanan", unit: "permintaan", freq: "monthly", agg: "sum",
				direction: "higher_is_better", weight: 100, picUserID: staff, tracking: true,
				definition: "Jumlah permintaan layanan masuk (dipantau, tanpa target).",
				values:     []float64{310, 295, 340, 362, 330, 318, 401, 377, 352, 365, 390, 410}},
		}},
		{id: "0193f0d2-7a3c-7000-8000-00000000d312", name: "Meningkatkan keandalan layanan operasional", yearsAfterCurrent: 1, kpis: []seedKPI{
			{id: "0193f0d2-7a3c-7000-8000-00000000d331", name: "Tiket selesai tepat waktu", unit: "%", freq: "monthly", agg: "average",
				direction: "higher_is_better", baseline: f64(85), target: f64(97), weight: 60, picUserID: staff,
				definition: "Tiket selesai dalam SLA ÷ semua tiket bulan itu × 100."},
			{id: "0193f0d2-7a3c-7000-8000-00000000d332", name: "Skor kepuasan pelanggan", unit: "skor", freq: "quarterly", agg: "average",
				direction: "higher_is_better", baseline: f64(3.8), target: f64(4.6), weight: 40, picUserID: sup,
				definition: "Rata-rata skor survei pelanggan (1–5) per kuartal."},
			{id: "0193f0d2-7a3c-7000-8000-00000000d333", name: "Volume permintaan layanan", unit: "permintaan", freq: "monthly", agg: "sum",
				direction: "higher_is_better", weight: 100, picUserID: staff, tracking: true,
				definition: "Jumlah permintaan layanan masuk (dipantau, tanpa target)."},
		}},
	}
}

func seedCheckins(ctx context.Context, tx pgx.Tx) (string, error) {
	var tz string
	if err := tx.QueryRow(ctx, `SELECT timezone FROM tenants WHERE id = $1`, tenantID).Scan(&tz); err != nil {
		return "", fmt.Errorf("tenant timezone: %w", err)
	}
	loc, err := time.LoadLocation(tz)
	if err != nil {
		return "", fmt.Errorf("tenant timezone: %w", err)
	}
	today := kpiperiod.Today(time.Now(), loc)
	admin := users[0].id

	tag, err := tx.Exec(ctx, `INSERT INTO division_missions (id, tenant_id, division_id, position, text)
		SELECT $1, $2, $3, coalesce(max(position), 0) + 1,
		       'Layanan andal: Menjaga operasional harian tepat waktu, aman, dan terukur'
		FROM division_missions WHERE tenant_id = $2 AND division_id = $3 AND archived_at IS NULL
		ON CONFLICT (id) DO NOTHING`, seedMissionID, tenantID, divisionID)
	if err != nil {
		return "", fmt.Errorf("mission: %w", err)
	}
	var nObj, nKPI, nCheckin, nBackdated int64
	nMission := tag.RowsAffected()
	for _, o := range checkinObjectives() {
		year := today.Year() + o.yearsAfterCurrent
		tag, err := tx.Exec(ctx, `INSERT INTO objectives (id, tenant_id, division_id, year, name, created_by, mission_id)
			VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (id) DO NOTHING`,
			o.id, tenantID, divisionID, year, o.name, admin, seedMissionID)
		if err != nil {
			return "", fmt.Errorf("objective %s: %w", o.name, err)
		}
		nObj += tag.RowsAffected()
		createdAtObjectiveYearStart := time.Date(year, time.January, 1, 0, 0, 0, 0, loc)
		if now := time.Now(); now.Before(createdAtObjectiveYearStart) {
			createdAtObjectiveYearStart = now
		}
		for pos, k := range o.kpis {
			tag, err := tx.Exec(ctx, `INSERT INTO kpis (id, tenant_id, division_id, objective_id, name, unit, baseline, target,
					actual_source, direction, weight, pic_id, created_by, position, frequency, aggregation, definition, tracking_only,
					created_at)
				VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'checkins', $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
				ON CONFLICT (id) DO NOTHING`,
				k.id, tenantID, divisionID, o.id, k.name, k.unit, k.baseline, k.target, k.direction, k.weight, k.picUserID, admin,
				pos, k.freq, k.agg, k.definition, k.tracking, createdAtObjectiveYearStart)
			if err != nil {
				return "", fmt.Errorf("kpi %s: %w", k.name, err)
			}
			backdated, err := tx.Exec(ctx, `UPDATE kpis SET created_at = $3 WHERE tenant_id = $1 AND id = $2 AND created_at > $3`,
				tenantID, k.id, createdAtObjectiveYearStart)
			if err != nil {
				return "", fmt.Errorf("kpi %s created_at: %w", k.name, err)
			}
			nBackdated += backdated.RowsAffected()
			if tag.RowsAffected() == 0 {
				continue
			}
			nKPI++
			f := kpiperiod.Frequency(k.freq)
			completed := kpiperiod.Completed(f, year, today)
			done := completed - min(k.overdueTrailingPeriods, max(1, completed-trendPeriods))
			for i, p := range kpiperiod.Periods(f, year) {
				if i >= done || i >= len(k.values) {
					break
				}
				tag, err := tx.Exec(ctx, `INSERT INTO kpi_checkins (tenant_id, kpi_id, period_start, value, created_by, updated_by)
					VALUES ($1, $2, $3, $4, $5, $5) ON CONFLICT (tenant_id, kpi_id, period_start) DO NOTHING`,
					tenantID, k.id, p.Start, k.values[i], k.picUserID)
				if err != nil {
					return "", fmt.Errorf("check-in %s %s: %w", k.name, p.StartString(), err)
				}
				nCheckin += tag.RowsAffected()
			}
		}
	}
	return "Operations check-in KPIs: " + strconv.FormatInt(nMission, 10) + " mission, " + strconv.FormatInt(nObj, 10) +
		" objectives, " + strconv.FormatInt(nKPI, 10) + " KPIs, " + strconv.FormatInt(nCheckin, 10) + " check-ins added, " +
		strconv.FormatInt(nBackdated, 10) + " KPIs moved to their objective year start", nil
}
