import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../lib/journey";
import { laneCard as card, laneCards as cards, lane as column, openTasks, tasksBoard } from "../lib/tasks";

test("J-S11 Membuat kartu langsung di kolom, memberi label, membukanya di sheet, lalu mengarsipkannya", async ({ j, page }) => {
  const label = j.uid("label S11");
  const title = `${j.uid("kartu S11")} ${j.project}`;
  const main = page.getByRole("main");
  const notifications = page.getByRole("region", { name: "Notifications" });

  await j.login("supervisor", { as: "Supervisor (persiapan label)" });

  await j.step(1, "Supervisor: Tasks › Labels › Add label", async () => {
    await openTasks(j);
    await main.getByRole("button", { name: "Labels", exact: true }).click();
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

  await j.step(2, "Staff: Tasks › Add card di To do, Enter, lalu Esc", async () => {
    await openTasks(j);
    await column(page, "To do").getByRole("button", { name: "Add card to To do" }).click();
    const composer = column(page, "To do").getByRole("textbox", { name: "Card title in To do" });
    await expect(composer).toBeFocused();
    await composer.fill(title);
    await composer.press("Enter");
    await expect(card(page, "To do", title)).toBeVisible();
    await expect(composer).toHaveValue("");
    await composer.press("Escape");
    await expect(composer).toBeHidden();
    await expect(cards(page, "To do").last()).toContainText(title);
  });

  await j.step(3, "Buka kartu: detail tampil di sheet di atas papan, URL berisi task", async () => {
    await card(page, "To do", title).getByRole("link", { name: title, exact: true }).click();
    const sheet = page.getByRole("dialog", { name: title });
    await expect(sheet).toBeVisible();
    await expect(page).toHaveURL(/[?&]task=/);
    await expect(sheet.getByRole("link", { name: "Open full page" })).toBeVisible();
    await expect(tasksBoard(page)).toBeAttached();
  });

  await j.step(4, "Sheet › Add label › centang label, tutup: label tampil di sheet dan kartu", async () => {
    const sheet = page.getByRole("dialog", { name: title });
    await sheet.getByRole("button", { name: "Add label" }).click();
    await page.getByRole("checkbox", { name: label }).or(page.getByLabel(label)).first().click();
    await page.keyboard.press("Escape");
    await expect(sheet.getByText(label, { exact: true }).first()).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(page).not.toHaveURL(/[?&]task=/);
    await expect(card(page, "To do", title).getByText(label, { exact: true })).toBeVisible();
  });

  await j.step(5, "Move to… › Done tanpa review", async () => {
    await menu(page, title).click();
    await page.getByRole("menuitem", { name: "Done", exact: true }).click();
    await expect(notifications.getByText("Moved to Done").first()).toBeVisible();
    await expect(card(page, "Done", title)).toBeVisible();
  });

  await j.step(6, "Move to… › Archive: kartu hilang dari Done, status tetap Done", async () => {
    await menu(page, title).click();
    await page.getByRole("menuitem", { name: "Archive", exact: true }).click();
    await expect(notifications.getByText("Archived").first()).toBeVisible();
    await expect(card(page, "Done", title)).toHaveCount(0);
  });

  await j.step(7, "Muat ulang › Archive: kartu ada di Archived cards dengan tombol Restore", async () => {
    await j.reload();
    await expect(tasksBoard(page)).toBeVisible();
    await expect(card(page, "Done", title)).toHaveCount(0);
    await main.getByRole("button", { name: "Archive", exact: true }).click();
    const archive = page.getByRole("dialog", { name: "Archived cards" });
    await expect(archive).toBeVisible();
    await expect(archive.getByRole("link", { name: title })).toBeVisible();
    await expect(archive.getByRole("button", { name: `Restore ${title}` })).toBeVisible();
  });
});

function menu(page: Page, title: string): Locator {
  return page.getByRole("button", { name: `Move ${title} to…` });
}
