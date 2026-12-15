import { expect, test } from "../lib/journey";
import { picSummary } from "../lib/people";

test("J-S7 Membuat task lepas untuk diri sendiri", async ({ j, page }) => {
  await j.login("staff");
  const title = `${j.uid("task lepas")} ${j.project}`;
  const main = page.getByRole("main");
  const dialog = page.getByRole("dialog", { name: "Create task" });

  await j.step(1, "Klik Create task", async () => {
    await main.getByRole("button", { name: "Create task" }).click();
    await expect(dialog).toBeVisible();
  });

  await j.step(2, "Isi judul dan pilih tenggat hari ini di date picker", async () => {
    await dialog.getByRole("textbox", { name: "Title" }).fill(title);
    await expect(dialog.getByRole("button", { name: "Remove Dev Staff" })).toBeVisible();
    await dialog.getByRole("button", { name: "Choose date" }).click();
    await page.getByRole("button", { name: /^Today, / }).click();
    await expect(dialog.getByRole("textbox", { name: "Due date" })).not.toHaveValue("");
  });

  await j.step(3, "Simpan task", async () => {
    await dialog.getByRole("button", { name: "Create task" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("dialog", { name: `Task “${title}” created` })).toBeVisible();
    await expect(main.getByRole("combobox", { name: "Due" })).toHaveText(/Today/);
    const card = main.getByRole("region", { name: "Tasks", exact: true }).getByRole("article").filter({ hasText: title });
    await expect(card).toBeVisible();
    await expect(card.locator("time")).toBeVisible();
    await expect(card.getByText("Today", { exact: true })).toBeVisible();
  });

  await j.step(4, "Buka task dari toast \"Open task\"", async () => {
    await page.getByRole("dialog", { name: `Task “${title}” created` }).getByRole("button", { name: "Open task" }).click();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(main.getByText("Dev Staff").first()).toBeVisible();
    await expect(main.getByText("To do", { exact: true }).first()).toBeVisible();
    await expect(main.getByRole("definition").filter({ hasText: "Today" })).toBeVisible();
  });

  await j.step(5, "Muat ulang: task tetap ada", async () => {
    await j.reload();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(main.getByText("To do", { exact: true }).first()).toBeVisible();
    await expect(picSummary(main)).toHaveText("PIC: Dev Staff");
  });
});
