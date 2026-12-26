import type { Page } from "@playwright/test";

import { expect, test } from "../lib/journey";

const ZONES: Record<string, { option: RegExp; title: string; abbr: string; utcOffset: number }> = {
  "Asia/Jakarta": { option: /^WIB \(UTC\+7\), Indonesia Barat/, title: "WIB (UTC+7), Indonesia Barat", abbr: "WIB", utcOffset: 7 },
  "Asia/Makassar": { option: /^WITA \(UTC\+8\), Indonesia Tengah/, title: "WITA (UTC+8), Indonesia Tengah", abbr: "WITA", utcOffset: 8 },
};

const daysText = (n: number) => new RegExp(`^${n.toLocaleString("id-ID").replace(".", "\\.")}\\s*hari$`);

function shiftClock(text: string, hours: number, abbrFrom: string, abbrTo: string): string {
  const m = text.match(/(\d{2})\.(\d{2})\.(\d{2})\s+/);
  if (!m) return `${text} (format tidak dikenal)`;
  const hh = String((Number(m[1]) + hours + 24) % 24).padStart(2, "0");
  return `${hh}.${m[2]}.${m[3]} ${abbrTo}`.replace(abbrFrom, abbrTo);
}

function settingsRegions(page: Page) {
  return {
    retention: page.getByRole("region", { name: "Masa retensi log audit" }),
    zone: page.getByRole("region", { name: "Zona waktu" }),
  };
}

test("J-W4 Mengatur masa retensi log audit dan zona waktu organisasi", async ({ j, page }) => {
  await j.login("admin");
  const { retention, zone } = settingsRegions(page);
  const events = () => page.getByRole("table", { name: /^Peristiwa audit/ });
  const settingsEvents = () => events().getByRole("row").filter({ has: page.getByRole("button", { name: "Pengaturan organisasi diubah", exact: true }) });
  let originalDays = 0;
  let originalZone = "";
  let targetZone = "";
  let retentionEventTime = "";
  let restored = false;

  const openSettings = async () => {
    await j.nav("Organisasi");
    await page.getByRole("navigation", { name: "Organisasi" }).getByRole("link", { name: "Pengaturan" }).click();
    await expect(retention).toBeVisible();
    await expect(zone.getByRole("definition").first()).toContainText(/\(UTC[+-]\d+/);
  };
  const saveDays = async (days: number) => {
    await retention.getByRole("button", { name: "Ubah Masa retensi log audit" }).click();
    await retention.getByRole("textbox", { name: /Masa retensi/ }).fill(String(days));
    await retention.getByRole("button", { name: "Simpan masa retensi" }).click();
  };
  const saveZone = async (id: string) => {
    await zone.getByRole("button", { name: "Ubah Zona waktu" }).click();
    const field = zone.getByRole("combobox", { name: /^Zona waktu organisasi/ });
    await field.fill(ZONES[id]!.abbr);
    await page.getByRole("option", { name: ZONES[id]!.option }).click();
    await zone.getByRole("button", { name: "Simpan zona waktu" }).click();
    const confirm = page.getByRole("alertdialog", { name: `Ubah zona waktu menjadi ${ZONES[id]!.title}?` });
    await expect(confirm).toBeVisible();
    await expect(confirm.getByText("Tanggal hari ini, tenggat, tampilan mingguan, dan tanda Terlambat mengikuti zona baru untuk semua orang sampai diubah kembali.")).toBeVisible();
    await confirm.getByRole("button", { name: "Simpan zona waktu" }).click();
    await expect(confirm).toBeHidden();
  };
  const openOrgAuditEvents = async () => {
    await j.nav("Log audit");
    await expect(page.getByRole("heading", { level: 1, name: "Log audit" })).toBeVisible();
    await page.getByRole("search", { name: "Filter peristiwa audit" }).getByRole("button", { name: /^Filter(,|$)/ }).click();
    const filterPanel = page.getByRole("dialog", { name: "Filter peristiwa audit" });
    await filterPanel.getByRole("combobox", { name: "Tipe entitas" }).click();
    await page.getByRole("option", { name: "Organisasi", exact: true }).click();
    await page.keyboard.press("Escape");
    await expect(filterPanel).toBeHidden();
    await j.settle();
    await expect(settingsEvents().first()).toBeVisible();
  };
  const auditDialog = page.getByRole("dialog", { name: "Peristiwa audit", exact: true });
  const changedField = (label: string) =>
    auditDialog.getByRole("region", { name: "Perubahan" }).getByRole("term").filter({ hasText: label }).locator("xpath=following-sibling::*[1]");
  const closeAuditDialog = async () => {
    await auditDialog.getByRole("button", { name: "Tutup" }).last().click();
    await expect(auditDialog).toBeHidden();
  };
  const openShortenedRetentionEvent = async () => {
    const shortened = new RegExp(`Sebelum\\s*${originalDays}\\s*Sesudah\\s*${originalDays - 1}$`);
    for (let i = 0; i < 6; i++) {
      await settingsEvents().nth(i).click();
      await expect(auditDialog.getByRole("time")).toBeVisible();
      const retentionChange = changedField("Masa retensi log audit");
      if ((await retentionChange.count()) && shortened.test(((await retentionChange.textContent()) ?? "").trim()))
        return ((await auditDialog.getByRole("time").textContent()) ?? "").trim();
      await closeAuditDialog();
    }
    throw new Error(`Event audit "Masa retensi log audit ${originalDays} → ${originalDays - 1}" tidak ditemukan`);
  };
  const restore = async () => {
    await j.step(5, "Kembalikan zona waktu dan masa retensi ke nilai semula; muat ulang", async () => {
      await openSettings();
      if (!(await zone.getByRole("definition").first().textContent())?.includes(ZONES[originalZone]!.title)) await saveZone(originalZone);
      await expect(zone.getByRole("definition").first()).toContainText(ZONES[originalZone]!.title);
      const shown = ((await retention.getByRole("definition").first().textContent()) ?? "").replace(/\D/g, "");
      if (Number(shown) !== originalDays) {
        await saveDays(originalDays);
        await expect(page.getByRole("alertdialog")).toHaveCount(0);
        await expect(retention.getByRole("definition").first()).toHaveText(daysText(originalDays));
      }
      await j.reload();
      await expect(zone.getByRole("definition").first()).toContainText(ZONES[originalZone]!.title);
      await expect(retention.getByRole("definition").first()).toHaveText(daysText(originalDays));
      restored = true;
    });
  };

  await j.step(1, "Organisasi › Pengaturan: perpendek masa retensi, baca peringatan, konfirmasi", async () => {
    await openSettings();
    originalDays = Number(((await retention.getByRole("definition").first().textContent()) ?? "").replace(/\D/g, ""));
    expect(originalDays).toBeGreaterThan(30);
    const zoneText = (await zone.getByRole("definition").first().textContent()) ?? "";
    originalZone = Object.keys(ZONES).find((id) => zoneText.includes(ZONES[id]!.title)) ?? zoneText;
    expect(Object.keys(ZONES)).toContain(originalZone);
    targetZone = originalZone === "Asia/Makassar" ? "Asia/Jakarta" : "Asia/Makassar";
    await saveDays(originalDays - 1);
    const confirm = page.getByRole("alertdialog", { name: `Hapus peristiwa audit yang lebih lama dari ${originalDays - 1} hari?` });
    await expect(confirm).toBeVisible();
    await expect(confirm.getByText("Tindakan ini tidak bisa diurungkan.")).toBeVisible();
    await confirm.getByRole("button", { name: "Hapus peristiwa lama" }).click();
    await expect(confirm).toBeHidden();
    await expect(retention.getByRole("definition").first()).toHaveText(daysText(originalDays - 1));
  });

  try {
    await j.step(2, "Ubah zona waktu organisasi, baca peringatan, simpan", async () => {
      await saveZone(targetZone);
      await expect(zone.getByRole("definition").first()).toContainText(ZONES[targetZone]!.title);
    });

    await j.step(3, "Muat ulang: zona waktu dan masa retensi baru tetap tersimpan", async () => {
      await j.reload();
      await expect(zone.getByRole("definition").first()).toContainText(ZONES[targetZone]!.title);
      await expect(retention.getByRole("definition").first()).toHaveText(daysText(originalDays - 1));
    });

    await j.step(4, "Log audit › Tipe entitas Organisasi: perubahan tercatat sebelum/sesudah, waktunya dalam zona baru", async () => {
      await openOrgAuditEvents();
      const abbr = new RegExp(`\\b${ZONES[targetZone]!.abbr}$`);
      await settingsEvents().nth(0).click();
      await expect(auditDialog.getByRole("definition").filter({ hasText: "Dev Admin" }).first()).toBeVisible();
      await expect(changedField("Zona waktu")).toHaveText(new RegExp(`Sebelum\\s*${originalZone}\\s*Sesudah\\s*${targetZone}`));
      await expect(auditDialog.getByRole("time")).toHaveText(abbr);
      await closeAuditDialog();
      retentionEventTime = await openShortenedRetentionEvent();
      expect(retentionEventTime).toMatch(abbr);
      await closeAuditDialog();
    });
  } finally {
    if (originalZone && originalDays && !restored) await restore();
  }

  await j.step(6, "Log audit: event perubahan retensi yang sama kini tampil dalam zona waktu semula", async () => {
    await openOrgAuditEvents();
    const from = ZONES[targetZone]!;
    const to = ZONES[originalZone]!;
    const shownNow = await openShortenedRetentionEvent();
    expect(shownNow).toContain(shiftClock(retentionEventTime, to.utcOffset - from.utcOffset, from.abbr, to.abbr));
    await closeAuditDialog();
  });
});
