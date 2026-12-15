import { expect, test } from "../lib/journey";

test("J-A7 Menonaktifkan user yang keluar dari organisasi", async ({ j, page }) => {
  const stamp = j.uid("user").replace(/^JRN user /, "");
  const email = `jrn-a7-${stamp}-${j.project}@palemo.test`;
  const name = `JRN user A7 ${stamp} ${j.project}`;
  const main = page.getByRole("main");
  const signInHeading = page.getByRole("heading", { level: 1, name: /^(Sign in|Masuk)$/ });
  const userRow = () => page.getByRole("table", { name: "User" }).getByRole("row").filter({ hasText: email });
  const rowAction = async (item: string) => {
    await userRow().getByRole("button", { name: `Aksi untuk ${name}` }).click();
    await page.getByRole("menuitem", { name: item }).click();
  };
  const findUser = async () => {
    const search = page.getByRole("searchbox", { name: "Cari" });
    if ((await search.inputValue()) !== email) await search.fill(email);
    await expect(userRow()).toHaveCount(1);
    await j.settle();
  };
  const events = () => page.getByRole("table", { name: /^Event audit/ });
  const auditDialog = page.getByRole("dialog", { name: "Event audit", exact: true });
  const changedField = (label: string) =>
    auditDialog.getByRole("region", { name: "Perubahan" }).getByRole("term").filter({ hasText: label }).locator("xpath=following-sibling::*[1]");

  await j.login("admin");

  await j.step(1, "User › Tambah user JRN (Staff), lalu admin keluar", async () => {
    await j.nav("User");
    await page.getByRole("button", { name: "Tambah user" }).click();
    const dlg = page.getByRole("dialog", { name: "Tambah user" });
    await dlg.getByRole("textbox", { name: /^Nama lengkap/ }).fill(name);
    await dlg.getByRole("textbox", { name: /^Email kerja/ }).fill(email);
    await dlg.getByRole("button", { name: "Tambah user" }).click();
    await expect(dlg).toBeHidden();
    await findUser();
    await expect(userRow()).toContainText("Aktif");
    await j.account("Keluar");
    await expect(signInHeading).toBeVisible();
  });

  await j.login("staff", { as: "User JRN", email });

  await j.step(2, "User JRN masuk sekali (punya sesi), lalu keluar", async () => {
    await expect(signInHeading).toBeHidden({ timeout: 45_000 });
    await expect(main.getByRole("heading", { level: 1, name: "My work" })).toBeVisible();
    await j.account("Sign out");
    await expect(signInHeading).toBeVisible();
  });

  await j.login("admin");

  await j.step(3, "User › menu baris › Keluarkan user dari semua perangkat", async () => {
    await j.nav("User");
    await findUser();
    await rowAction("Keluarkan user dari semua perangkat");
    const dlg = page.getByRole("alertdialog", { name: `Keluarkan ${name} dari semua perangkat?` });
    await expect(dlg).toBeVisible();
    await dlg.getByRole("button", { name: "Keluarkan user dari semua perangkat" }).click();
    await expect(dlg).toBeHidden();
    await expect(page.getByText(`${name} dikeluarkan dari semua perangkat`)).toBeVisible();
  });

  await j.step(4, "Menu baris › Nonaktifkan user, baca dampaknya, konfirmasi", async () => {
    await rowAction("Nonaktifkan user");
    const dlg = page.getByRole("alertdialog", { name: `Nonaktifkan ${name}?` });
    await expect(dlg.getByText(`${name} akan dikeluarkan dan tidak bisa masuk sampai diaktifkan lagi.`)).toBeVisible();
    await dlg.getByRole("button", { name: "Nonaktifkan user" }).click();
    await expect(dlg).toBeHidden();
    await expect(userRow()).toContainText("Nonaktif");
  });

  await j.step(5, "Muat ulang: user tampil Nonaktif dan menunya menawarkan Aktifkan user", async () => {
    await j.reload();
    await findUser();
    await expect(userRow()).toContainText("Nonaktif");
    await userRow().getByRole("button", { name: `Aksi untuk ${name}` }).click();
    await expect(page.getByRole("menuitem", { name: "Aktifkan user" })).toBeVisible();
    await page.keyboard.press("Escape");
  });

  await j.step(6, "Menu baris › Aktivitas: status aktif → nonaktif dan sesi diakhiri tercatat untuk user itu", async () => {
    await rowAction("Aktivitas");
    await expect(main.getByRole("heading", { level: 1, name: "Log audit" })).toBeVisible();
    await expect(main.getByText(name, { exact: true })).toBeVisible();
    await j.settle();
    const deactivation = events().getByRole("row").filter({ has: page.getByRole("button", { name: "Tampilkan perubahan: User diubah" }) }).first();
    await expect(deactivation).toContainText("Dev Admin");
    await deactivation.getByRole("button", { name: /^Tampilkan perubahan/ }).click();
    await expect(changedField("Status")).toHaveText(/Sebelum\s*Aktif\s*Sesudah\s*Nonaktif/);
    await auditDialog.getByRole("button", { name: "Tutup" }).last().click();
    await expect(auditDialog).toBeHidden();
    await expect(events().getByRole("row").filter({ has: page.getByRole("button", { name: "Tampilkan perubahan: Sesi diakhiri" }) }).first()).toContainText("Dev Admin");
  });

  await j.step(7, "Admin keluar; user JRN mencoba masuk dan ditolak", async () => {
    await j.account("Keluar");
    await expect(signInHeading).toBeVisible();
    const devSignIn = page.getByRole("region", { name: /^(Development sign-in|Masuk pengembangan)$/ });
    const field = devSignIn.getByRole("textbox", { name: /^Email/ });
    if (!(await field.isVisible())) await devSignIn.getByRole("button", { name: "Other email" }).click();
    await field.fill(email);
    await devSignIn.getByRole("button", { name: /^(Sign in|Masuk)$/ }).click();
    await j.settle();
    await expect(signInHeading).toBeVisible();
    await expect(devSignIn.getByText(/^(Masukkan email user yang aktif|Enter the email of an active user)$/)).toBeVisible();
    await expect(field).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByRole("navigation", { name: /^(Main|Utama)$/ })).toHaveCount(0);
  });
});
