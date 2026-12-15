import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../lib/journey";

const SUPERVISOR_EMAIL = "w2sup-coordsmoke-1796962515@palemo.test";

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

async function recentlyOpened(page: Page, isMobile: boolean): Promise<Locator> {
  const trigger = isMobile
    ? page.getByRole("banner").getByRole("button", { name: /account menu for / })
    : page.getByRole("button", { name: /Account menu$/ });
  await trigger.click();
  const group = page.getByRole("group", { name: "Recently opened" });
  await expect(group).toBeVisible();
  return group;
}

function openPagesStrip(page: Page): Locator {
  return page.getByRole("banner").getByRole("navigation", { name: "Open pages" });
}

async function setOpenPagesBar(page: Page, j: { account(item: string): Promise<void> }, on: boolean) {
  await j.account("My settings");
  await expect(page.getByRole("heading", { level: 1, name: "My settings" })).toBeVisible();
  const toasts = page.getByRole("region", { name: "Notifications" }).getByRole("button", { name: "Close notification" });
  await expect(async () => {
    if ((await toasts.count()) > 0) await toasts.first().press("Enter");
    await expect(toasts).toHaveCount(0, { timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  const toggle = page.getByRole("checkbox", { name: "Open pages bar" });
  if ((await toggle.isChecked()) !== on) await toggle.click();
  await expect(toggle).toBeChecked({ checked: on });
}

test("J-N1 Kembali ke KPI yang sedang diisi lewat Recently opened setelah memeriksa antrean review", { tag: "@mobile" }, async ({ j, page }) => {
  const objective = `${j.uid("objective N1")} ${j.project}`;
  const kpi = `${objective} · KPI`;
  const main = page.getByRole("main");
  const value = String(40 + (Math.floor(Date.now() / 1000) % 50));
  const activeNav = () => page.getByRole("navigation", { name: "Main" }).locator('a[aria-current="page"]').filter({ visible: true });
  let review = "";
  let period = "";

  await j.login("supervisor", { as: "Supervisor (W2 Smoke Sup)", email: SUPERVISOR_EMAIL });

  await j.step(1, "Divisi saya: buat objective JRN dengan satu KPI, buka Detail KPI", async () => {
    await setOpenPagesBar(page, j, false);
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

  await j.step(3, "Kembali ke KPI lewat menu akun › Recently opened: Detail KPI yang sama, nav My division aktif", async () => {
    await expect(openPagesStrip(page)).toHaveCount(0);
    const recent = await recentlyOpened(page, j.isMobile);
    expect(await recent.getByRole("menuitem").count()).toBeLessThanOrEqual(6);
    await recent.getByRole("menuitem", { name: kpi, exact: true }).click();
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

  await j.step(5, "My settings: nyalakan Open pages bar, kembali ke KPI lewat strip (desktop) atau Recently opened (ponsel), tutup tab review di strip", async () => {
    await setOpenPagesBar(page, j, true);
    if (j.isMobile) {
      const recent = await recentlyOpened(page, true);
      await recent.getByRole("menuitem", { name: kpi, exact: true }).click();
      await expect(main.getByRole("heading", { level: 1, name: kpi })).toBeVisible();
      return;
    }
    await page.getByRole("button", { name: /Account menu$/ }).click();
    await expect(page.getByRole("group", { name: "Recently opened" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    const strip = openPagesStrip(page);
    await strip.getByRole("link", { name: kpi, exact: true }).click();
    await expect(main.getByRole("heading", { level: 1, name: kpi })).toBeVisible();
    const reviewTab = strip.getByRole("link", { name: new RegExp(escapeRe(review)) }).first();
    await reviewTab.hover().catch(() => undefined);
    await strip.getByRole("button", { name: new RegExp(`^Close .*${escapeRe(review)}`) }).first().click();
    await expect(strip.getByRole("link", { name: new RegExp(escapeRe(review)) })).toHaveCount(0);
    await expect(main.getByRole("heading", { level: 1, name: kpi })).toBeVisible();
  });

  await j.step(6, "Muat ulang: realisasi tampil di tabel periode; tab KPI tetap, tab review tidak kembali", async () => {
    await j.reload();
    await expect(main.getByRole("heading", { level: 1, name: kpi })).toBeVisible();
    const periods = main.getByRole("region", { name: "Periods" });
    const row = periods.getByRole("row").filter({ has: page.getByRole("rowheader", { name: new RegExp(`^${period}\\b`) }) })
      .or(periods.getByRole("listitem").filter({ hasText: new RegExp(`^${period}`) }));
    await expect(row.first()).toContainText(value);
    if (!j.isMobile) {
      const strip = openPagesStrip(page);
      await expect(strip.getByRole("link", { name: kpi, exact: true })).toHaveCount(1);
      await expect(strip.getByRole("link", { name: new RegExp(escapeRe(review)) })).toHaveCount(0);
    }
  });

  await j.step(7, "My settings: matikan lagi Open pages bar; strip hilang", async () => {
    await setOpenPagesBar(page, j, false);
    await expect(openPagesStrip(page)).toHaveCount(0);
  });
});
