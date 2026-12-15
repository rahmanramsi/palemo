import { expect, test } from "../lib/journey";
import { dropPeople, pickPeople, picSummary } from "../lib/people";

test("J-A6 Menyiapkan karyawan baru sampai siap ditugasi", async ({ j, page }) => {
  const stamp = j.uid("user").replace(/^JRN user /, "");
  const email = `jrn-a6-${stamp}-${j.project}@palemo.test`;
  const name = `JRN user A6 ${stamp} ${j.project}`;
  const team = "Ops Team";
  const task = `${j.uid("tugas A6")} ${j.project}`;
  const main = page.getByRole("main");
  const users = () => page.getByRole("table", { name: "Pengguna" });
  const userRow = () => users().getByRole("row").filter({ hasText: email });
  const divNav = () => page.getByRole("navigation", { name: "Divisi" });
  const memberRow = () => page.getByRole("table", { name: "Anggota" }).getByRole("row", { name: new RegExp(`^${name}\\b`) });

  await j.login("admin");

  await j.step(1, "User › Tambah user JRN dengan role Staff", async () => {
    await j.nav("Pengguna");
    await page.getByRole("button", { name: "Tambah pengguna" }).click();
    const dlg = page.getByRole("dialog", { name: "Tambah pengguna" });
    await dlg.getByRole("textbox", { name: /^Nama lengkap/ }).fill(name);
    await dlg.getByRole("textbox", { name: /^Email kerja/ }).fill(email);
    await expect(dlg.getByRole("combobox", { name: /^Peran/ })).toHaveText(/Staff/);
    await dlg.getByRole("button", { name: "Tambah pengguna" }).click();
    await expect(dlg).toBeHidden();
    await page.getByRole("searchbox", { name: "Cari" }).fill(email);
    await expect(userRow()).toContainText("Staff");
  });

  await j.step(2, `Organisasi › Operations › Tim › ${team}: tambah user baru sebagai anggota`, async () => {
    await j.nav("Organisasi");
    await page.getByRole("searchbox", { name: "Cari" }).fill("Operations");
    await page.getByRole("table", { name: "Divisi" }).getByRole("link", { name: "Operations", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Operations" })).toBeVisible();
    await divNav().getByRole("link", { name: "Tim" }).click();
    const teams = page.getByRole("region", { name: "Tim" });
    await teams.getByRole("table", { name: "Tim" }).getByRole("link", { name: team }).click();
    const sheet = page.getByRole("dialog", { name: team, exact: true });
    await sheet.getByRole("combobox", { name: "Anggota" }).fill(name);
    await page.getByRole("option", { name: new RegExp(`^${name}`) }).click();
    await sheet.getByRole("button", { name: "Simpan tim" }).click();
    await expect(sheet).toBeHidden();
  });

  await j.step(3, "Anggota Operations, muat ulang: user baru tampil dengan timnya", async () => {
    await divNav().getByRole("link", { name: "Anggota" }).click();
    await j.reload();
    await expect(memberRow()).toContainText(team);
    await expect(memberRow()).toContainText("Staff");
  });

  await j.step(4, "Admin keluar", async () => {
    await j.account("Keluar");
    await expect(page.getByRole("heading", { level: 1, name: /^(Sign in|Masuk)$/ })).toBeVisible();
  });

  await j.login("staff", { as: "User JRN", email });

  await j.step(5, "User baru masuk: beranda My work, My division menampilkan Operations", async () => {
    await expect(page.getByRole("heading", { level: 1, name: /^(Sign in|Masuk)$/ })).toBeHidden({ timeout: 45_000 });
    await expect(main.getByRole("heading", { level: 1, name: "My work" })).toBeVisible();
    await j.nav("My division");
    await expect(main.getByRole("heading", { level: 1, name: "Operations" })).toBeVisible();
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: /^(Sign in|Masuk)$/ })).toBeVisible();
  });

  await j.login("supervisor");

  await j.step(6, "Supervisor: My work › Create task, pilih user baru sebagai PIC", async () => {
    await j.nav("My work");
    await main.getByRole("button", { name: "Create task" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Create task" });
    await dialog.getByRole("textbox", { name: "Title" }).fill(task);
    await pickPeople(j, dialog, "PIC", [name]);
    await dropPeople(dialog, ["Dev Supervisor"]);
    await expect(dialog.getByRole("button", { name: /^Remove / })).toHaveCount(1);
    await dialog.getByRole("button", { name: "Create task" }).click();
    await expect(main.getByRole("heading", { level: 1, name: task })).toBeVisible();
  });

  await j.step(7, "Muat ulang task: PIC user baru tersimpan", async () => {
    await j.reload();
    await expect(main.getByRole("heading", { level: 1, name: task })).toBeVisible();
    await expect(picSummary(main)).toHaveText(`PIC: ${name}`);
  });
});
