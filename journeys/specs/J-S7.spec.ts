import { taskStatusControl } from "../lib/detail";
import { expect, test } from "../lib/journey";
import { picSummary } from "../lib/people";
import { chooseDue, expectTasksPage, findMyTask, laneCard, openTaskDetail } from "../lib/tasks";

test("J-S7 Membuat task lepas untuk diri sendiri", async ({ j, page }) => {
  await j.login("staff");
  const title = `${j.uid("task lepas")} ${j.project}`;
  const main = page.getByRole("main");
  const dialog = page.getByRole("dialog", { name: "Create task" });
  let dueIso = "";

  await j.step(1, "Klik Create task", async () => {
    await main.getByRole("button", { name: "Create task" }).click();
    await expect(dialog).toBeVisible();
  });

  await j.step(2, "Isi judul dan pilih tenggat hari ini di date picker", async () => {
    await dialog.getByRole("textbox", { name: "Title" }).fill(title);
    await expect(dialog.getByRole("button", { name: "Remove Dev Staff" })).toBeVisible();
    await dialog.getByRole("button", { name: "Choose date" }).click();
    await page.getByRole("button", { name: /^Today, / }).click();
    const due = dialog.getByRole("textbox", { name: "Due date" });
    await expect(due).not.toHaveValue("");
    const picked = new Date(`${await due.inputValue()} 12:00`);
    expect(Number.isNaN(picked.getTime()), "tanggal terbaca").toBe(false);
    dueIso = `${picked.getFullYear()}-${String(picked.getMonth() + 1).padStart(2, "0")}-${String(picked.getDate()).padStart(2, "0")}`;
  });

  await j.step(3, "Simpan task", async () => {
    await dialog.getByRole("button", { name: "Create task" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("dialog", { name: `Task “${title}” created` })).toBeVisible();
    await expectTasksPage(page);
    await chooseDue(page, "Due today");
    const card = await findMyTask(page, title);
    await expect(laneCard(page, "To do", title)).toHaveCount(1);
    await expect(card.locator("time")).toBeVisible();
    await expect(card.locator("time")).toHaveAttribute("datetime", dueIso);
    await expect(card.locator("time")).toContainText("Today");
  });

  await j.step(4, "Buka task dari toast \"Open task\" atau dari kartunya", async () => {
    const openTask = page.getByRole("dialog", { name: `Task “${title}” created` }).getByRole("button", { name: "Open task" });
    if (await openTask.isVisible().catch(() => false)) await openTask.click();
    else await openTaskDetail(page, title);
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(main.getByText("Dev Staff").first()).toBeVisible();
    await expect(main.getByText(/^[A-Z][A-Z0-9]*-\d+$/).first()).toBeVisible();
    await expect(taskStatusControl(main)).toHaveAccessibleName("Status: To do");
    await expect(main.getByRole("button", { name: "Submit for review", exact: true })).toBeVisible();
    await expect(main.getByRole("definition").locator(`time[datetime="${dueIso}"]`).first()).not.toContainText("Today");
    await expect(main.getByRole("definition").locator(`time[datetime="${dueIso}"]`).first()).toBeVisible();
  });

  await j.step(5, "Muat ulang: task tetap ada", async () => {
    await j.reload();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(taskStatusControl(main)).toHaveAccessibleName("Status: To do");
    await expect(main.getByRole("button", { name: "Submit for review", exact: true })).toBeVisible();
    await expect(picSummary(main)).toHaveText("PIC: Dev Staff");
  });
});
