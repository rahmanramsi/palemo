import { setStatusInDetail, taskStatusControl } from "../lib/detail";
import { expect, test } from "../lib/journey";
import { chooseMore } from "../lib/new-work";
import { backLink, backToBoard, boardCard, chooseBoardMenu, laneCard as card, laneCards as cards, lane as column, openTaskDetail, openTasks, searchTasks, taskDetail, tasksBoard } from "../lib/tasks";

test("J-S11 Membuat kartu langsung di kolom, memberi label, membukanya di detail, lalu mengarsipkannya", async ({ j, page }) => {
  const label = j.uid("label S11");
  const title = `${j.uid("kartu S11")} ${j.project}`;
  const notifications = page.getByRole("region", { name: "Notifications" });

  await j.login("supervisor", { as: "Supervisor (persiapan label)" });

  await j.step(1, "Supervisor: Tasks › More › Labels › Add label", async () => {
    await openTasks(j);
    await chooseBoardMenu(page, "Manage labels");
    const dialog = page.getByRole("dialog", { name: "Labels" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("textbox", { name: "Name" }).fill(label);
    await dialog.getByRole("button", { name: "Add label" }).click();
    await expect(dialog.getByText(label, { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  });

  await j.login("staff");

  await j.step(2, "Staff: Tasks › cari judul › + di kolom In review, Enter, lalu Esc", async () => {
    await openTasks(j);
    await searchTasks(page, title);
    await column(page, "In review").getByRole("button", { name: "Add card to In review", exact: true }).click();
    const composer = column(page, "In review").getByRole("textbox", { name: "Card title in In review" });
    await expect(composer).toBeFocused();
    await composer.fill(title);
    await composer.press("Enter");
    await expect(card(page, "In review", title)).toBeVisible();
    await expect(composer).toHaveValue("");
    await composer.press("Escape");
    await expect(composer).toBeHidden();
    await expect(cards(page, "In review").last()).toContainText(title);
  });

  await j.step(3, "Buka kartu: halaman Detail task terbuka dengan Tasks di jejak navigasi, review sudah diajukan", async () => {
    const detail = await openTaskDetail(page, title);
    await expect(backLink(page)).toHaveAccessibleName("Tasks");
    await expect(taskStatusControl(detail)).toHaveAccessibleName("Status: In review");
    await expect(detail.getByRole("note").filter({ hasText: "Submission #1" })).toContainText("Dev Staff");
  });

  await j.step(4, "Add property › Labels › centang label: label tampil di Detail task; kembali ke papan dengan fokus di kartu", async () => {
    const detail = taskDetail(page, title);
    await expect(detail).toBeVisible();
    await expect(detail.getByRole("button", { name: "Add label" })).toHaveCount(0);
    await detail.getByRole("button", { name: "Add property" }).click();
    await page.getByRole("menuitem", { name: "Labels", exact: true }).click();
    await page.getByRole("checkbox", { name: label }).or(page.getByLabel(label)).first().click();
    await page.keyboard.press("Escape");
    await expect(detail.getByText(label, { exact: true }).first()).toBeVisible();
    await backToBoard(page, title);
    await expect(boardCard(page, title).getByRole("link", { name: title, exact: true })).toBeFocused();
  });

  await j.step(5, "Buka kartu lagi: label tersimpan; Status › Done", async () => {
    const detail = await openTaskDetail(page, title);
    await expect(detail.getByText(label, { exact: true }).first()).toBeVisible();
    await setStatusInDetail(detail, "Done");
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(notifications.getByRole("dialog", { name: "Moved to Done" })).toBeVisible();
    await backToBoard(page, title);
    await expect(card(page, "Done", title)).toBeVisible();
  });

  await j.step(6, "Buka kartu › More › Archive task: kartu hilang dari Done", async () => {
    const detail = await openTaskDetail(page, title);
    await chooseMore(detail, "Archive task");
    await expect(notifications.getByRole("dialog", { name: "Archived" })).toBeVisible();
    await backToBoard(page, title);
    await expect(card(page, "Done", title)).toHaveCount(0);
  });

  await j.step(7, "Muat ulang › More › Archive: kartu ada di Archived cards dengan tombol Restore", async () => {
    await j.reload();
    await expect(tasksBoard(page)).toBeVisible();
    await expect(card(page, "Done", title)).toHaveCount(0);
    await chooseBoardMenu(page, "Open archive");
    const archive = page.getByRole("dialog", { name: "Archived cards" });
    await expect(archive).toBeVisible();
    await expect(archive.getByRole("link", { name: title })).toBeVisible();
    await expect(archive.getByRole("button", { name: `Restore ${title}` })).toBeVisible();
  });
});
