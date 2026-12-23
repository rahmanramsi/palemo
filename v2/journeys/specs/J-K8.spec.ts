import type { Locator, Page } from "@playwright/test";
import { cellUnder } from "../lib/facts";
import { expect, test, openActivity, closeActivity } from "../lib/journey";
import { pickPeople } from "../lib/people";

test("J-K8 PIC memperbaiki realisasi KPI yang salah diisi", async ({ j, page }) => {
  const objective = j.uid("objective K8");
  const kpi = `${objective} · KPI`;
  const wrongValue = "60";
  const correctValue = "85";
  const main = page.getByRole("main");
  const myKpis = main.getByRole("region", { name: /^KPIs \d{4}$/ });
  const myKpiItem = myKpis.getByRole("listitem").filter({ has: page.getByRole("link", { name: kpi, exact: true }) });
  let period = "";

  await j.login("supervisor");

  await j.step(1, "Supervisor membuat objective JRN dan KPI bulanan dengan PIC Dev Staff", async () => {
    await expect(page.getByRole("heading", { level: 2, name: "Objectives 2026" })).toBeVisible();
    await page.getByRole("button", { name: "Create objective", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Create objective" });
    await dialog.getByRole("textbox", { name: /Objective name/ }).fill(objective);
    await dialog.getByRole("combobox", { name: /^Mission/ }).click();
    await page.getByRole("option", { name: /Layanan andal/ }).click();
    await dialog.getByRole("button", { name: "Create objective" }).click();
    await expect(page.getByRole("heading", { level: 1, name: objective })).toBeVisible();
    await page.getByRole("region", { name: "KPIs" }).getByRole("link", { name: "Add KPI" }).first().click();
    await expect(page.getByRole("heading", { level: 1, name: "Add KPI" })).toBeVisible();
    await page.getByRole("textbox", { name: /^KPI name/ }).fill(kpi);
    await page.getByRole("textbox", { name: "Unit" }).fill("%");
    await page.getByRole("textbox", { name: "Starting value" }).fill("0");
    await page.getByRole("textbox", { name: "Target" }).fill("100");
    await pickPeople(j, main, "Person in charge", ["Dev Staff"]);
    await main.getByRole("button", { name: "Add KPI", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: objective })).toBeVisible();
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  });

  await j.login("staff", { as: "PIC KPI (Staff)" });

  await j.step(2, `My KPIs: Record actual periode berjalan, salah ketik ${wrongValue}`, async () => {
    await j.nav("My KPIs");
    await expect(main.getByRole("heading", { level: 1, name: "My KPIs" })).toBeVisible();
    await showMoreKpisUntilVisible(page, myKpiItem);
    await myKpis.getByRole("button", { name: `Record actual for ${kpi}` }).click();
    const dialog = page.getByRole("dialog", { name: "Record actual" });
    period = (await dialog.getByRole("combobox", { name: "Period" }).innerText()).trim();
    expect(period).toMatch(/^[A-Z][a-z]{2} \d{4}$/);
    await dialog.getByRole("textbox", { name: /^Value/ }).fill(wrongValue);
    await dialog.getByRole("button", { name: "Save actual" }).click();
    await expect(dialog).toBeHidden();
    await expect(myKpiItem).toContainText(`${wrongValue}%`);
  });

  await j.step(3, "Buka Detail KPI dari My KPIs", async () => {
    await myKpiItem.getByRole("link", { name: kpi, exact: true }).click();
    await expect(main.getByRole("heading", { level: 1, name: kpi })).toBeVisible();
    await expect(await periodActual(page, j.isMobile, period)).toContainText(`${wrongValue}%`);
  });

  await j.step(4, `Periods: Edit actual periode itu, ganti menjadi ${correctValue}, simpan`, async () => {
    await main.getByRole("button", { name: `Edit actual for ${period}` }).click();
    const dialog = page.getByRole("dialog", { name: "Edit actual" });
    const value = dialog.getByRole("textbox", { name: /^Value/ });
    await expect(value).toHaveValue(wrongValue);
    await value.fill(correctValue);
    await dialog.getByRole("textbox", { name: "Note" }).fill("JRN koreksi salah ketik");
    await dialog.getByRole("button", { name: "Save actual" }).click();
    await expect(dialog).toBeHidden();
    await expect(await periodActual(page, j.isMobile, period)).toContainText(`${correctValue}%`);
  });

  await j.step(5, "Muat ulang: nilai terkoreksi tetap; Activity mencatat perubahan", async () => {
    await j.reload();
    await expect(main.getByRole("heading", { level: 1, name: kpi })).toBeVisible();
    await expect(await periodActual(page, j.isMobile, period)).toContainText(`${correctValue}%`);
    const activity = await openActivity(page);
    const change = activity.getByRole("listitem").filter({ hasText: "Actual changed" }).first();
    await expect(change).toBeVisible();
    await expect(change).toContainText("Dev Staff");
    await expect(change).toContainText(`${period}`);
    await expect(change).toContainText(`${wrongValue} → ${correctValue}`);
    await closeActivity(page);
  });
});

async function periodActual(page: Page, isMobile: boolean, period: string): Promise<Locator> {
  const periods = page.getByRole("main").getByRole("region", { name: "Periods" });
  if (isMobile) {
    const item = periods.getByRole("list", { name: "Periods" }).getByRole("listitem").filter({ hasText: new RegExp(`^${period}`) });
    return item.getByRole("term").filter({ hasText: /^Actual$/ }).locator("xpath=following-sibling::*[1]");
  }
  const table = periods.getByRole("table", { name: "Periods" });
  const row = table.getByRole("row").filter({
    has: page.getByRole("rowheader", { name: new RegExp(`^${period}\\b`) }),
  });
  return cellUnder(table, row, "Actual");
}

async function showMoreKpisUntilVisible(page: Page, target: Locator) {
  const more = page.getByRole("button", { name: "Load more KPIs" });
  for (let i = 0; i < 10; i++) {
    if (await target.isVisible()) return;
    if (!(await more.isVisible())) return;
    await more.click();
    await page.waitForTimeout(600);
  }
  await expect(target).toBeVisible();
}
