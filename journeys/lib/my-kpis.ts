import type { Locator, Page } from "@playwright/test";
import { expect, type Journey } from "./journey";

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export async function openMyKpis(j: Journey) {
  await j.nav("My KPIs");
  await expect(j.page.getByRole("main").getByRole("heading", { level: 1, name: "My KPIs" })).toBeVisible();
}

function kpiRowName(kpi: string): RegExp {
  return new RegExp(`^${escaped(kpi)}(\\s|$)`);
}

export function kpiRow(page: Page, kpi: string): Locator {
  return page.getByRole("main").getByRole("region", { name: "My KPIs", exact: true }).getByRole("link", { name: kpiRowName(kpi) }).first();
}

export function kpiReader(page: Page): Locator {
  return page.getByRole("main").getByRole("region", { name: "KPI", exact: true });
}

export async function openKpi(page: Page, kpi: string): Promise<Locator> {
  await kpiRow(page, kpi).click();
  const reader = kpiReader(page);
  await expect(reader.getByRole("heading", { level: 2, name: kpi, exact: true })).toBeVisible();
  return reader;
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

export async function openEntry(page: Page, kpi: string): Promise<{ input: Locator; row: Locator; period: string }> {
  const main = page.getByRole("main");
  const oldest = main.getByRole("textbox", { name: new RegExp(`^Actual for .+, ${escaped(kpi)}$`) }).first();
  const early = main.getByRole("button", { name: new RegExp(`^Fill in .+, ${escaped(kpi)}$`) });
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
