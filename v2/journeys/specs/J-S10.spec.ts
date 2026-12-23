import { openTaskDetailStatus, taskStatusControl } from "../lib/detail";
import { expect, test } from "../lib/journey";
import { addQuickCard, dragCard } from "../lib/staff-work-board";
import { backToBoard, laneCard as card, laneCards as cards, lane as column, openTaskDetail, openTasks, searchTasks, showAssignedToMe, tasksBoard } from "../lib/tasks";

test("J-S10 Menggeser task sendiri di papan Tasks sampai Done tanpa review", async ({ j, page }) => {
  await j.login("staff");
  const base = `${j.uid("kartu S10")} ${j.project}`;
  const title = base;
  const other = `${base} pembanding`;
  const main = page.getByRole("main");
  const dialog = page.getByRole("dialog", { name: "Create task" });
  const notifications = page.getByRole("region", { name: "Notifications" });

  await j.step(1, "Tasks › Create task tanpa Requires review", async () => {
    await openTasks(j);
    await main.getByRole("button", { name: "Create task" }).click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole("textbox", { name: "Title" }).fill(title);
    await expect(dialog.getByRole("button", { name: "Remove Dev Staff" })).toBeVisible();
    await expect(dialog.getByRole("checkbox", { name: "Requires review" })).not.toBeChecked();
    await dialog.getByRole("button", { name: "Create task" }).click();
    await expect(dialog).toBeHidden();
  });

  await j.step(2, "Assigned to me, cari judul: kartu baru ada di kolom To do", async () => {
    await showAssignedToMe(page);
    await searchTasks(page, base);
    await expect(card(page, "To do", title)).toBeVisible();
  });

  await j.step(3, "Tambah kartu pembanding lewat + di kolom In progress", async () => {
    await addQuickCard(page, "In progress", other);
    await expect(card(page, "In progress", other)).toBeVisible();
  });

  await j.step(4, "Seret kartu ke kolom In progress", async () => {
    await dragCard(page, card(page, "To do", title), column(page, "In progress").getByRole("heading", { level: 3 }), "bottom");
    await expect(notifications.getByRole("dialog", { name: "Moved to In progress" })).toBeVisible();
    await expect(card(page, "In progress", title)).toBeVisible();
    await expect(card(page, "To do", title)).toHaveCount(0);
  });

  await j.step(5, "Seret kartu ke urutan terakhir, lalu ke urutan pertama In progress", async () => {
    const inProgress = cards(page, "In progress");
    await expect(inProgress).toHaveCount(2);
    await dragCard(page, card(page, "In progress", title), card(page, "In progress", other), "bottom");
    await expect(inProgress.last()).toContainText(title);
    await dragCard(page, card(page, "In progress", title), card(page, "In progress", other), "top");
    await expect(inProgress.first()).toContainText(title);
  });

  await j.step(6, "Muat ulang: urutan pertama di In progress tetap", async () => {
    await j.reload();
    await expect(tasksBoard(page)).toBeVisible();
    await expect(cards(page, "In progress")).toHaveCount(2);
    await expect(cards(page, "In progress").first()).toContainText(title);
  });

  await j.step(7, "Buka kartu › Status › Done tanpa review: kartu pindah ke Done", async () => {
    const detail = await openTaskDetail(page, title);
    const menu = await openTaskDetailStatus(detail);
    for (const status of ["Backlog", "To do", "In review", "Blocked", "Done", "Rejected"]) {
      await expect(menu.getByRole("menuitemradio", { name: status, exact: true })).toBeVisible();
    }
    await menu.getByRole("menuitemradio", { name: "Done", exact: true }).click();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(notifications.getByRole("dialog", { name: "Moved to Done" })).toBeVisible();
    await expect(taskStatusControl(detail)).toHaveAccessibleName("Status: Done");
    await backToBoard(page, title);
    await expect(card(page, "Done", title)).toBeVisible();
    await expect(card(page, "In progress", title)).toHaveCount(0);
  });

  await j.step(8, "Muat ulang lalu buka kartu: status Done tanpa properti Review dan Reviewer", async () => {
    await j.reload();
    await expect(card(page, "Done", title)).toBeVisible();
    const detail = await openTaskDetail(page, title);
    await expect(taskStatusControl(detail)).toHaveAccessibleName("Status: Done");
    await expect(detail.getByRole("term").filter({ hasText: /^Reviewers?$/ })).toHaveCount(0);
    await expect(detail.getByRole("term").filter({ hasText: /^Review$/ })).toHaveCount(0);
  });
});
