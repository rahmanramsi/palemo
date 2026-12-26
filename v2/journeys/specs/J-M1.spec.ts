import { expect, test } from "../lib/journey";
import type { Locator } from "@playwright/test";
import { openDetailInfo } from "../lib/detail";
import { cellUnder } from "../lib/facts";
import { divisionsRegion, expectHighestScoreFirst, readDivisionRows, type DivisionRow } from "../lib/overview";
import { navDrawer, shellRoot } from "../lib/shell";
import { startInDivision } from "../lib/division";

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

  await j.step(2, `Buka ${DIVISION}: capaian KPI sama dengan baris tabel, dan ada KPI yang belum diisi`, async () => {
    await divisionsRegion(page, year).getByRole("link", { name: DIVISION, exact: true }).click();
    await expect(main.getByRole("heading", { level: 1, name: `${DIVISION} performance` })).toBeVisible();
    await expect(statTile("KPI achievement")).toContainText(operations!.achievement);
    waiting = Number(((await waitingLink().textContent()) ?? "").trim());
    expect(waiting, "ada KPI yang belum diisi").toBeGreaterThan(0);
  });

  await j.step(3, `"KPIs needing actuals": jumlah baris daftar sama dengan angkanya`, async () => {
    await waitingLink().click();
    await expect(main.getByRole("heading", { level: 1, name: DIVISION })).toBeVisible();
    await expect(main.getByRole("button", { name: "Remove filter Period actual: Needs actual" })).toBeVisible();
    await main.getByRole("combobox", { name: "Rows per page" }).click();
    await page.getByRole("option", { name: "50", exact: true }).click();
    await j.settle(300);
    const items = kpiItems();
    const next = main.getByRole("navigation", { name: "KPI pages" }).getByRole("button", { name: "Next" });
    const previous = main.getByRole("navigation", { name: "KPI pages" }).getByRole("button", { name: "Previous" });
    let rows = 0;
    let pagesForward = 0;
    for (; pagesForward < 20; pagesForward++) {
      await expect(items.first()).toBeVisible();
      await expect(items.filter({ hasNotText: /Actual (overdue|due)/ })).toHaveCount(0);
      rows += await items.count();
      if (!(await next.isEnabled())) break;
      await next.click();
      await j.settle(300);
    }
    expect(rows, "jumlah baris daftar = angka di Kinerja divisi").toBe(waiting);
    for (let i = 0; i < pagesForward; i++) {
      await previous.click();
      await j.settle(300);
    }
    for (let pageNo = 0; pageNo <= pagesForward && !kpi; pageNo++) {
      await expect(items.first()).toBeVisible();
      const withTrend = items.filter({ has: page.getByRole("button", { name: TREND_LABEL }) });
      if (await withTrend.count()) {
        kpi = ((await withTrend.first().getByRole("link").first().textContent()) ?? "").trim();
      } else if (await next.isEnabled()) {
        await next.click();
        await j.settle(300);
      }
    }
    expect(kpi, "ada KPI yang belum diisi dengan minimal dua realisasi (bertren)").not.toBe("");
    await expect(kpiLink()).toBeVisible();
    await expectPerformanceActive();
  });

  await j.step(4, "Buka KPI pertama yang bertren: realisasi belum diisi, realisasi terakhir dan tren sesuai tabel Periods", async () => {
    await kpiLink().click();
    await expectKpiCause();
  });

  await j.step(5, "Muat ulang: Detail KPI sama dan Performance tetap aktif di panel Organization", async () => {
    await j.reload();
    await expectKpiCause();
    await expectPerformanceActive();
  });

  function statTile(label: string): Locator {
    return main.getByText(label, { exact: true }).first().locator("xpath=../..");
  }

  function waitingLink(): Locator {
    return main.getByText(/^KPIs needing actuals\s*\d+$/).getByRole("link");
  }

  function kpiItems(): Locator {
    const coll = main.getByRole(j.isMobile ? "list" : "table", { name: new RegExp(`^KPIs ${year}$`) });
    return j.isMobile ? coll.getByRole("listitem") : coll.getByRole("rowgroup").nth(1).getByRole("row");
  }

  function kpiLink(): Locator {
    return kpiItems().getByRole("link", { name: kpi, exact: true });
  }

  async function readActuals(): Promise<Actual[]> {
    const showAll = main.getByRole("button", { name: /^Show all periods/ });
    if (await showAll.isVisible()) await showAll.click();
    const table = main.getByRole("table", { name: "Periods", exact: true });
    const periods = j.isMobile
      ? main.getByRole("list", { name: "Periods", exact: true }).getByRole("listitem")
      : table.getByRole("rowgroup").nth(1).getByRole("row");
    await expect(periods.first()).toBeVisible();
    const out: Actual[] = [];
    for (let i = 0, n = await periods.count(); i < n; i++) {
      const row = periods.nth(i);
      const period = ((await row.locator("span.font-medium").first().textContent()) ?? "").trim();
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
    const more = main.getByRole("button", { name: "Show details" });
    if (await more.isVisible()) await more.click();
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
    const active = root.getByRole("navigation").locator('a[aria-current="page"]').filter({ visible: true });
    await expect(active.filter({ hasText: /^Performance$/ }).first(), "nav tetap di Performance").toBeVisible();
    await expect(active, "tepat satu item nav aktif").toHaveCount(1);
    if (j.isMobile) {
      await page.keyboard.press("Escape");
      await expect(navDrawer(page)).toBeHidden();
    }
  }
});
