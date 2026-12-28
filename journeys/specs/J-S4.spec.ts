import { setStatusInDetail } from "../lib/detail";
import { definitionOf } from "../lib/facts";
import { expect, test } from "../lib/journey";

test("J-S4 Mengerjakan sub-tugas", { tag: "@mobile" }, async ({ j, page }) => {
  await j.login("staff");
  const title = `${j.uid("subtugas")} ${j.project}`;
  const main = page.getByRole("main");
  const subtasks = main.getByRole("region", { name: "Sub-tasks" });
  const itemA = `${j.uid("sub satu")} ${j.project}`;
  const itemB = `${j.uid("sub dua")} ${j.project}`;
  const row = (name: string) => subtasks.getByRole("listitem").filter({ hasText: name });

  await j.step(1, "Buat task JRN lalu buka dari toast", async () => {
    await main.getByRole("button", { name: "Create task" }).click();
    const dialog = page.getByRole("dialog", { name: "Create task" });
    await dialog.getByRole("textbox", { name: "Title" }).fill(title);
    await dialog.getByRole("button", { name: "Create task" }).click();
    await page.getByRole("dialog", { name: `Task “${title}” created` }).getByRole("button", { name: "Open task" }).click();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
  });

  await j.step(2, "Tambah dua sub-tugas", async () => {
    await subtasks.getByRole("button", { name: "Add sub-task" }).click();
    for (const item of [itemA, itemB]) {
      await subtasks.getByRole("textbox", { name: "Sub-task title" }).fill(item);
      await subtasks.getByRole("button", { name: "Add sub-task" }).click();
      await expect(row(item)).toBeVisible();
    }
    await expect(subtasks.getByText("0 of 2 done")).toBeVisible();
  });

  await j.step(3, "Buka sub-tugas pertama lalu pindahkan ke Done", async () => {
    await row(itemA).getByRole("link", { name: itemA }).click();
    await expect(main.getByRole("heading", { level: 1, name: itemA })).toBeVisible();
    await setStatusInDetail(main, "Done");
  });

  await j.step(4, "Kembali ke induk lewat tautan induk: progres 1 dari 2", async () => {
    const parent = definitionOf(main, "Parent");
    await parent.getByRole("link", { name: new RegExp(`^[A-Z][A-Z0-9]*-\\d+ ${title}$`) }).click();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(row(itemA)).toContainText("Done");
    await expect(subtasks.getByText("1 of 2 done")).toBeVisible();
  });

  await j.step(5, "Muat ulang: sub-tugas dan progres tetap", async () => {
    await j.reload();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(row(itemA)).toContainText("Done");
    await expect(row(itemB)).toContainText("To do");
    await expect(subtasks.getByText("1 of 2 done")).toBeVisible();
  });
});
