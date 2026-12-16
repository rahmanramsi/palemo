import { expect, test } from "../lib/journey";
import { findMyTask, laneCard, openTaskPage, openTasks } from "../lib/tasks";

test("J-S15 Membuat task harian berulang lalu menghentikan serinya", async ({ j, page }) => {
  await j.login("staff");
  const title = `${j.uid("laporan harian")} ${j.project}`;
  const main = page.getByRole("main");
  const create = page.getByRole("dialog", { name: "Create task" });
  const toast = page.getByRole("dialog", { name: "Recurring task created" });

  await j.step(1, "Klik Create task", async () => {
    await main.getByRole("button", { name: "Create task" }).click();
    await expect(create).toBeVisible();
  });

  await j.step(2, "Isi judul dan pilih Repeat Daily", async () => {
    await create.getByRole("textbox", { name: "Title" }).fill(title);
    await expect(create.getByRole("button", { name: "Remove Dev Staff" })).toBeVisible();
    await create.getByRole("combobox", { name: "Repeat" }).click();
    await page.getByRole("option", { name: "Daily", exact: true }).click();
    await expect(create.getByRole("combobox", { name: "Repeat" })).toHaveText(/Daily/);
    await expect(create.getByRole("textbox", { name: "Starts" })).not.toHaveValue("");
    await expect(create.getByRole("combobox", { name: "Due" })).toHaveText(/Same day/);
    await expect(create.getByRole("textbox", { name: "Due date" })).toHaveCount(0);
  });

  await j.step(3, "Simpan: task hari ini muncul di To do", async () => {
    await create.getByRole("button", { name: "Create task" }).click();
    await expect(create).toBeHidden();
    await expect(toast).toBeVisible();
    await findMyTask(page, title);
    await expect(laneCard(page, "To do", title)).toHaveCount(1);
  });

  await j.step(4, "Buka task: penanda Repeats daily", async () => {
    await openTaskPage(page, title);
    await expect(main.getByRole("button", { name: "Repeats daily", exact: true })).toBeVisible();
  });

  await j.step(5, "Tasks › Recurring: buka seri", async () => {
    await openTasks(j);
    await main.getByRole("button", { name: "Recurring", exact: true }).click();
    const list = page.getByRole("dialog", { name: "Recurring series" });
    await expect(list).toBeVisible();
    await list.getByRole("button", { name: new RegExp(title) }).click();
    const series = page.getByRole("dialog", { name: title });
    await expect(series).toBeVisible();
    await expect(series.getByText("Repeats daily", { exact: true })).toBeVisible();
  });

  await j.step(6, "Stop series dan konfirmasi", async () => {
    const series = page.getByRole("dialog", { name: title });
    await series.getByRole("button", { name: "Stop series" }).click();
    const confirm = page.getByRole("alertdialog", { name: `Stop “${title}”?` });
    await confirm.getByRole("button", { name: "Stop series" }).click();
    await expect(confirm).toBeHidden();
    await expect(page.getByRole("dialog", { name: `Series “${title}” stopped` })).toBeVisible();
    await expect(series.getByText("Repeats daily · Ended", { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    const list = page.getByRole("dialog", { name: "Recurring series" });
    await expect(list).toBeVisible();
    await expect(list.getByRole("button", { name: new RegExp(title) })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(list).toBeHidden();
  });

  await j.step(7, "Muat ulang dan buka task: seri berakhir, task tetap ada", async () => {
    await j.reload();
    await findMyTask(page, title);
    await openTaskPage(page, title);
    await expect(main.getByRole("button", { name: "Repeats daily · Ended", exact: true })).toBeVisible();
  });
});
