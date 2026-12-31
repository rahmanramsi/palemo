import type { Page } from "@playwright/test";
import { expect, test } from "../lib/journey";

const OPERATIONS_STAFF_EMAIL = "uxf.ar@sub.domain.example";
const OPERATIONS_STAFF_LABEL = "Staff Operations";
const SETTINGS_HEADING = /^(My settings|Pengaturan saya)$/;
const LANGUAGE = /^(Language|Bahasa)$/;
const THEME = /^(Theme|Tema)$/;
const ORIGINAL_LANGUAGE = "English";
const ORIGINAL_THEME = "System";

test("J-N3 Mengubah bahasa dan tema di Pengaturan saya", async ({ j, page }) => {
  const main = page.getByRole("main");
  const html = page.locator("html");

  await j.login("staff", { as: OPERATIONS_STAFF_LABEL, email: OPERATIONS_STAFF_EMAIL });

  try {
    await j.step(1, `Menu akun › My settings: bahasa ${ORIGINAL_LANGUAGE}, tema ${ORIGINAL_THEME}`, async () => {
      await j.account(/^(My settings|Pengaturan saya)$/);
      await expect(main.getByRole("heading", { level: 1, name: "My settings" })).toBeVisible();
      await expect(main.getByRole("combobox", { name: "Language" })).toContainText(ORIGINAL_LANGUAGE);
      await expect(main.getByRole("combobox", { name: "Theme" })).toContainText(ORIGINAL_THEME);
    });

    await j.step(2, "Language › Bahasa Indonesia, Tema › Gelap", async () => {
      await choose(page, LANGUAGE, "Bahasa Indonesia");
      await expect(main.getByRole("heading", { level: 1, name: "Pengaturan saya" })).toBeVisible();
      await choose(page, THEME, "Gelap");
      await expectIndonesianDark(page);
    });

    await j.step(3, "Muat ulang: bahasa dan tema tetap", async () => {
      await j.reload();
      await expectIndonesianDark(page);
    });

    await j.step(4, "Keluar lalu masuk lagi", async () => {
      await j.account("Keluar");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    });

    await j.login("staff", { as: OPERATIONS_STAFF_LABEL, email: OPERATIONS_STAFF_EMAIL });

    await j.step(5, "Beranda berbahasa Indonesia dan bertema gelap; Pengaturan saya tetap", async () => {
      await expect(main.getByRole("heading", { level: 1, name: "Semua tugas" })).toBeVisible();
      await expect(page.getByRole("navigation", { name: "Ruang" }).getByRole("link", { name: /^Kerja(,|$)/ })).toBeVisible();
      await expect(page.getByRole("navigation", { name: "Kerja" }).getByRole("link", { name: "Semua tugas", exact: true })).toBeVisible();
      await expect(html).toHaveClass(/\bdark\b/);
      await j.account("Pengaturan saya");
      await expectIndonesianDark(page);
    });
  } finally {
    const signedOut = await page.getByRole("button", { name: "Sign in as…" }).isVisible().catch(() => false);
    if (signedOut) await j.login("staff", { as: OPERATIONS_STAFF_LABEL, email: OPERATIONS_STAFF_EMAIL });
    await j.step(6, `Kembalikan bahasa ${ORIGINAL_LANGUAGE} dan tema ${ORIGINAL_THEME}`, async () => {
      if (!(await main.getByRole("heading", { level: 1, name: SETTINGS_HEADING }).isVisible().catch(() => false))) {
        await j.account(/^(My settings|Pengaturan saya)$/);
      }
      await choose(page, THEME, themeLabelInEnglishOrIndonesian(ORIGINAL_THEME));
      await choose(page, LANGUAGE, ORIGINAL_LANGUAGE);
      await expect(main.getByRole("heading", { level: 1, name: "My settings" })).toBeVisible();
      await j.settle(800);
      await j.reload();
      await expect(main.getByRole("heading", { level: 1, name: "My settings" })).toBeVisible();
      await expect(main.getByRole("combobox", { name: "Language" })).toContainText(ORIGINAL_LANGUAGE);
      await expect(main.getByRole("combobox", { name: "Theme" })).toContainText(ORIGINAL_THEME);
    });
  }
});

async function choose(page: Page, label: RegExp, option: string | RegExp) {
  await page.getByRole("main").getByRole("combobox", { name: label }).click();
  await page.getByRole("option", typeof option === "string" ? { name: option, exact: true } : { name: option }).click();
}

function themeLabelInEnglishOrIndonesian(english: string): RegExp {
  const indonesian: Record<string, string> = { Light: "Terang", Dark: "Gelap", System: "Sistem" };
  return new RegExp(`^(${english}|${indonesian[english] ?? english})$`);
}

async function expectIndonesianDark(page: Page) {
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { level: 1, name: "Pengaturan saya" })).toBeVisible();
  await expect(main.getByRole("heading", { name: "Preferensi" })).toBeVisible();
  await expect(main.getByRole("combobox", { name: "Bahasa" })).toContainText("Bahasa Indonesia");
  await expect(main.getByRole("combobox", { name: "Tema" })).toContainText("Gelap");
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
}
