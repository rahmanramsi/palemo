import type { Page } from "@playwright/test";
import { expect, test } from "../lib/journey";
import { pickPeople } from "../lib/people";

const kpiItem = (page: Page, name: string) => {
  const kpis = page.getByRole("region", { name: "KPIs" });
  return kpis.getByRole("row").or(kpis.getByRole("listitem")).filter({ hasText: name });
};

test("J-V0 Menambah KPI dengan PIC lalu PIC mengisi realisasinya", async ({ j, page }) => {
  const objective = j.uid("objective V0");
  const kpi = `${objective} · KPI`;
  const main = page.getByRole("main");
  const coverage = page.getByRole("main").getByText(/^Measured \d+ of \d+ KPIs?/);
  const myKpis = main.getByRole("region", { name: /^KPIs \d{4}$/ });

  await j.login("supervisor");

  await j.step(1, "Buat objective JRN di misi Layanan andal", async () => {
    await expect(page.getByRole("heading", { level: 2, name: "Objectives 2026" })).toBeVisible();
    await page.getByRole("button", { name: "Create objective", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Create objective" });
    await dialog.getByRole("textbox", { name: /Objective name/ }).fill(objective);
    await dialog.getByRole("combobox", { name: /^Mission/ }).click();
    await page.getByRole("option", { name: /Layanan andal/ }).click();
    await dialog.getByRole("button", { name: "Create objective" }).click();
    await expect(page.getByRole("heading", { level: 1, name: objective })).toBeVisible();
  });

  await j.step(2, "Add KPI: definisi, baseline 0, target 100, bulanan, PIC Dev Staff", async () => {
    await page.getByRole("region", { name: "KPIs" }).getByRole("link", { name: "Add KPI" }).first().click();
    await expect(page.getByRole("heading", { level: 1, name: "Add KPI" })).toBeVisible();
    await page.getByRole("textbox", { name: /^KPI name/ }).fill(kpi);
    await page.getByRole("textbox", { name: "Definition" }).fill("Persentase permintaan JRN yang selesai dalam SLA");
    await page.getByRole("textbox", { name: "Unit" }).fill("%");
    await page.getByRole("textbox", { name: "Starting value" }).fill("0");
    await page.getByRole("textbox", { name: "Target" }).fill("100");
    await expect(page.getByRole("combobox", { name: /^Frequency/ })).toHaveText(/Monthly/);
    await pickPeople(j, main, "Person in charge", ["Dev Staff"]);
    await expect(main.getByRole("button", { name: "Remove Dev Staff", exact: true })).toBeVisible();
    await main.getByRole("button", { name: "Add KPI", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: objective })).toBeVisible();
  });

  await j.step(3, "Muat ulang: KPI tampil dengan target, \"Measured 0 of 1\" tampil; Detail KPI menampilkan PIC", async () => {
    await j.reload();
    const row = kpiItem(page, kpi);
    await expect(row).toContainText(/100/);
    await expect(coverage).toHaveText(/^Measured 0 of 1 KPI/);
    await row.getByRole("link", { name: kpi, exact: true }).click();
    await expect(main.getByRole("heading", { level: 1, name: kpi })).toBeVisible();
    await expect(main.getByRole("term").filter({ hasText: /^Person in charge$/ }).locator("xpath=following-sibling::*[1]")).toContainText("Dev Staff");
    await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: objective }).click();
    await expect(main.getByRole("heading", { level: 1, name: objective })).toBeVisible();
  });

  await j.step(4, "Supervisor keluar", async () => {
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  });

  await j.login("staff", { as: "PIC KPI (Staff)" });

  await j.step(5, "My KPIs: KPI baru tampil dengan \"Not measured yet\"", async () => {
    await j.nav("My KPIs");
    await expect(main.getByRole("heading", { level: 1, name: "My KPIs" })).toBeVisible();
    await expect(myKpis).toBeVisible();
    const item = myKpis.getByRole("listitem").filter({ has: page.getByRole("link", { name: kpi, exact: true }) });
    await showMoreUntilVisible(page, item);
    await expect(item).toBeVisible();
    await expect(item.getByText("Not measured yet").first()).toBeVisible();
  });

  await j.step(6, "Record actual periode berjalan: nilai 60, simpan", async () => {
    await myKpis.getByRole("button", { name: `Record actual for ${kpi}` }).click();
    const dialog = page.getByRole("dialog", { name: "Record actual" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("textbox", { name: /^Value/ }).fill("60");
    await dialog.getByRole("button", { name: "Save actual" }).click();
    await expect(dialog).toBeHidden();
    await j.reload();
    const item = myKpis.getByRole("listitem").filter({ has: page.getByRole("link", { name: kpi, exact: true }) });
    await showMoreUntilVisible(page, item);
    await expect(item.getByText("Not measured yet")).toHaveCount(0);
    await expect(item).toContainText("60");
  });

  await j.step(7, "Staff keluar", async () => {
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  });

  await j.login("supervisor");

  await j.step(8, "Supervisor membuka objective lagi: capaian terhitung dan \"Measured\" hilang karena semua KPI terukur", async () => {
    await page.getByRole("link", { name: objective, exact: true }).first().click();
    await expect(page.getByRole("heading", { level: 1, name: objective })).toBeVisible();
    await expect(page.getByRole("progressbar", { name: "Achievement", exact: true })).toHaveAttribute("aria-valuetext", /\d+%/);
    await expect(coverage).toHaveCount(0);
    await expect(kpiItem(page, kpi)).toContainText("60");
  });
});

async function showMoreUntilVisible(page: Page, target: ReturnType<Page["getByRole"]>) {
  const more = page.getByRole("button", { name: "Load more KPIs" });
  for (let i = 0; i < 10; i++) {
    if (await target.isVisible()) return;
    if (!(await more.isVisible())) return;
    await more.click();
    await page.waitForTimeout(600);
  }
}
