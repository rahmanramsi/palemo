import type { Page } from "@playwright/test";
import { momentText } from "../lib/calendar";
import { expect, test } from "../lib/journey";
import {
  chooseInboxTab,
  createOwnTask,
  inboxRow,
  inboxRows,
  expectInboxTab,
  openNotificationsPage,
  pickSnooze,
  rowAction,
  rowLink,
  snoozeRow,
  supervisorComments,
  bellUnread,
  tabUnread,
  toast,
} from "../lib/new-inbox";
import { openSecondUser, type SecondUser } from "../lib/second-user";
import { expectTasksPage } from "../lib/tasks";

const LIVE_UPDATE_TIMEOUT_MS = 10_000;

test("J-S20 Menunda task dari Notifications dan dari Detail task", async ({ j, page, browser, baseURL }) => {
  const title = `${j.uid("tunda")} ${j.project}`;
  const main = page.getByRole("main");
  let second: SecondUser | undefined;
  let sup: Page;
  let unreadAtStart = 0;
  let unreadBefore = 0;

  const returnsAt = (when: string) => inboxRow(page, title).locator("time").filter({ hasText: `Returns ${momentText(when)}`, visible: true });

  try {
    await j.login("staff");

    await j.step(1, "Staff: Create task untuk diri sendiri", async () => {
      await expectTasksPage(page);
      await createOwnTask(page, title);
      unreadAtStart = await bellUnread(j);
    });

    await j.step(2, "Supervisor (jendela kedua): Tasks › buka task › komentar dengan @Dev Staff", async () => {
      second = await openSecondUser(browser, baseURL, "supervisor");
      sup = second.page;
      await supervisorComments(sup, title, "JRN tunda", true);
    });

    let oneHour = "";
    await j.step(3, "Staff: lonceng › View all › menu ⋯ baris task › Snooze › 1 hour", async () => {
      await openNotificationsPage(j);
      await chooseInboxTab(page, "Inbox");
      const row = inboxRow(page, title);
      await expect(row).toHaveCount(1, { timeout: LIVE_UPDATE_TIMEOUT_MS });
      await expect(rowLink(row)).toHaveAccessibleName(/\bUnread\b/);
      await expect.poll(() => tabUnread(page), { timeout: LIVE_UPDATE_TIMEOUT_MS }).toBe(unreadAtStart + 1);
      unreadBefore = unreadAtStart + 1;
      oneHour = await snoozeRow(row, title, "1 hour");
      await expect(inboxRow(page, title)).toHaveCount(0);
      await expect.poll(() => tabUnread(page)).toBe(unreadBefore - 1);
    });

    await j.step(4, "Tab Snoozed: baris task dengan waktu Returns; muat ulang", async () => {
      await chooseInboxTab(page, "Snoozed");
      await expect(returnsAt(oneHour)).toBeVisible();
      await j.reload();
      await expectInboxTab(page, "Snoozed");
      await expect(returnsAt(oneHour)).toBeVisible();
    });

    await j.step(5, "Menu ⋯ baris task › Return now: task kembali di atas tab Inbox, belum dibaca", async () => {
      await rowAction(inboxRow(page, title), title, "Return now");
      await expect(inboxRow(page, title)).toHaveCount(0);
      await chooseInboxTab(page, "Inbox");
      const first = rowLink(inboxRows(page).first());
      await expect(first).toHaveAccessibleName(new RegExp(`^${escapeRe(title)} Unread\\b.*Snooze ended`));
      await expect.poll(() => tabUnread(page)).toBe(unreadBefore);
    });

    let threeHours = "";
    await j.step(6, "Buka baris task › Detail task › More › Snooze task › 3 hours; muat ulang", async () => {
      await rowLink(inboxRow(page, title)).click();
      await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
      await expect(main.getByRole("article", { name: "Comment: Dev Supervisor" }).first()).toBeInViewport();
      await j.settle();
      await main.getByRole("button", { name: "More", exact: true }).first().click();
      await page.getByRole("menuitem", { name: "Snooze task", exact: true }).click();
      threeHours = await pickSnooze(page, "3 hours");
      await expect(main.getByText(`Snoozed until ${threeHours}`)).toBeVisible();
      await j.reload();
      await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
      await expect(main.getByText(`Snoozed until ${threeHours}`)).toBeVisible();
    });

    await j.step(7, "Lonceng › View all › tab Snoozed: Returns sama dengan penanda; Return now", async () => {
      await openNotificationsPage(j);
      await chooseInboxTab(page, "Snoozed");
      await expect(returnsAt(threeHours)).toBeVisible();
      await rowAction(inboxRow(page, title), title, "Return now");
      await expect(inboxRow(page, title)).toHaveCount(0);
      await chooseInboxTab(page, "Inbox");
      await expect(rowLink(inboxRows(page).first())).toHaveAccessibleName(new RegExp(`^${escapeRe(title)} .*Snooze ended`));
    });

    await j.step(8, "Menu ⋯ baris task › Snooze › 1 day, lalu Undo di toast dalam 10 detik; muat ulang", async () => {
      const wasUnread = /\bUnread\b/.test(await rowLink(inboxRow(page, title)).ariaSnapshot());
      await snoozeRow(inboxRow(page, title), title, "1 day");
      await expect(inboxRow(page, title)).toHaveCount(0);
      const undo = toast(page, "Snoozed").getByRole("button", { name: "Undo" });
      await expect(undo).toBeVisible();
      await undo.click();
      await expect(inboxRow(page, title)).toHaveCount(1);
      const link = rowLink(inboxRow(page, title));
      if (wasUnread) await expect(link).toHaveAccessibleName(/\bUnread\b/);
      else await expect(link).not.toHaveAccessibleName(/\bUnread\b/);
      await j.reload();
      await expect(inboxRow(page, title)).toHaveCount(1);
      await chooseInboxTab(page, "Snoozed");
      await expect(inboxRow(page, title)).toHaveCount(0);
    });
  } finally {
    await second?.close();
  }
});

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
