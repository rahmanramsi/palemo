import { completedMonths } from "../lib/calendar";
import { expect, test } from "../lib/journey";
import type { Locator } from "@playwright/test";
import { openDetailInfo } from "../lib/detail";
import { cellUnder, definitionOf } from "../lib/facts";
import { expectHighestScoreFirst, openDivisionPerformance, readDivisionRows, type DivisionRow } from "../lib/overview";
import { closeNav, mainNav, shellRoot } from "../lib/shell";
import { closePanel, expectPanel, goalItems, goalKpiRow, loadAllGoals, openPanelPage, startInDivision } from "../lib/division";

const DIVISION = "Operations";

type Trend = {
  verdict: "Better" | "Worse" | "Change" | "Unchanged";
  delta: number;
  previousPeriod: string;
  previousValue: number;
  lastPeriod: string;
  lastValue: number;
};

type Actual = { period: string; value: number };

const TREND_LABEL = /^(Better|Worse|Change|Unchanged): (.+?) from (.+) \((.+?)\) to (.+) \((.+?)\)$/;

function numberIn(text: string): number {
  const m = text.replace(/−/g, "-").replace(/,/g, "").match(/[+-]?\d+(\.\d+)?/);
  if (!m) throw new Error(`Angka tidak ditemukan: "${text}"`);
  return Number(m[0]);
}

function parseTrend(label: string): Trend {
  const m = label.match(TREND_LABEL);
  if (!m) throw new Error(`Label tren tidak dikenali: "${label}"`);
  return {
    verdict: m[1] as Trend["verdict"],
    delta: numberIn(m[2]!),
    previousPeriod: m[3]!,
    previousValue: numberIn(m[4]!),
    lastPeriod: m[5]!,
    lastValue: numberIn(m[6]!),
  };
}

test("J-M1 Membandingkan divisi dan menelusuri KPI yang belum diisi", { tag: "@mobile" }, async ({ j, page }) => {
  test.skip(completedMonths().length < 3, "KPI bertren yang belum diisi butuh tiga bulan selesai di tahun ini");
  await j.login("manager");
  await startInDivision(j, "Operations");
  const main = page.getByRole("main");
  const year = new Date().getFullYear();
  let operations: DivisionRow | undefined;
  let waiting = 0;
  let kpi = "";

  await j.step(1, "Performance: bandingkan nilai akhir setiap divisi di tabel Divisions", async () => {
    await expect(main.getByRole("heading", { level: 1, name: "Performance" })).toBeVisible();
    await main.getByRole("button", { name: "How to read" }).click();
    await expect(page.getByRole("dialog", { name: "How to read" }).getByText("Highest final score first")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(async () => {
      const rows = await readDivisionRows(j, page, year);
      expectHighestScoreFirst(rows);
      operations = rows.find((r) => r.name === DIVISION);
      expect(operations, `${DIVISION} ada di tabel`).toBeDefined();
    }).toPass({ timeout: 30_000 });
  });

  await j.step(2, `Buka ${DIVISION} › Open page: capaian KPI sama dengan baris tabel, dan ada KPI yang belum diisi`, async () => {
    await openDivisionPerformance(page, DIVISION, year);
    await expect(definitionOf(main, "KPI achievement")).toContainText(operations!.achievement);
    waiting = Number(((await waitingButton().textContent()) ?? "").trim());
    expect(waiting, "ada KPI yang belum diisi").toBeGreaterThan(0);
  });

  await j.step(3, `"KPIs needing actuals" › View all: jumlah baris daftar sama dengan angkanya`, async () => {
    await waitingButton().click();
    await page.getByRole("menuitem", { name: "View all" }).click();
    await expect(main.getByRole("heading", { level: 1, name: "Goals" })).toBeVisible();
    await expect(main.getByRole("combobox", { name: "Division" }).first()).toHaveValue(DIVISION);
    await expect(main.getByRole("button", { name: "Filter, 1 active", exact: true })).toBeVisible();
    await loadAllGoals(page);
    const items = kpiItems();
    await expect(items.filter({ hasNotText: /Actual (overdue|due)/ })).toHaveCount(0);
    await expect(items, "jumlah baris daftar = angka di Kinerja divisi").toHaveCount(waiting);
    for (let i = 0; i < waiting && !kpi; i++) {
      const link = items.nth(i).getByRole("link", { name: /^KPI: / });
      const name = ((await link.textContent()) ?? "").replace(/^KPI: /, "").trim();
      await link.click();
      const panel = await expectPanel(page, name);
      await expect(panel.getByRole("region", { name: "Details" })).toBeVisible();
      if (await panel.getByRole("button", { name: TREND_LABEL }).count()) kpi = name;
      await closePanel(page);
    }
    expect(kpi, "ada KPI yang belum diisi dengan minimal dua realisasi (bertren)").not.toBe("");
    await expect(goalKpiRow(page, kpi).first()).toBeVisible();
    await expectPerformanceActive();
  });

  await j.step(4, "Buka KPI pertama yang bertren › Open page: realisasi belum diisi, realisasi terakhir dan tren sesuai tabel Periods", async () => {
    await goalKpiRow(page, kpi).first().click();
    await openPanelPage(page, kpi);
    await expectKpiCause();
  });

  await j.step(5, "Muat ulang: halaman KPI sama dan Performance tetap aktif di ruang Strategy", async () => {
    await j.reload();
    await expectKpiCause();
    await expectPerformanceActive();
  });

  function waitingButton(): Locator {
    return main.getByRole("button", { name: /^KPIs needing actuals, \d+$/ });
  }

  function kpiItems(): Locator {
    return goalItems(page).filter({ has: page.getByRole("link", { name: /^KPI: / }) });
  }

  async function readActuals(): Promise<Actual[]> {
    const showAll = main.getByRole("button", { name: /^Show all periods/ });
    if (await showAll.isVisible()) await showAll.click();
    const table = main.getByRole("table", { name: "Periods", exact: true });
    const periods = j.isMobile
      ? main.getByRole("list", { name: "Periods", exact: true }).getByRole("listitem")
      : table.getByRole("rowgroup").nth(1).getByRole("row").filter({ has: page.getByRole("rowheader") });
    await expect(periods.first()).toBeVisible();
    const out: Actual[] = [];
    for (let i = 0, n = await periods.count(); i < n; i++) {
      const row = periods.nth(i);
      const period = ((await (j.isMobile ? row.locator("span.font-medium").first() : row.getByRole("rowheader")).textContent()) ?? "").trim();
      const actualCell = j.isMobile
        ? row.getByRole("term").filter({ hasText: /^Actual$/ }).locator("xpath=following-sibling::*[1]")
        : await cellUnder(table, row, "Actual");
      const shown = ((await actualCell.textContent()) ?? "").trim();
      if (shown.startsWith("–")) continue;
      const valueSpan = actualCell.locator(".font-numeric").first();
      const exact = await valueSpan.getAttribute("title");
      out.push({ period, value: numberIn(exact && exact.endsWith("%") ? exact : ((await valueSpan.textContent()) ?? "")) });
    }
    return out;
  }

  async function expectKpiCause() {
    await expect(main.getByRole("heading", { level: 1, name: kpi })).toBeVisible();
    await expect(main.getByText(/^Actual (overdue|due)$/).first()).toBeVisible();
    await openDetailInfo(main);
    const direction = ((await definition("Direction").textContent()) ?? "").trim();
    expect(direction).toMatch(/^(Higher|Lower) is better$/);
    const last = definition("Last actual");
    const trendButton = last.getByRole("button", { name: TREND_LABEL });
    await expect(trendButton).toBeVisible();
    const trend = parseTrend((await trendButton.getAttribute("aria-label")) ?? "");
    const actuals = await readActuals();
    expect(actuals.length, "tabel Periods berisi minimal dua realisasi").toBeGreaterThanOrEqual(2);
    const [prev, latest] = actuals.slice(-2) as [Actual, Actual];
    await expect(last, "Last actual = periode terisi terakhir di tabel").toContainText(latest.period);
    expect(trend.lastPeriod, "tren: periode terakhir").toBe(latest.period);
    expect(trend.lastValue, "tren: nilai terakhir").toBe(latest.value);
    expect(trend.previousPeriod, "tren: periode sebelumnya").toBe(prev.period);
    expect(trend.previousValue, "tren: nilai sebelumnya").toBe(prev.value);
    const delta = Math.round((latest.value - prev.value) * 100) / 100;
    expect(trend.delta, "tren: selisih = terakhir − sebelumnya").toBeCloseTo(delta, 2);
    const rising = delta > 0;
    const improving = direction.startsWith("Higher") ? rising : !rising;
    expect(trend.verdict, `tren: arah (${direction})`).toBe(delta === 0 ? "Unchanged" : improving ? "Better" : "Worse");
  }

  function definition(term: string): Locator {
    return main.getByRole("term").filter({ hasText: new RegExp(`^${term}$`) }).locator("xpath=following-sibling::*[1]");
  }

  async function expectPerformanceActive() {
    const root = await shellRoot(j);
    const active = mainNav(root).locator('a[aria-current="page"]').filter({ visible: true });
    await expect(active.filter({ hasText: /^Performance$/ }).first(), "menu tetap di Performance").toBeVisible();
    await expect(active, "tepat satu item menu yang menandai halaman ini").toHaveCount(1);
    await closeNav(page);
  }
});
