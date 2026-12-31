import { expect, test } from "../lib/journey";
import { addUser, divisionTabs, memberRow, newUserIdentity, openMembers, openTeam, openTeams, openUsers, signOut } from "../lib/admin-users";
import { aboutDivision, closeAboutDivision, openDivision, openMyDivision } from "../lib/division";
import { cellUnder } from "../lib/facts";
import { boardCard, openTasks } from "../lib/tasks";

test("J-A1 Menyiapkan divisi: anggota, supervisor, tim, prefix nomor tugas", async ({ j, page }) => {
  const division = j.uid("divisi");
  const prefix = `A${division.replace(/\D/g, "").slice(-9)}`;
  const team = "JRN tim";
  const sup = newUserIdentity(j, "A1S");
  const staff = newUserIdentity(j, "A1T");
  const task = `${j.uid("tugas A1")} ${j.project}`;
  const main = page.getByRole("main");
  const divisionRow = () => page.getByRole("table", { name: "Divisi" }).getByRole("row").filter({ hasText: division });
  const teamTable = () => page.getByRole("table", { name: "Tim" });
  const teamRow = () => teamTable().getByRole("row", { name: new RegExp(`^${team}\\b`) });
  const prefixDialog = () => page.getByRole("dialog", { name: "Ubah prefix nomor tugas", exact: true });
  const openPrefix = async () => {
    await main.getByRole("button", { name: "Lainnya" }).first().click();
    await page.getByRole("menuitem", { name: "Ubah prefix nomor tugas" }).click();
    await expect(prefixDialog()).toBeVisible();
    return prefixDialog().getByRole("textbox", { name: /^Prefix/ });
  };

  await j.login("admin");

  await j.step(1, "Pengguna › Tambah pengguna: calon supervisor dan calon staff, tanpa peran organisasi", async () => {
    await openUsers(j);
    await expect(await addUser(j, sup)).toContainText("Tanpa divisi");
    await expect(await addUser(j, staff)).toContainText("Tanpa divisi");
  });

  await j.step(2, `Divisi › Buat divisi "${division}"`, async () => {
    await j.nav("Divisi");
    await expect(main.getByRole("heading", { level: 1, name: "Divisi" })).toBeVisible();
    await main.getByRole("button", { name: "Buat divisi" }).click();
    const dlg = page.getByRole("dialog", { name: "Buat divisi", exact: true });
    await dlg.getByRole("textbox", { name: /^Nama divisi/ }).fill(division);
    await dlg.getByRole("button", { name: "Buat divisi" }).click();
    await expect(dlg).toBeHidden();
    await page.getByRole("search", { name: "Filter divisi" }).getByRole("searchbox", { name: "Cari" }).fill(division);
    await expect(divisionRow()).toHaveCount(1);
    await expect(divisionRow()).toContainText("Tanpa supervisor");
  });

  await j.step(3, `Buka divisi › Lainnya › Ubah prefix nomor tugas: ${prefix}`, async () => {
    await openDivision(j, division);
    const field = await openPrefix();
    await expect(field).toHaveValue(/^[A-Z0-9]{1,10}$/);
    await field.fill(prefix);
    await prefixDialog().getByRole("button", { name: "Ubah prefix nomor tugas" }).click();
    await expect(prefixDialog()).toBeHidden();
  });

  await j.step(4, "Anggota › Tambah anggota: calon supervisor sebagai Supervisor, calon staff sebagai Staff", async () => {
    await openMembers(page);
    for (const [who, role] of [[sup.name, "Supervisor"], [staff.name, "Staff"]] as const) {
      await main.getByRole("button", { name: "Tambah anggota" }).first().click();
      const dlg = page.getByRole("dialog", { name: "Tambah anggota", exact: true });
      await dlg.getByRole("combobox", { name: /^Orang/ }).fill(who);
      await page.getByRole("option", { name: new RegExp(`^${who}\\b`) }).click();
      const roleField = dlg.getByRole("combobox", { name: "Peran" });
      if (!(await roleField.textContent())?.startsWith(role)) {
        await roleField.click();
        await page.getByRole("option", { name: role, exact: true }).click();
      }
      await expect(roleField).toHaveText(new RegExp(`^${role}`));
      await dlg.getByRole("button", { name: "Tambah anggota" }).click();
      await expect(dlg).toBeHidden();
      await expect(memberRow(page, who)).toContainText(role);
    }
    await expect((await aboutDivision(page)).getByRole("definition").filter({ hasText: sup.name })).toBeVisible();
    await closeAboutDivision(page);
  });

  await j.step(5, `Tim › Buat tim "${team}", tambah calon staff, Simpan tim`, async () => {
    const teams = await openTeams(page);
    await teams.getByRole("button", { name: "Buat tim" }).first().click();
    const create = page.getByRole("dialog", { name: "Buat tim", exact: true });
    await create.getByRole("textbox", { name: /^Nama tim/ }).fill(team);
    await create.getByRole("button", { name: "Buat tim" }).click();
    await expect(create).toBeHidden();
    const edit = await openTeam(page, team);
    await edit.getByRole("combobox", { name: "Anggota" }).fill(staff.name);
    await page.getByRole("option", { name: new RegExp(`^${staff.name}\\b`) }).click();
    await edit.getByRole("button", { name: "Simpan tim" }).click();
    await expect(edit).toBeHidden();
    await expect(await cellUnder(teamTable(), teamRow(), "Anggota")).toHaveText("1");
  });

  await j.step(6, "Muat ulang: supervisor, tim, serta anggota dengan peran dan timnya tetap", async () => {
    await j.reload();
    await expect(main.getByRole("heading", { level: 1, name: division })).toBeVisible();
    await expect((await aboutDivision(page)).getByRole("definition").filter({ hasText: sup.name })).toBeVisible();
    await closeAboutDivision(page);
    await expect(await cellUnder(teamTable(), teamRow(), "Anggota")).toHaveText("1");
    await openMembers(page);
    await expect(memberRow(page, sup.name)).toContainText("Supervisor");
    await expect(memberRow(page, staff.name)).toContainText("Staff");
    await expect(memberRow(page, staff.name), "Anggota menampilkan tim anggota (web-screen-map: Divisi › Anggota)").toContainText(team);
  });

  await j.step(7, "Prefix tetap setelah muat ulang; daftar Divisi menampilkan supervisor", async () => {
    await expect(await openPrefix()).toHaveValue(prefix);
    await prefixDialog().getByRole("button", { name: "Batal" }).click();
    await expect(prefixDialog()).toBeHidden();
    await expect(divisionTabs(page)).toBeVisible();
    await j.nav("Divisi");
    await page.getByRole("search", { name: "Filter divisi" }).getByRole("searchbox", { name: "Cari" }).fill(division);
    await expect(divisionRow()).toContainText(sup.name);
  });

  await j.step(8, "Admin keluar", async () => {
    await signOut(j);
  });

  await j.login("supervisor", { as: "Supervisor JRN", email: sup.email });

  await j.step(9, `Supervisor baru: My division = ${division}; Tasks › Create task bernomor ${prefix}-1`, async () => {
    await openMyDivision(j);
    await expect(main.getByRole("heading", { level: 1, name: division })).toBeVisible();
    await openTasks(j);
    await main.getByRole("button", { name: "Create task" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Create task" });
    await dialog.getByRole("textbox", { name: "Title" }).fill(task);
    await dialog.getByRole("button", { name: "Create task" }).click();
    await expect(dialog).toBeHidden();
    await expect(boardCard(page, task)).toContainText(`${prefix}-1`);
    await j.reload();
    await expect(boardCard(page, task)).toContainText(`${prefix}-1`);
  });
});
