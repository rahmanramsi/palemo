import { expect, test } from "../lib/journey";
import { addUser, memberRow, newUserIdentity, openDivisionSetup, openMembers, openTeam, openUsers, signOut } from "../lib/admin-users";
import { expectShellDivision, openGoals } from "../lib/division";
import { openCreatedTask } from "../lib/new-work";
import { dropPeople, pickPeople, picSummary } from "../lib/people";

test("J-A6 Menyiapkan karyawan baru sampai siap ditugasi", async ({ j, page }) => {
  const division = "Operations";
  const team = "Ops Team";
  const user = newUserIdentity(j, "A6");
  const { name, email } = user;
  const task = `${j.uid("tugas A6")} ${j.project}`;
  const main = page.getByRole("main");

  await j.login("admin");

  await j.step(1, `Pengguna › Tambah pengguna JRN: Staff di ${division}, Tim ${team}`, async () => {
    await openUsers(j);
    const row = await addUser(j, { ...user, staffIn: [division], teams: [team] });
    await expect(row).toContainText(division);
  });

  await j.step(2, `Divisi › ${division} › Tim › ${team}: user baru ada di Anggota tim`, async () => {
    await openDivisionSetup(j, division);
    const sheet = await openTeam(page, team);
    await expect(sheet.getByRole("button", { name: `Hapus ${name}`, exact: true })).toBeVisible();
    await sheet.getByRole("button", { name: "Batal" }).click();
    await expect(sheet).toBeHidden();
  });

  await j.step(3, `Strategi › Anggota ${division}, muat ulang: user baru tampil sebagai Staff dengan timnya`, async () => {
    await openMembers(j, division);
    await j.reload();
    await expect(memberRow(page, name)).toContainText("Staff");
    await expect(memberRow(page, name), "Anggota menampilkan tim anggota (web-screen-map: Strategi › Anggota)").toContainText(team);
  });

  await j.step(4, "Admin keluar", async () => {
    await signOut(j);
  });

  await j.login("staff", { as: "User JRN", email });

  await j.step(5, `User baru masuk: beranda Tasks, divisi aktif ${division}, Goals terbuka`, async () => {
    await expect(main.getByRole("heading", { level: 1, name: "All tasks" })).toBeVisible();
    await expectShellDivision(j, division);
    await openGoals(j);
    await signOut(j);
  });

  await j.login("supervisor");

  await j.step(6, "Supervisor: Tasks › Create task, pilih user baru sebagai PIC", async () => {
    await j.nav("Tasks");
    await main.getByRole("button", { name: "Create task" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Create task" });
    await dialog.getByRole("textbox", { name: "Title" }).fill(task);
    await pickPeople(j, dialog, "PIC", [name]);
    await dropPeople(dialog, ["Dev Supervisor"]);
    await expect(dialog.getByRole("button", { name: /^Remove / })).toHaveCount(1);
    await dialog.getByRole("button", { name: "Create task" }).click();
    await openCreatedTask(page, task);
  });

  await j.step(7, "Muat ulang task: PIC user baru tersimpan", async () => {
    await j.reload();
    await expect(main.getByRole("heading", { level: 1, name: task })).toBeVisible();
    await expect(picSummary(main)).toHaveText(`PIC: ${name}`);
  });
});
