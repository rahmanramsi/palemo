import { expect, test } from "../lib/journey";
import { addUser, memberRow, newUserIdentity, openMembers, openUsers, searchUser, signOut } from "../lib/admin-users";
import { openDivision, openMyDivision } from "../lib/division";
import { expectTasksPage } from "../lib/tasks";
import { navDrawer, shellRoot } from "../lib/shell";

test("J-A2 Menjadikan staff supervisor divisi dan memastikan aksesnya ikut berubah", { tag: "@mobile" }, async ({ j, page }) => {
  const division = "Operations";
  const user = newUserIdentity(j, "A2");
  const main = page.getByRole("main");
  const auditDialog = page.getByRole("dialog", { name: "Peristiwa audit", exact: true });
  const events = () => page.getByRole("table", { name: /^Peristiwa audit/ }).or(page.getByRole("list", { name: /^Peristiwa audit/ })).first();
  const promoteRow = () => memberRow(page, user.name);

  await j.login("admin");

  await j.step(1, `Pengguna › Tambah pengguna JRN sebagai Staff di ${division}`, async () => {
    await openUsers(j);
    const row = await addUser(j, { ...user, staffIn: [division] });
    await expect(row).toContainText(division);
  });

  await j.step(2, `Divisi › ${division} › Anggota › menu baris › Jadikan Supervisor`, async () => {
    await openDivision(j, division);
    await openMembers(page);
    await expect(promoteRow()).toContainText("Staff");
    await promoteRow().getByRole("button", { name: `Aksi untuk ${user.name}` }).click();
    await page.getByRole("menuitem", { name: "Jadikan Supervisor" }).click();
    await expect(promoteRow()).toContainText("Supervisor");
  });

  await j.step(3, "Muat ulang: user tetap Supervisor di divisi itu", async () => {
    await j.reload();
    await expect(promoteRow()).toContainText("Supervisor");
    await expect(promoteRow()).not.toContainText("Staff");
  });

  await j.step(4, "Admin keluar", async () => {
    await signOut(j);
  });

  await j.login("staff", { as: "Supervisor JRN", email: user.email });

  await j.step(5, `User masuk: beranda Tasks, My division ${division}, menu Supervisor, role Supervisor di menu akun`, async () => {
    await expectTasksPage(page);
    await openMyDivision(j);
    await expect(main.getByRole("heading", { level: 1, name: division })).toBeVisible();
    await j.reload();
    await expect(main.getByRole("heading", { level: 1, name: division })).toBeVisible();
    const root = await shellRoot(j);
    const nav = root.getByRole("navigation", { name: "Main" });
    await expect(nav.getByRole("link", { name: /^My division$/ })).toHaveAttribute("aria-current", "page");
    await expect(nav.getByRole("link", { name: /^Review queue\b/ })).toBeVisible();
    for (const item of ["Performance", "Workload"]) {
      expect.soft(await nav.getByRole("link", { name: new RegExp(`^${item}\\b`) }).count(), `${item} ada di rail Supervisor (ADR 0050)`).toBeGreaterThan(0);
    }
    await root.getByRole("button", { name: /account menu for / }).click();
    const menu = page.getByRole("menu", { name: /account menu for / });
    await expect(menu.getByRole("group").first()).toContainText(user.email);
    await expect(menu.getByRole("group").first()).toContainText("Supervisor");
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    if (j.isMobile) {
      await j.settle(300);
      if (await navDrawer(page).isVisible()) await navDrawer(page).press("Escape");
      await expect(navDrawer(page)).toBeHidden();
    }
  });

  await j.step(6, "User keluar", async () => {
    await signOut(j);
  });

  await j.login("admin");

  await j.step(7, "Pengguna › menu baris › Aktivitas: Log audit user itu mencatat perubahan peran staff → supervisor oleh Dev Admin", async () => {
    await openUsers(j);
    const row = await searchUser(page, user.email);
    await row.getByRole("button", { name: `Aksi untuk ${user.name}` }).click();
    await page.getByRole("menuitem", { name: "Aktivitas" }).click();
    await expect(main.getByRole("heading", { level: 1, name: "Log audit" })).toBeVisible();
    await expect(main.getByRole("button", { name: `Hapus filter Pengguna: ${user.name}` })).toBeVisible();
    await j.settle();
    const roleChange = events().getByRole("button", { name: "Peran anggota divisi diubah", exact: true });
    await expect(roleChange.first()).toBeVisible();
    await roleChange.first().click();
    await expect(auditDialog.getByRole("definition").filter({ hasText: "Dev Admin" }).first()).toBeVisible();
    const changes = auditDialog.getByRole("region", { name: "Perubahan" });
    await expect(changes.getByRole("definition").filter({ hasText: /Sebelum\s*staff\s*Sesudah\s*supervisor/i }).first()).toBeVisible();
    await expect(changes).toContainText(user.name);
    const entity = auditDialog.getByRole("link", { name: new RegExp(division) });
    const moreFacts = auditDialog.getByRole("button", { name: "Tampilkan detail" });
    if (!(await entity.isVisible()) && (await moreFacts.isVisible())) await moreFacts.click();
    await expect(entity).toBeVisible();
    await auditDialog.getByRole("button", { name: "Tutup" }).last().click();
    await expect(auditDialog).toBeHidden();
  });
});
