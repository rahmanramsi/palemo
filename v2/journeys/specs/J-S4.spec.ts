import { expect, test } from "../lib/journey";

test("J-S4 Mengerjakan checklist", { tag: "@mobile" }, async ({ j, page }) => {
  await j.login("staff");
  const title = `${j.uid("checklist")} ${j.project}`;
  const main = page.getByRole("main");
  const checklist = main.getByRole("region", { name: "Checklist" });
  const itemA = "JRN item satu";
  const itemB = "JRN item dua";

  await j.step(1, "Buat task JRN lalu buka dari toast", async () => {
    await main.getByRole("button", { name: "Create task" }).click();
    const dialog = page.getByRole("dialog", { name: "Create task" });
    await dialog.getByRole("textbox", { name: "Title" }).fill(title);
    await dialog.getByRole("button", { name: "Create task" }).click();
    await page.getByRole("dialog", { name: `Task “${title}” created` }).getByRole("button", { name: "Open task" }).click();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
  });

  await j.step(2, "Tambah dua item checklist", async () => {
    for (const item of [itemA, itemB]) {
      await checklist.getByRole("textbox", { name: "New checklist item" }).fill(item);
      await checklist.getByRole("button", { name: "Add checklist item" }).click();
      await expect(checklist.getByRole("checkbox", { name: item })).toBeVisible();
    }
    await expect(checklist.getByText("0 of 2 done")).toBeVisible();
  });

  await j.step(3, "Centang item pertama", async () => {
    await checklist.getByRole("checkbox", { name: itemA }).click();
    await expect(checklist.getByRole("checkbox", { name: itemA })).toBeChecked();
    await expect(checklist.getByText("1 of 2 done")).toBeVisible();
  });

  await j.step(4, "Hapus item kedua lalu Undo dari toast", async () => {
    await checklist.getByRole("button", { name: `Delete “${itemB}”` }).click();
    await expect(checklist.getByRole("checkbox", { name: itemB })).toBeHidden();
    await page.getByRole("dialog", { name: "Checklist item deleted" }).getByRole("button", { name: "Undo" }).click();
    await expect(checklist.getByRole("checkbox", { name: itemB })).toBeVisible();
  });

  await j.step(5, "Muat ulang: centang dan item yang di-Undo tetap ada", async () => {
    await j.reload();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(checklist.getByRole("checkbox", { name: itemA })).toBeChecked();
    await expect(checklist.getByRole("checkbox", { name: itemB })).toBeVisible();
    await expect(checklist.getByRole("checkbox", { name: itemB })).not.toBeChecked();
    await expect(checklist.getByText("1 of 2 done")).toBeVisible();
  });
});
