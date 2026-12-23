import type { Locator } from "@playwright/test";
import { closeShellDrawer, escapeRe } from "../lib/division";
import { expect, test, type Journey } from "../lib/journey";
import { expectActiveNav, shellRoot } from "../lib/shell";
import { decisionSection } from "../lib/supervisor-reviews";

const SUPERVISOR_EMAIL = "w2sup-coordsmoke-1796962515@palemo.test";

async function recentlyOpened(j: Journey): Promise<Locator> {
  const root = await shellRoot(j);
  await root.getByRole("button", { name: /account menu for / }).click();
  const group = j.page.getByRole("group", { name: "Recently opened" });
  await expect(group).toBeVisible();
  return group;
}

test("J-N1 Kembali ke KPI yang sedang diisi lewat Recently opened setelah memeriksa antrean review", { tag: "@mobile" }, async ({ j, page }) => {
  const objective = `${j.uid("objective N1")} ${j.project}`;
  const kpi = `${objective} · KPI`;
  const main = page.getByRole("main");
  const value = String(40 + (Math.floor(Date.now() / 1000) % 50));
  let review = "";
  let period = "";

  await j.login("supervisor", { as: "Supervisor (W2 Smoke Sup)", email: SUPERVISOR_EMAIL });

  await j.step(1, "Divisi saya: buat objective JRN dengan satu KPI, buka Detail KPI", async () => {
    await j.nav("My division");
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
    await expectActiveNav(j, "My division");
  });

  await j.step(2, "Buka Review queue dari navigasi dan buka task teratas untuk diperiksa", async () => {
    await j.nav("Review queue");
    await expect(page.getByRole("heading", { level: 1, name: "Review queue" })).toBeVisible();
    const link = main.getByRole("table", { name: "Waiting reviews" }).or(main.getByRole("list", { name: "Waiting reviews" }))
      .getByRole("link").first();
    review = ((await link.textContent()) ?? "").trim();
    await link.click();
    await expect(main.getByRole("heading", { level: 1, name: review })).toBeVisible();
    await expect(decisionSection(page)).toBeVisible();
  });

  await j.step(3, "Kembali ke KPI lewat menu akun di rail › Recently opened: Detail KPI yang sama, nav My division aktif", async () => {
    const recent = await recentlyOpened(j);
    expect(await recent.getByRole("menuitem").count()).toBeLessThanOrEqual(6);
    await recent.getByRole("menuitem", { name: kpi, exact: true }).click();
    await expect(main.getByRole("heading", { level: 1, name: kpi })).toBeVisible();
    await expectActiveNav(j, "My division");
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

  await j.step(5, "Muat ulang: realisasi tampil di tabel periode; Recently opened memuat task yang tadi diperiksa, tanpa KPI yang sedang dibuka", async () => {
    await j.reload();
    await expect(main.getByRole("heading", { level: 1, name: kpi })).toBeVisible();
    const periods = main.getByRole("region", { name: "Periods" });
    const row = periods.getByRole("row").filter({ has: page.getByRole("rowheader", { name: new RegExp(`^${period}\\b`) }) })
      .or(periods.getByRole("listitem").filter({ hasText: new RegExp(`^${period}`) }));
    await expect(row.first()).toContainText(value);
    const recent = await recentlyOpened(j);
    await expect(recent.getByRole("menuitem", { name: new RegExp(escapeRe(review)) }).first()).toBeVisible();
    await expect(recent.getByRole("menuitem", { name: kpi, exact: true })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(recent).toBeHidden();
    await closeShellDrawer(j);
  });
});
