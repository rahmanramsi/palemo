import type { Locator, Page } from "@playwright/test";
import { closePanel, expectPanel, goalTab, sidePanel } from "./division";
import { cellUnder } from "./facts";
import { expect, isPhone, type Journey } from "./journey";

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export async function openMyKpis(j: Journey) {
  await j.nav("My KPIs");
  await expectMyKpis(j.page);
}

export async function expectMyKpis(page: Page) {
  await expect(page.getByRole("main").getByRole("heading", { level: 1, name: "Goals" })).toBeVisible();
  await expect(goalTab(page, "My KPIs")).toHaveAttribute("aria-selected", "true");
}

function kpiRowName(kpi: string): RegExp {
  return new RegExp(`^${escaped(kpi)}(\\s|$)`);
}

export function kpiRow(page: Page, kpi: string): Locator {
  return page.getByRole("main").locator("[data-row-link]").and(page.getByRole("link", { name: kpiRowName(kpi) })).first();
}

export function kpiPanel(page: Page): Locator {
  return sidePanel(page);
}

export async function openKpi(page: Page, kpi: string): Promise<Locator> {
  await kpiRow(page, kpi).click();
  return expectPanel(page, kpi);
}

export async function periodFact(scope: Locator, period: string, label: string): Promise<Locator> {
  const periods = scope.getByRole("region", { name: "Periods" });
  const table = periods.getByRole("table", { name: "Periods" });
  const list = periods.getByRole("list", { name: "Periods" });
  await expect(table.or(list).first()).toBeVisible();
  if (await table.isVisible()) {
    const row = table.getByRole("row").filter({ has: scope.page().getByRole("rowheader", { name: new RegExp(`^${escaped(period)}\\b`) }) });
    return cellUnder(table, row, label);
  }
  return list
    .getByRole("listitem")
    .filter({ hasText: new RegExp(`^${escaped(period)}`) })
    .getByRole("term")
    .filter({ hasText: new RegExp(`^${escaped(label)}$`) })
    .locator("xpath=following-sibling::*[1]");
}

export function toFillIn(page: Page): Locator {
  return page.getByRole("main").getByRole("region", { name: /^To fill in\b/ });
}

export function otherKpis(page: Page): Locator {
  return page.getByRole("main").getByRole("region", { name: /^Other KPIs\b/ });
}

export function otherKpi(page: Page, kpi: string): Locator {
  return otherKpis(page)
    .getByRole("listitem")
    .filter({ has: page.getByRole("link", { name: kpiRowName(kpi) }) });
}

export function entryInput(page: Page, kpi: string, period: string): Locator {
  return page.getByRole("main").getByRole("textbox", { name: `Actual for ${period}, ${kpi}`, exact: true });
}

export function noteAndEvidence(page: Page, kpi: string, period: string): Locator {
  return page.getByRole("main").getByRole("button", { name: `Note and evidence for ${kpi}, ${period}` });
}

function entryControls(page: Page, kpi: string) {
  const main = page.getByRole("main");
  return {
    oldest: main.getByRole("textbox", { name: new RegExp(`^Actual for .+, ${escaped(kpi)}$`) }).first(),
    early: main.getByRole("button", { name: new RegExp(`^Fill in .+, ${escaped(kpi)}$`) }),
  };
}

export async function ensureActualToFill(page: Page, kpi: string): Promise<void> {
  await expect(kpiRow(page, kpi)).toBeVisible();
  const { oldest, early } = entryControls(page, kpi);
  if ((await oldest.or(early).count()) > 0) return;
  const panel = await openKpi(page, kpi);
  await panel.getByRole("button", { name: /^Edit actual for / }).last().click();
  const dialog = page.getByRole("dialog").filter({ has: page.getByRole("textbox", { name: /^Value/ }) });
  await dialog.getByRole("button", { name: "Delete actual" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete actual" }).click();
  await expect(page.getByRole("dialog"), "hanya panel KPI yang masih terbuka").toHaveCount(isPhone(page) ? 1 : 0);
  await closePanel(page);
}

export async function openEntry(page: Page, kpi: string): Promise<{ input: Locator; row: Locator; period: string }> {
  const main = page.getByRole("main");
  const { oldest, early } = entryControls(page, kpi);
  await expect(oldest.or(early).first()).toBeVisible();
  if (!(await oldest.isVisible())) await early.click();
  await expect(oldest).toBeVisible();
  const name = (await oldest.getAttribute("aria-label")) ?? "";
  const period = name.slice("Actual for ".length, -`, ${kpi}`.length);
  expect(period).toMatch(/^[A-Z][a-z]{2} \d{4}$/);
  const input = entryInput(page, kpi, period);
  const row = main.locator("[data-entry-anchor]").filter({ has: page.getByRole("textbox", { name, exact: true }) });
  return { input, row, period };
}

export async function saveEntries(page: Page, count: number) {
  const actuals = count === 1 ? "1 actual" : `${count} actuals`;
  await page.getByRole("main").getByRole("button", { name: "Save", exact: true }).click();
  await expect(
    page.getByRole("region", { name: "Notifications" }).getByText(`${actuals} saved`, { exact: true }).first(),
  ).toBeVisible({ timeout: 20_000 });
}
