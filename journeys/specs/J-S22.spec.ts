import { expect, test } from "../lib/journey";
import { createTaskOnBoard, TASK_NUMBER } from "../lib/new-work";
import { boardCard, chooseView, expectTasksPage, findMyTask, openTaskDetail, searchTasks, tasksBoard } from "../lib/tasks";

test("J-S22 Menemukan task lewat nomornya di Search", { tag: "@mobile" }, async ({ j, page }) => {
  await j.login("staff");
  const main = page.getByRole("main");
  const title = `${j.uid("nomor")} ${j.project}`;
  let key = "";

  await j.step(1, "Tasks: buat task, catat nomor di kartunya", async () => {
    await expectTasksPage(page);
    await createTaskOnBoard(page, title);
    const card = await findMyTask(page, title);
    const number = card.getByText(TASK_NUMBER).first();
    await expect(number).toBeVisible();
    key = (await number.innerText()).trim();
    expect(key).toMatch(/^OPE-\d+$/);
  });

  await j.step(2, "Tasks › All tasks, Search nomor task: tepat satu kartu", async () => {
    await chooseView(page, "All tasks");
    await searchTasks(page, key);
    const cards = tasksBoard(page).getByRole("article");
    await expect(cards).toHaveCount(1);
    await expect(boardCard(page, title)).toHaveCount(1);
    await expect(boardCard(page, title).getByText(key, { exact: true })).toBeVisible();
  });

  await j.step(3, "Buka kartu: nomor di bilah atas Detail task", async () => {
    const detail = await openTaskDetail(page, title);
    await expect(detail.getByText(key, { exact: true }).first()).toBeVisible();
  });

  await j.step(4, "Muat ulang: Detail task tetap menampilkan nomor yang sama", async () => {
    await j.reload();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(main.getByText(key, { exact: true }).first()).toBeVisible();
  });
});
