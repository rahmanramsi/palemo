import { expect, test } from "../lib/journey";

test("J-A1 Menyiapkan divisi: tim, anggota, supervisor", async ({ j, page }) => {
  await j.login("admin");
  const division = j.uid("divisi");
  const team = "JRN tim";
  const divisionList = () => page.getByRole("table", { name: "Divisi" });
  const about = async () => {
    const region = page.getByRole("region", { name: "Tentang divisi" });
    const toggle = region.getByRole("button", { name: "Tentang divisi" });
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
    return region;
  };
  const divNav = () => page.getByRole("navigation", { name: "Divisi" });

  await j.step(1, `Buat divisi "${division}"`, async () => {
    await expect(page.getByRole("heading", { level: 1, name: "Organisasi" })).toBeVisible();
    await page.getByRole("button", { name: "Buat divisi" }).click();
    const dlg = page.getByRole("dialog", { name: "Buat divisi", exact: true });
    await dlg.getByRole("textbox", { name: /^Nama divisi/ }).fill(division);
    await dlg.getByRole("button", { name: "Buat divisi" }).click();
    await expect(dlg).toBeHidden();
    const heading = page.getByRole("heading", { level: 1, name: division });
    if (!(await heading.isVisible())) {
      await page.getByRole("searchbox", { name: "Cari" }).fill(division);
      await expect(divisionList().getByRole("link", { name: division, exact: true })).toBeVisible();
    }
  });

  await j.step(2, "Buka divisi › Ubah supervisor: Dev Supervisor", async () => {
    const heading = page.getByRole("heading", { level: 1, name: division });
    if (!(await heading.isVisible())) await divisionList().getByRole("link", { name: division, exact: true }).click();
    await expect(heading).toBeVisible();
    await page.getByRole("button", { name: "Ubah supervisor" }).click();
    const dlg = page.getByRole("dialog", { name: "Ubah supervisor", exact: true });
    await dlg.getByRole("combobox", { name: "Supervisor" }).fill("Dev Supervisor");
    await page.getByRole("option", { name: /^Dev Supervisor/ }).click();
    await dlg.getByRole("button", { name: "Simpan supervisor" }).click();
    await expect(dlg).toBeHidden();
    await expect((await about()).getByRole("definition").filter({ hasText: "Dev Supervisor" })).toBeVisible();
  });

  await j.step(3, `Tim › buat tim "${team}", tambah anggota Dev Staff`, async () => {
    await divNav().getByRole("link", { name: "Tim" }).click();
    const teams = page.getByRole("region", { name: "Tim" });
    await teams.getByRole("button", { name: "Buat tim" }).first().click();
    const dlg = page.getByRole("dialog", { name: "Buat tim", exact: true });
    await dlg.getByRole("textbox", { name: /^Nama tim/ }).fill(team);
    await dlg.getByRole("button", { name: "Buat tim" }).click();
    await expect(dlg).toBeHidden();
    await teams.getByRole("table", { name: "Tim" }).getByRole("link", { name: team }).click();
    const edit = page.getByRole("dialog", { name: team, exact: true });
    await edit.getByRole("combobox", { name: "Anggota" }).fill("Dev Staff");
    await page.getByRole("option", { name: /^Dev Staff/ }).click();
    await edit.getByRole("button", { name: "Simpan tim" }).click();
    await expect(edit).toBeHidden();
    await expect(teams.getByRole("table", { name: "Tim" }).getByRole("row", { name: new RegExp(`^${team}\\b`) })).toContainText("1 anggota");
  });

  await j.step(4, "Buka Anggota divisi: Dev Staff dengan tim", async () => {
    await divNav().getByRole("link", { name: "Anggota" }).click();
    const row = page.getByRole("table", { name: "Anggota" }).getByRole("row", { name: /^Dev Staff\b/ });
    await expect(row).toContainText(team);
    await expect(row).toContainText("Staff");
  });

  await j.step(5, "Muat ulang: supervisor, tim, dan anggota tetap", async () => {
    await j.reload();
    await expect(page.getByRole("heading", { level: 1, name: division })).toBeVisible();
    await expect((await about()).getByRole("definition").filter({ hasText: "Dev Supervisor" })).toBeVisible();
    const row = page.getByRole("table", { name: "Anggota" }).getByRole("row", { name: /^Dev Staff\b/ });
    await expect(row).toContainText(team);
    await divNav().getByRole("link", { name: "Tim" }).click();
    await expect(page.getByRole("table", { name: "Tim" }).getByRole("row", { name: new RegExp(`^${team}\\b`) })).toContainText("1 anggota");
    await page.getByRole("navigation", { name: "Jejak navigasi" }).getByRole("link", { name: "Organisasi" }).click();
    await page.getByRole("searchbox", { name: "Cari" }).fill(division);
    const listed = divisionList().getByRole("row").filter({ hasText: division });
    await expect(listed).toContainText("Dev Supervisor");
  });
});
