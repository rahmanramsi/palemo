package main

// Check-in KPIs of the Operations division (JR-2, web round thr_abex47c8tr):
// one objective of the current year and one of the next, under a seeded
// mission, with check-in KPIs whose PIC is staff@ or supervisor@palemo.test:
//
//   - current year: a rising monthly KPI and a falling quarterly KPI with
//     every completed period checked in; a monthly KPI with every completed
//     period checked in, so it becomes due in the last 7 days of the current
//     period (R4); a monthly KPI whose last two completed periods have no
//     check-in (overdue, R5); a tracking-only monitoring KPI (R3);
//   - next year: the same kinds without history (future periods take no
//     check-ins).
//
// Fixed ids + ON CONFLICT DO NOTHING: re-running adds nothing and never
// overwrites edits made through the app. Check-ins are written for completed
// periods only (relative to "today" in the tenant time zone at the first
// run): seeded in January the current-year objective has no history yet, and
// in the first 7 days of a month only one of the two empty periods is
// overdue (End + 7 rule). Objective years are fixed at the first run.
// Monitoring KPIs store weight 100 (ignored, as createKpi stores it).
// Business Development is never touched. Like the rest of devseed this
// is fixture data written as the owner role, without audit events.

import (
	"context"
	"fmt"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/kpiperiod"
)

const seedMissionID = "0193f0d2-7a3c-7000-8000-00000000d301"

type seedKPI struct {
	id, name, unit, freq, agg, direction string
	baseline, target                     *float64
	weight                               int
	pic                                  string // user id
	tracking                             bool
	definition                           string
	values                               []float64 // per period from the first; only completed periods are written
	skipLast                             int       // leave the last n completed periods empty (overdue)
}

type seedObjective struct {
	id, name string
	yearOff  int // 0 = current year, 1 = next year
	kpis     []seedKPI
}

func f64(v float64) *float64 { return &v }

func checkinObjectives() []seedObjective {
	staff, sup := users[3].id, users[2].id
	return []seedObjective{
		{id: "0193f0d2-7a3c-7000-8000-00000000d311", name: "Menjaga layanan operasional tepat waktu", yearOff: 0, kpis: []seedKPI{
			{id: "0193f0d2-7a3c-7000-8000-00000000d321", name: "Tiket selesai tepat waktu", unit: "%", freq: "monthly", agg: "average",
				direction: "higher_is_better", baseline: f64(70), target: f64(95), weight: 40, pic: staff,
				definition: "Tiket selesai dalam SLA ÷ semua tiket bulan itu × 100.",
				values:     []float64{72, 74, 75, 78, 80, 81, 83, 85, 86, 88, 90, 91}},
			{id: "0193f0d2-7a3c-7000-8000-00000000d322", name: "Skor kepuasan pelanggan", unit: "skor", freq: "quarterly", agg: "average",
				direction: "higher_is_better", baseline: f64(3), target: f64(4.5), weight: 30, pic: sup,
				definition: "Rata-rata skor survei pelanggan (1–5) per kuartal.",
				values:     []float64{4.2, 4.0, 3.7, 3.6}},
			{id: "0193f0d2-7a3c-7000-8000-00000000d323", name: "Inspeksi keselamatan dilakukan", unit: "inspeksi", freq: "monthly", agg: "sum",
				direction: "higher_is_better", baseline: f64(0), target: f64(120), weight: 15, pic: staff,
				definition: "Jumlah inspeksi keselamatan lapangan yang tercatat.",
				values:     []float64{9, 10, 11, 10, 9, 10, 11, 10, 9, 10, 11, 10}},
			{id: "0193f0d2-7a3c-7000-8000-00000000d324", name: "Laporan audit internal selesai", unit: "laporan", freq: "monthly", agg: "sum",
				direction: "higher_is_better", baseline: f64(0), target: f64(24), weight: 15, pic: sup,
				definition: "Laporan audit internal yang sudah disetujui.",
				values:     []float64{2, 2, 1, 2, 3, 2, 2, 1, 2, 2, 2, 2}, skipLast: 2},
			{id: "0193f0d2-7a3c-7000-8000-00000000d325", name: "Volume permintaan layanan", unit: "permintaan", freq: "monthly", agg: "sum",
				direction: "higher_is_better", weight: 100, pic: staff, tracking: true,
				definition: "Jumlah permintaan layanan masuk (dipantau, tanpa target).",
				values:     []float64{310, 295, 340, 362, 330, 318, 401, 377, 352, 365, 390, 410}},
		}},
		{id: "0193f0d2-7a3c-7000-8000-00000000d312", name: "Meningkatkan keandalan layanan operasional", yearOff: 1, kpis: []seedKPI{
			{id: "0193f0d2-7a3c-7000-8000-00000000d331", name: "Tiket selesai tepat waktu", unit: "%", freq: "monthly", agg: "average",
				direction: "higher_is_better", baseline: f64(85), target: f64(97), weight: 60, pic: staff,
				definition: "Tiket selesai dalam SLA ÷ semua tiket bulan itu × 100."},
			{id: "0193f0d2-7a3c-7000-8000-00000000d332", name: "Skor kepuasan pelanggan", unit: "skor", freq: "quarterly", agg: "average",
				direction: "higher_is_better", baseline: f64(3.8), target: f64(4.6), weight: 40, pic: sup,
				definition: "Rata-rata skor survei pelanggan (1–5) per kuartal."},
			{id: "0193f0d2-7a3c-7000-8000-00000000d333", name: "Volume permintaan layanan", unit: "permintaan", freq: "monthly", agg: "sum",
				direction: "higher_is_better", weight: 100, pic: staff, tracking: true,
				definition: "Jumlah permintaan layanan masuk (dipantau, tanpa target)."},
		}},
	}
}

// seedCheckins writes the Operations check-in fixture in tx (tenant already
// set). It reports what it inserted.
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
	var nObj, nKPI, nCheckin int64
	nMission := tag.RowsAffected()
	for _, o := range checkinObjectives() {
		year := today.Year() + o.yearOff
		tag, err := tx.Exec(ctx, `INSERT INTO objectives (id, tenant_id, division_id, year, name, created_by, mission_id)
			VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (id) DO NOTHING`,
			o.id, tenantID, divisionID, year, o.name, admin, seedMissionID)
		if err != nil {
			return "", fmt.Errorf("objective %s: %w", o.name, err)
		}
		nObj += tag.RowsAffected()
		for pos, k := range o.kpis {
			tag, err := tx.Exec(ctx, `INSERT INTO kpis (id, tenant_id, division_id, objective_id, name, unit, baseline, target,
					actual_source, direction, weight, pic_id, created_by, position, frequency, aggregation, definition, tracking_only)
				VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'checkins', $9, $10, $11, $12, $13, $14, $15, $16, $17)
				ON CONFLICT (id) DO NOTHING`,
				k.id, tenantID, divisionID, o.id, k.name, k.unit, k.baseline, k.target, k.direction, k.weight, k.pic, admin,
				pos, k.freq, k.agg, k.definition, k.tracking)
			if err != nil {
				return "", fmt.Errorf("kpi %s: %w", k.name, err)
			}
			if tag.RowsAffected() == 0 {
				continue // already seeded: never add or change its check-ins
			}
			nKPI++
			f := kpiperiod.Frequency(k.freq)
			done := kpiperiod.Completed(f, year, today) - k.skipLast
			for i, p := range kpiperiod.Periods(f, year) {
				if i >= done || i >= len(k.values) {
					break
				}
				tag, err := tx.Exec(ctx, `INSERT INTO kpi_checkins (tenant_id, kpi_id, period_start, value, created_by, updated_by)
					VALUES ($1, $2, $3, $4, $5, $5) ON CONFLICT (tenant_id, kpi_id, period_start) DO NOTHING`,
					tenantID, k.id, p.Start, k.values[i], k.pic)
				if err != nil {
					return "", fmt.Errorf("check-in %s %s: %w", k.name, p.StartString(), err)
				}
				nCheckin += tag.RowsAffected()
			}
		}
	}
	return "Operations check-in KPIs: " + strconv.FormatInt(nMission, 10) + " mission, " + strconv.FormatInt(nObj, 10) +
		" objectives, " + strconv.FormatInt(nKPI, 10) + " KPIs, " + strconv.FormatInt(nCheckin, 10) + " check-ins added", nil
}
