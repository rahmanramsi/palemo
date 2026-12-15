import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../lib/journey";

const SUPERVISOR_EMAIL = "w2sup-coordsmoke-1796962515@palemo.test";

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

async function openPagesList(page: Page, isMobile: boolean): Promise<Locator> {
  if (isMobile) {
    await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "More" }).click();
    const sheet = page.getByRole("dialog", { name: "More" });
    await expect(sheet).toBeVisible();
    return sheet;
  }
  const more = page.getByRole("banner").getByRole("button", { name: /more open pages$/ });
  if (await more.isVisible()) {
    await more.click();
    return page.getByRole("dialog", { name: "Open pages" });
  }
  return page.getByRole("banner").getByRole("navigation", { name: "Open pages" });
}

async function closeOpenPagesList(page: Page) {
  if (await page.getByRole("dialog", { name: /^(Open pages|More)$/ }).count()) await page.keyboard.press("Escape");
}

test("J-N1 Kembali ke KPI yang sedang diisi lewat Open pages setelah memeriksa antrean review", { tag: "@mobile" }, async ({ j, page }) => {
  const objective = `${j.uid("objective N1")} ${j.project}`;
  const kpi = `${objective} · KPI`;
  const main = page.getByRole("main");
  const value = String(40 + (Math.floor(Date.now() / 1000) % 50));
  const activeNav = () => page.getByRole("navigation", { name: "Main" }).locator('a[aria-current="page"]').filter({ visible: true });
  let review = "";
  let period = "";

  await j.login("supervisor", { as: "Supervisor (W2 Smoke Sup)", email: SUPERVISOR_EMAIL });

  await j.step(1, "Divisi saya: buat objective JRN dengan satu KPI, buka Detail KPI", async () => {
    await page.getByRole("button", { name: "Create objective", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Create objective" });
    await dialog.getByRole("textbox", { name: /Objective name/ }).fill(objective);
    await dialog.getByRole("combobox", { name: /^Mission/ }).click();
    await page.getByRole("option", { name: /Layanan andal/ }).click();
    await dialog.getByRole("button", { name: "Create objective" }).click();
    await expect(page.getByRole("heading", { level: 1, name: objective })).toBeVisible();
    await page.getByRole("region", { name: "KPIs" }).getByRole("link", { name: "Add KPI" }).first().click();
    await page.getByRole("textbox", { name: /^KPI name/ }).fill(kpi);
    await page.getByRole("textbox", { name: "Starting value" }).fill("0");
    await page.getByRole("textbox", { name: "Target" }).fill("100");
    await main.getByRole("button", { name: "Add KPI", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: objective })).toBeVisible();
    const kpis = page.getByRole("region", { name: "KPIs" });
    await kpis.getByRole("link", { name: kpi, exact: true }).first().click();
    await expect(main.getByRole("heading", { level: 1, name: kpi })).toBeVisible();
    await expect(activeNav()).toHaveText(/^My division$/);
  });

  await j.step(2, "Buka Review queue dari navigasi dan buka review teratas", async () => {
    await j.nav("Review queue");
    await expect(page.getByRole("heading", { level: 1, name: "Review queue" })).toBeVisible();
    const link = main.getByRole("table", { name: "Waiting reviews" }).or(main.getByRole("list", { name: "Waiting reviews" }))
      .getByRole("link").first();
    review = ((await link.textContent()) ?? "").trim();
    await link.click();
    await expect(main.getByRole("heading", { level: 1, name: review })).toBeVisible();
  });

  await j.step(3, "Kembali ke KPI lewat Open pages: Detail KPI yang sama, nav My division aktif", async () => {
    const list = await openPagesList(page, j.isMobile);
    await list.getByRole("link", { name: kpi, exact: true }).click();
    await closeOpenPagesList(page);
    await expect(main.getByRole("heading", { level: 1, name: kpi })).toBeVisible();
    await expect(activeNav()).toHaveText(/^My division$/);
  });

  await j.step(4, `Record actual: nilai ${value}, simpan`, async () => {
    await main.getByRole("button", { name: /^Record actual/ }).first().click();
    const dialog = page.getByRole("dialog", { name: "Record actual" });
    await expect(dialog).toBeVisible();
    period = (await dialog.getByRole("combobox", { name: "Period" }).innerText()).trim();
    expect(period).toMatch(/^[A-Z][a-z]{2} \d{4}$/);
    await dialog.getByRole("textbox", { name: /^Value/ }).fill(value);
    await dialog.getByRole("button", { name: "Save actual" }).click();
    await expect(dialog).toBeHidden();
  });

  await j.step(5, "Tutup tab review di Open pages", async () => {
    const list = await openPagesList(page, j.isMobile);
    const close = list.getByRole("button", { name: new RegExp(`^Close .*${escapeRe(review)}`) }).first();
    if (!j.isMobile) await list.getByRole("link", { name: new RegExp(escapeRe(review)) }).first().hover().catch(() => undefined);
    await close.click();
    await expect(list.getByRole("link", { name: new RegExp(escapeRe(review)) })).toHaveCount(0);
    await closeOpenPagesList(page);
    await expect(main.getByRole("heading", { level: 1, name: kpi })).toBeVisible();
  });

  await j.step(6, "Muat ulang: realisasi tampil di tabel periode; tab KPI ada, tab review tidak kembali", async () => {
    await j.reload();
    await expect(main.getByRole("heading", { level: 1, name: kpi })).toBeVisible();
    const periods = main.getByRole("region", { name: "Periods" });
    const row = periods.getByRole("row").filter({ has: page.getByRole("rowheader", { name: new RegExp(`^${period}\\b`) }) })
      .or(periods.getByRole("listitem").filter({ hasText: new RegExp(`^${period}`) }));
    await expect(row.first()).toContainText(value);
    const list = await openPagesList(page, j.isMobile);
    await expect(list.getByRole("link", { name: kpi, exact: true })).toHaveCount(1);
    await expect(list.getByRole("link", { name: new RegExp(escapeRe(review)) })).toHaveCount(0);
    await closeOpenPagesList(page);
  });
});
