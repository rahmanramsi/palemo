import { taskStatusControl } from "../lib/detail";
import { definitionOf } from "../lib/facts";
import { expect, test } from "../lib/journey";
import { dragCard } from "../lib/staff-work-board";
import { backToBoard, boardCard, laneCard as card, lane, openTaskDetail, openTasks, searchTasks } from "../lib/tasks";

test("J-S16 Memindahkan task tanpa PIC yang wajib review ke kolom mana pun tanpa tertahan", async ({ j, page }) => {
  await j.login("staff");
  const title = `${j.uid("kartu S16")} ${j.project}`;
  const main = page.getByRole("main");
  const dialog = page.getByRole("dialog", { name: "Create task" });
  const notifications = page.getByRole("region", { name: "Notifications" });
  const dragTo = async (status: string) => dragCard(page, boardCard(page, title), lane(page, status).getByRole("heading", { level: 3 }), "bottom");

  await j.step(1, "Tasks › Create task tanpa PIC dengan Requires review, lalu Open task di toast: Detail task menandai Review Required", async () => {
    await openTasks(j);
    await main.getByRole("button", { name: "Create task" }).click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole("textbox", { name: "Title" }).fill(title);
    await dialog.getByRole("button", { name: "Remove Dev Staff" }).click();
    await dialog.getByRole("checkbox", { name: "Requires review" }).check();
    await dialog.getByRole("button", { name: "Create task" }).click();
    await expect(dialog).toBeHidden();
    await page.getByRole("dialog", { name: `Task “${title}” created` }).getByRole("button", { name: "Open task" }).click();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(main.getByText("No PIC", { exact: true })).toBeVisible();
    await expect(definitionOf(main, "Review")).toHaveText("Required");
  });

  await j.step(2, "Kembali ke Tasks, cari judul: kartu di To do", async () => {
    await openTasks(j);
    await searchTasks(page, title);
    await expect(card(page, "To do", title)).toBeVisible();
  });

  await j.step(3, "Seret ke In review tanpa PIC: review diajukan", async () => {
    await dragTo("In review");
    await expect(notifications.getByRole("dialog", { name: "Submitted for review" })).toBeVisible();
    await expect(card(page, "In review", title)).toBeVisible();
    await expect(card(page, "To do", title)).toHaveCount(0);
  });

  await j.step(4, "Seret ke In progress: kartu keluar dari In review tanpa menunggu reviewer", async () => {
    await dragTo("In progress");
    await expect(notifications.getByRole("dialog", { name: "Moved to In progress" })).toBeVisible();
    await expect(card(page, "In progress", title)).toBeVisible();
    await expect(card(page, "In review", title)).toHaveCount(0);
  });

  await j.step(5, "Seret ke Done tanpa dialog: kartu di Done tanpa penanda persetujuan", async () => {
    await dragTo("Done");
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(notifications.getByRole("dialog", { name: "Moved to Done" })).toBeVisible();
    await expect(card(page, "Done", title)).toBeVisible();
    await expect(card(page, "Done", title)).not.toContainText("Not yet approved");
  });

  await j.step(6, "Buka kartu: status Done, percakapan berisi Submission #1 dan Submission withdrawn", async () => {
    const detail = await openTaskDetail(page, title);
    await expect(taskStatusControl(detail)).toHaveAccessibleName("Status: Done");
    const history = detail.getByRole("region", { name: "Conversation" });
    await expect(history.getByText(/Submission withdrawn/).first()).toBeVisible();
    await expect(history.getByText(/Submission #1/).first()).toBeVisible();
    await backToBoard(page, title);
  });

  await j.step(7, "Seret ke To do: task Done dibuka kembali tanpa langkah lain", async () => {
    await dragTo("To do");
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(notifications.getByRole("dialog", { name: "Moved to To do" })).toBeVisible();
    await expect(card(page, "To do", title)).toBeVisible();
    await expect(card(page, "Done", title)).toHaveCount(0);
  });
});
