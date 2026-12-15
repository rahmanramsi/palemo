import { expect, test } from "../lib/journey";

test("J-A5 Mengarsipkan dan memulihkan divisi", async ({ j, page }) => {
  await j.login("admin");
  const division = j.uid("arsip");
  const list = () => page.getByRole("table", { name: "Divisi" });
  const row = () => list().getByRole("row").filter({ hasText: division });
  const status = () => page.getByRole("search", { name: "Filter divisi" }).getByRole("combobox", { name: "Status" });
  const search = () => page.getByRole("search", { name: "Filter divisi" }).getByRole("searchbox", { name: "Cari" });
  const setStatus = async (label: "Aktif" | "Diarsipkan") => {
    if ((await status().textContent())?.startsWith(label)) return;
    await status().click();
    await page.getByRole("option", { name: label, exact: true }).click();
    await expect(status()).toHaveText(new RegExp(`^${label}`));
  };

  await j.step(1, `Buat divisi "${division}"`, async () => {
    await page.getByRole("button", { name: "Buat divisi" }).click();
    const dlg = page.getByRole("dialog", { name: "Buat divisi", exact: true });
    await dlg.getByRole("textbox", { name: /^Nama divisi/ }).fill(division);
    await dlg.getByRole("button", { name: "Buat divisi" }).click();
    await expect(dlg).toBeHidden();
    if (await page.getByRole("heading", { level: 1, name: division }).isVisible()) {
      await page.getByRole("navigation", { name: "Jejak navigasi" }).getByRole("link", { name: "Organisasi" }).click();
    }
    await search().fill(division);
    await expect(row()).toHaveCount(1);
  });

  await j.step(2, "Aksi baris › Arsipkan divisi, baca dampak, konfirmasi", async () => {
    await row().getByRole("button", { name: `Aksi untuk ${division}` }).click();
    await page.getByRole("menuitem", { name: "Arsipkan divisi" }).click();
    const dlg = page.getByRole("alertdialog").or(page.getByRole("dialog", { name: /Arsipkan/ })).first();
    await expect(dlg).toBeVisible();
    await expect(dlg).toContainText(division);
    await expect(dlg).toContainText("Disembunyikan dari Ringkasan, daftar, dan pilihan");
    await expect(dlg).toContainText("Data tetap disimpan");
    await expect(dlg).toContainText("Bisa dipulihkan");
    await dlg.getByRole("button", { name: /^Arsipkan/ }).click();
    await expect(dlg).toBeHidden();
    await expect(row()).toHaveCount(0);
  });

  await j.step(3, "Filter Status Diarsipkan, buka divisi (baca saja)", async () => {
    await setStatus("Diarsipkan");
    await expect(row()).toHaveCount(1);
    await row().getByRole("link", { name: division, exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: division })).toBeVisible();
    await expect(page.getByRole("main").getByText("Diarsipkan", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("Hanya lihat").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Ubah supervisor" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^(Buat tim|Buat objective|Ubah nama divisi)$/ })).toHaveCount(0);
  });

  await j.step(4, "Pulihkan divisi", async () => {
    await page.getByRole("button", { name: /^Pulihkan/ }).click();
    const confirm = page.getByRole("alertdialog");
    if (await confirm.isVisible().catch(() => false)) await confirm.getByRole("button", { name: /^Pulihkan/ }).click();
    await expect(page.getByRole("button", { name: /^Pulihkan/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Ubah supervisor" })).toBeVisible();
  });

  await j.step(5, "Kembali ke Organisasi: tampil di Aktif, tetap setelah muat ulang", async () => {
    await page.getByRole("navigation", { name: "Jejak navigasi" }).getByRole("link", { name: "Organisasi" }).click();
    await setStatus("Aktif");
    await search().fill(division);
    await expect(row()).toHaveCount(1);
    await j.reload();
    await setStatus("Aktif");
    if ((await search().inputValue()) !== division) await search().fill(division);
    await expect(row()).toHaveCount(1);
    await setStatus("Diarsipkan");
    await expect(row()).toHaveCount(0);
  });
});
