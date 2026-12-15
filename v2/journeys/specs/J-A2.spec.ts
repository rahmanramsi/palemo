import { expect, test } from "../lib/journey";

test("J-A2 Mengubah role user dan memastikan aksesnya ikut berubah", { tag: "@mobile" }, async ({ j, page }) => {
  await j.login("admin");
  const stamp = j.uid("user").replace(/^JRN user /, "");
  const email = `jrn-a2-${stamp}-${j.project}@palemo.test`;
  const name = `JRN user A2 ${stamp} ${j.project}`;
  const listing = () => page.getByRole("table", { name: "User" }).or(page.getByRole("list", { name: "User" })).first();
  const row = () => listing().getByRole("row").or(listing().getByRole("listitem")).filter({ hasText: email });
  const events = () => page.getByRole("table", { name: /^Event audit/ }).or(page.getByRole("list", { name: /^Event audit/ })).first();
  const roleChangeButtons = () => events().getByRole("button", { name: "Tampilkan perubahan: User diubah" });

  await j.step(1, "User › Tambah user JRN dengan role Staff", async () => {
    await j.nav("User");
    await expect(page.getByRole("heading", { level: 1, name: "User" })).toBeVisible();
    await page.getByRole("button", { name: "Tambah user" }).click();
    const dlg = page.getByRole("dialog", { name: "Tambah user" });
    await dlg.getByRole("textbox", { name: /^Nama lengkap/ }).fill(name);
    await dlg.getByRole("textbox", { name: /^Email kerja/ }).fill(email);
    await expect(dlg.getByRole("combobox", { name: /^Role/ })).toHaveText(/Staff/);
    await dlg.getByRole("button", { name: "Tambah user" }).click();
    await expect(dlg).toBeHidden();
    await page.getByRole("searchbox", { name: "Cari" }).fill(email);
    await expect(row()).toHaveCount(1);
    await expect(row()).toContainText("Staff");
  });

  await j.step(2, "Menu baris › Ubah role: Supervisor, baca dampaknya, simpan", async () => {
    await row().getByRole("button", { name: `Aksi untuk ${name}` }).click();
    await page.getByRole("menuitem", { name: "Ubah role" }).click();
    const dlg = page.getByRole("alertdialog", { name: new RegExp(`role ${name}`) });
    await dlg.getByRole("combobox", { name: "Role baru" }).click();
    await page.getByRole("option", { name: /^Supervisor/ }).click();
    await expect(dlg).toHaveAccessibleName(`Ubah role ${name} menjadi Supervisor?`);
    await expect(dlg.getByText(`${name} akan dikeluarkan dari semua perangkat.`)).toBeVisible();
    await dlg.getByRole("button", { name: "Simpan role" }).click();
    await expect(dlg).toBeHidden();
    await expect(row()).toContainText("Supervisor");
  });

  await j.step(3, "Muat ulang: user tetap ber-role Supervisor", async () => {
    await j.reload();
    const search = page.getByRole("searchbox", { name: "Cari" });
    if ((await search.inputValue()) !== email) await search.fill(email);
    await expect(row()).toHaveCount(1);
    await expect(row()).toContainText("Supervisor");
    await expect(row()).not.toContainText("Staff");
  });

  await j.step(4, "Menu baris › Aktivitas: Log audit user itu, event User diubah oleh Dev Admin staff → supervisor", async () => {
    await row().getByRole("button", { name: `Aksi untuk ${name}` }).click();
    await page.getByRole("menuitem", { name: "Aktivitas" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Log audit" })).toBeVisible();
    await expect(page.getByRole("main").getByText(name, { exact: true })).toBeVisible();
    await j.settle();
    await expect(roleChangeButtons().first()).toBeVisible();
    await roleChangeButtons().first().click();
    const dlg = page.getByRole("dialog", { name: "Event audit", exact: true });
    await expect(dlg.getByRole("definition").filter({ hasText: "Dev Admin" }).first()).toBeVisible();
    await expect(dlg.getByRole("definition").filter({ hasText: /^User$/ })).toBeVisible();
    const changes = dlg.getByRole("region", { name: "Perubahan" });
    const roleChange = changes.getByRole("definition").filter({ has: page.getByText("Sebelum") }).filter({ hasText: /staff/i });
    await expect(roleChange.first()).toBeVisible();
    await expect(roleChange.first()).toHaveText(/Sebelum\s*staff\s*Sesudah\s*supervisor/i);
    await dlg.getByRole("button", { name: "Tutup" }).last().click();
    await expect(dlg).toBeHidden();
  });

  await j.step(5, "Admin keluar", async () => {
    await j.account("Keluar");
    await expect(page.getByRole("heading", { level: 1, name: /^(Sign in|Masuk)$/ })).toBeVisible();
  });

  await j.login("staff", { as: "User JRN", email });

  await j.step(6, "User baru masuk: beranda Divisi saya dan menu Supervisor (Overview, Workload)", async () => {
    const main = page.getByRole("main");
    await expect(page.getByRole("heading", { level: 1, name: /^(Sign in|Masuk)$/ })).toBeHidden({ timeout: 45_000 });
    await expect(main.getByRole("heading", { level: 1, name: "My division" })).toBeVisible();
    await j.reload();
    await expect(main.getByRole("heading", { level: 1, name: "My division" })).toBeVisible();
    if (j.isMobile) {
      await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "More" }).click();
      const sheet = page.getByRole("dialog", { name: "More" });
      await expect(sheet.getByRole("link", { name: /^Overview\b/ })).toBeVisible();
      await expect(sheet.getByRole("link", { name: /^Workload\b/ })).toBeVisible();
      await expect(sheet.getByRole("region", { name: "Account" })).toContainText("Supervisor");
    } else {
      const nav = page.getByRole("navigation", { name: "Main" });
      await expect(nav.getByRole("link", { name: /^Overview\b/ })).toBeVisible();
      await expect(nav.getByRole("link", { name: /^Workload\b/ })).toBeVisible();
      await expect(page.getByRole("button", { name: `${name}, Supervisor, Account menu` })).toBeVisible();
    }
  });
});
