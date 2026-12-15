import { expect, test } from "../lib/journey";
import { dropPeople, pickPeople, picSummary } from "../lib/people";

const daysFromToday = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return {
    typed: d.toLocaleDateString("en-US", { month: "2-digit", day: "2-digit", year: "numeric" }),
    shown: d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
  };
};

test("J-V6 Menugaskan task ke anggota tim dan anggota menemukannya di My work", { tag: "@mobile" }, async ({ j, page }) => {
  const title = `${j.uid("tugas V6")} ${j.project}`;
  const due = daysFromToday(3);
  const main = page.getByRole("main");

  await j.login("supervisor");

  await j.step(1, "My work › Create task: judul JRN, PIC Dev Staff, tenggat 3 hari lagi", async () => {
    await j.nav("My work");
    await main.getByRole("button", { name: "Create task" }).click();
    const dialog = page.getByRole("dialog", { name: "Create task" });
    await dialog.getByRole("textbox", { name: "Title" }).fill(title);
    await pickPeople(j, dialog, "PIC", ["Dev Staff"]);
    await dropPeople(dialog, ["Dev Supervisor"]);
    await expect(dialog.getByRole("button", { name: /^Remove / })).toHaveCount(1);
    await dialog.getByRole("textbox", { name: "Due date" }).fill(due.typed);
    await dialog.getByRole("textbox", { name: "Due date" }).press("Tab");
    await expect(dialog.getByRole("textbox", { name: "Due date" })).toHaveValue(due.shown);
    await dialog.getByRole("button", { name: "Create task" }).click();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
  });

  await j.step(2, "Muat ulang: penerima Dev Staff dan tenggat tersimpan", async () => {
    await j.reload();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(picSummary(main)).toHaveText("PIC: Dev Staff");
    await expect(main.getByText(due.shown).first()).toBeVisible();
  });

  await j.step(3, "Supervisor keluar", async () => {
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  });

  await j.login("staff");

  await j.step(4, "Staff: My work › Due \"All open\", cari judul task", async () => {
    await main.getByRole("combobox", { name: "Due" }).click();
    await page.getByRole("option", { name: "All open" }).click();
    await main.getByRole("searchbox", { name: "Search" }).fill(title);
    const card = main.getByRole("region", { name: "Tasks", exact: true }).getByRole("article").filter({ hasText: title });
    await expect(card).toBeVisible();
    await expect(card).toContainText(`Due ${due.shown}`);
    await expect(card).not.toContainText("Standalone task");
    await expect(card).not.toContainText("To do");
  });

  await j.step(5, "Buka task: penerima Dev Staff dan tenggat yang sama, bisa mulai dikerjakan", async () => {
    await main.getByRole("region", { name: "Tasks", exact: true }).getByRole("link", { name: title }).click();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(picSummary(main)).toHaveText("PIC: Dev Staff");
    await expect(main.getByText(due.shown).first()).toBeVisible();
    await expect(main.getByRole("button", { name: /Move to In progress|Submit for review/ }).first()).toBeVisible();
  });
});
