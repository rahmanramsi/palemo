import { expect, test } from "../lib/journey";

test("J-A5 Mengarsipkan dan memulihkan divisi", async ({ j, page }) => {
  await j.login("admin");
  const division = j.uid("arsip");
  const list = () => page.getByRole("table", { name: "Divisi" });
  const row = () => list().getByRole("row").filter({ hasText: division });
  const filterButton = () => page.getByRole("search", { name: "Filter divisi" }).getByRole("button", { name: /^Filter(,|$)/ });
  const filterPanel = () => page.getByRole("dialog", { name: "Filter divisi" });
  const status = () => filterPanel().getByRole("combobox", { name: "Status" });
  const search = () => page.getByRole("search", { name: "Filter divisi" }).getByRole("searchbox", { name: "Cari" });
  const setStatus = async (label: "Aktif" | "Diarsipkan") => {
    await filterButton().click();
    if (!(await status().textContent())?.startsWith(label)) {
      await status().click();
      await page.getByRole("option", { name: label, exact: true }).click();
      await expect(status()).toHaveText(new RegExp(`^${label}`));
    }
    await page.keyboard.press("Escape");
    await expect(filterPanel()).toBeHidden();
  };

  await j.step(1, `Buat divisi "${division}"`, async () => {
    await page.getByRole("button", { name: "Buat divisi" }).click();
    const dlg = page.getByRole("dialog", { name: "Buat divisi", exact: true });
    await dlg.getByRole("textbox", { name: /^Nama divisi/ }).fill(division);
    await dlg.getByRole("button", { name: "Buat divisi" }).click();
    await expect(dlg).toBeHidden();
    if (await page.getByRole("heading", { level: 1, name: division }).isVisible()) await j.nav("Divisi");
    await search().fill(division);
    await expect(row()).toHaveCount(1);
  });

  await j.step(2, "Aksi baris › Arsipkan divisi, baca dampak, konfirmasi", async () => {
    await row().getByRole("button", { name: `Aksi untuk ${division}` }).click();
    await page.getByRole("menuitem", { name: "Arsipkan divisi" }).click();
    const dlg = page.getByRole("alertdialog").or(page.getByRole("dialog", { name: /Arsipkan/ })).first();
    await expect(dlg).toBeVisible();
    await expect(dlg).toContainText(division);
    await expect(dlg).toContainText("Disembunyikan dari Kinerja, daftar, dan pilihan");
    await expect(dlg).toContainText("Data tetap disimpan");
    await expect(dlg).toContainText("Bisa dipulihkan");
    await dlg.getByRole("button", { name: /^Arsipkan/ }).click();
    await expect(dlg).toBeHidden();
    await expect(row()).toHaveCount(0);
  });

  await j.step(3, "Filter Status Diarsipkan: divisi tampil dengan Pulihkan; buka divisi (baca saja)", async () => {
    await setStatus("Diarsipkan");
    await expect(row()).toHaveCount(1);
    await expect(row().getByRole("button", { name: `Pulihkan ${division}` })).toBeVisible();
    await expect(row().getByRole("button", { name: `Aksi untuk ${division}` })).toHaveCount(0);
    await row().getByRole("link", { name: division, exact: true }).click();
    const heading = page.getByRole("main").getByRole("heading", { level: 1, name: division });
    await expect.soft(heading, "Baris terarsip membuka halaman divisi itu (web-screen-map: Organisasi › Divisi)").toBeVisible();
    if (await heading.isVisible()) {
      await expect(page.getByRole("main").getByText("Diarsipkan", { exact: true }).first()).toBeVisible();
      await expect(page.getByRole("main").getByRole("button", { name: /^(Ubah nama divisi|Tambah (objective|KPI|misi|visi|anggota)|Ubah (visi dan )?misi|Pilih supervisor|Buat tim)/ })).toHaveCount(0);
      await expect(page.getByRole("main").getByRole("button", { name: /^Pulihkan/ })).toBeVisible();
    }
  });

  await j.step(4, "Divisi › filter Diarsipkan › Pulihkan", async () => {
    await j.nav("Divisi");
    await setStatus("Diarsipkan");
    if ((await search().inputValue()) !== division) await search().fill(division);
    await row().getByRole("button", { name: `Pulihkan ${division}` }).click();
    const confirm = page.getByRole("alertdialog");
    if (await confirm.isVisible().catch(() => false)) await confirm.getByRole("button", { name: /^Pulihkan/ }).click();
    await expect(row()).toHaveCount(0);
  });

  await j.step(5, "Filter Aktif: divisi tampil lagi, tetap setelah muat ulang", async () => {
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
