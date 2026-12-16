import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../lib/journey";
import { laneCard as card, laneCards as cards, lane as column, openTasks, showAssignedToMe, tasksBoard } from "../lib/tasks";

test("J-S10 Menggeser task sendiri di papan Tasks sampai Done tanpa review", async ({ j, page }) => {
  await j.login("staff");
  const title = `${j.uid("kartu S10")} ${j.project}`;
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

  await j.step(2, "Assigned to me: kartu baru ada di bawah kolom To do", async () => {
    await showAssignedToMe(page);
    const todo = column(page, "To do");
    while (!(await card(page, "To do", title).count())) {
      const more = todo.getByRole("button", { name: "Load more" });
      await expect(more.or(card(page, "To do", title)).first()).toBeVisible();
      if (await more.isVisible()) await more.click();
    }
    await expect(card(page, "To do", title)).toBeVisible();
  });

  await j.step(3, "Seret kartu ke kolom In progress", async () => {
    await card(page, "To do", title).scrollIntoViewIfNeeded();
    await card(page, "To do", title).dragTo(column(page, "In progress").getByRole("heading", { level: 3 }));
    await expect(notifications.getByText("Moved to In progress").first()).toBeVisible();
    await expect(card(page, "In progress", title)).toBeVisible();
    await expect(card(page, "To do", title)).toHaveCount(0);
  });

  await j.step(4, "Move to… › Bottom of column lalu Top of column: kartu pindah ke urutan pertama In progress", async () => {
    await menu(page, title).click();
    await page.getByRole("menuitem", { name: "Bottom of column", exact: true }).click();
    await expect(cards(page, "In progress").last()).toContainText(title);
    await menu(page, title).click();
    await page.getByRole("menuitem", { name: "Top of column", exact: true }).click();
    await expect(cards(page, "In progress").first()).toContainText(title);
  });

  await j.step(5, "Muat ulang: urutan pertama di In progress tetap", async () => {
    await j.reload();
    await expect(tasksBoard(page)).toBeVisible();
    await expect(cards(page, "In progress").first()).toContainText(title);
  });

  await j.step(6, "Move to… › Done tanpa review: kartu pindah ke Done", async () => {
    await menu(page, title).click();
    await expect(page.getByRole("menuitem", { name: "In review", exact: true })).toBeVisible();
    await page.getByRole("menuitem", { name: "Done", exact: true }).click();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(notifications.getByText("Moved to Done").first()).toBeVisible();
    await expect(card(page, "Done", title)).toBeVisible();
    await expect(card(page, "In progress", title)).toHaveCount(0);
  });

  await j.step(7, "Muat ulang lalu buka kartu di sheet: status Done, review Not required", async () => {
    await j.reload();
    await expect(card(page, "Done", title)).toBeVisible();
    await card(page, "Done", title).getByRole("link", { name: title, exact: true }).click();
    const sheet = page.getByRole("dialog", { name: title });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByText("Done", { exact: true }).first()).toBeVisible();
    await expect(sheet.getByText("Not required", { exact: true }).first()).toBeVisible();
  });
});

function menu(page: Page, title: string): Locator {
  return page.getByRole("button", { name: `Move ${title} to…` });
}
