import { expect, test } from "../lib/journey";
import { createTaskOnBoard, toast } from "../lib/new-work";
import { picSummary } from "../lib/people";
import { setStatusInDetail, taskStatusControl } from "../lib/detail";
import { choosePic } from "../lib/task-fields";
import { expectTasksPage } from "../lib/tasks";

test("J-S21 Mengurungkan pindah status dan ganti PIC lewat toast Undo", async ({ j, page }) => {
  await j.login("staff");
  const main = page.getByRole("main");
  const title = `${j.uid("urungkan")} ${j.project}`;

  await j.step(1, "Tasks: buat task, buka dari toast \"Open task\"", async () => {
    await expectTasksPage(page);
    await createTaskOnBoard(page, title);
    const openTask = toast(page, `Task “${title}” created`).getByRole("button", { name: "Open task" });
    await expect(openTask).toBeVisible();
    await openTask.click();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(taskStatusControl(main)).toHaveAccessibleName("Status: To do");
    await expect(picSummary(main)).toHaveText("PIC: Dev Staff");
  });

  await j.step(2, "Status › In progress, lalu Undo di toast", async () => {
    await setStatusInDetail(main, "In progress");
    const moved = toast(page, "Moved to In progress");
    await expect(moved).toBeVisible();
    await moved.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(moved).toBeHidden();
    await expect(taskStatusControl(main)).toHaveAccessibleName("Status: To do");
  });

  await j.step(3, "Muat ulang: status tetap To do", async () => {
    await j.reload();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(taskStatusControl(main)).toHaveAccessibleName("Status: To do");
  });

  await j.step(4, "Klik PIC di Detail task: pilih Dev Supervisor, langsung tersimpan, lalu Undo di toast", async () => {
    await choosePic(main, "Dev Supervisor");
    await expect(picSummary(main)).toHaveText("PIC: Dev Supervisor");
    const changed = toast(page, "PIC changed");
    await expect(changed).toBeVisible();
    await changed.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(changed).toBeHidden();
    await expect(picSummary(main)).toHaveText("PIC: Dev Staff");
  });

  await j.step(5, "Muat ulang: PIC tetap Dev Staff dan status To do", async () => {
    await j.reload();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(picSummary(main)).toHaveText("PIC: Dev Staff");
    await expect(taskStatusControl(main)).toHaveAccessibleName("Status: To do");
  });
});
