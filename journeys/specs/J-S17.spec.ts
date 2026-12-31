import type { Page } from "@playwright/test";
import { expect, test } from "../lib/journey";
import {
  chooseInboxTab,
  bellUnread,
  closeNotifications,
  createOwnTask,
  inboxRow,
  inboxRows,
  expectInboxTab,
  openNotifications,
  openNotificationsPage,
  panelRow,
  panelRows,
  rowAction,
  rowLink,
  supervisorComments,
  tabUnread,
  toast,
} from "../lib/new-inbox";
import { openSecondUser, type SecondUser } from "../lib/second-user";
import { expectTasksPage } from "../lib/tasks";

const LIVE_UPDATE_TIMEOUT_MS = 10_000;

test("J-S17 Membaca, menandai belum dibaca, mengarsipkan, dan mengembalikan notifikasi", { tag: "@mobile" }, async ({ j, page, browser, baseURL }) => {
  const title = `${j.uid("kotak masuk")} ${j.project}`;
  const main = page.getByRole("main");
  let second: SecondUser | undefined;
  let sup: Page;
  let unreadAtStart = 0;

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
      await supervisorComments(sup, title, "JRN kotak masuk", true);
    });

    await j.step(3, "Staff: lonceng Notifications (di ponsel lewat Open navigation): baris task paling atas dan belum dibaca", async () => {
      const panel = await openNotifications(j);
      await expect(panelRow(panel, title)).toHaveCount(1, { timeout: LIVE_UPDATE_TIMEOUT_MS });
      await expect(panelRows(panel).first().getByRole("link")).toHaveAccessibleName(new RegExp(`^${escapeRe(title)} Unread\\b`));
      await expect(panel.getByRole("link", { name: "View all", exact: true })).toBeVisible();
      await closeNotifications(j);
      await expect
        .poll(() => bellUnread(j), { message: "lonceng menghitung yang belum dibaca", timeout: LIVE_UPDATE_TIMEOUT_MS })
        .toBe(unreadAtStart + 1);
    });

    await j.step(4, "Klik baris task di lonceng: Task detail terbuka dan baris tidak lagi belum dibaca", async () => {
      const panel = await openNotifications(j);
      await panelRow(panel, title).getByRole("link").click();
      await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
      await expect(page).toHaveURL(/[?&]comment=/);
      await expect(main.getByRole("article", { name: "Comment: Dev Supervisor" }).first()).toBeVisible();
      const after = await openNotifications(j);
      await expect(panelRow(after, title).getByRole("link")).not.toHaveAccessibleName(/\bUnread\b/);
      await closeNotifications(j);
    });

    await j.step(5, "Lonceng › View all: angka di tab Inbox sama dengan angka di lonceng", async () => {
      await openNotificationsPage(j);
      await chooseInboxTab(page, "Inbox");
      const row = inboxRow(page, title);
      await expect(row).toHaveCount(1);
      await expect(rowLink(row)).not.toHaveAccessibleName(/\bUnread\b/);
      await expect(rowLink(row)).toHaveAccessibleName(/Mentioned.*Dev Supervisor/);
      expect(await tabUnread(page)).toBe(await bellUnread(j));
    });

    let unreadBefore = 0;
    await j.step(6, "Menu ⋯ baris task › Mark as unread, lalu muat ulang", async () => {
      unreadBefore = await tabUnread(page);
      const row = inboxRow(page, title);
      await rowAction(row, title, "Mark as unread");
      await expect(rowLink(row)).toHaveAccessibleName(/\bUnread\b/);
      await expect.poll(() => tabUnread(page)).toBe(unreadBefore + 1);
      await j.reload();
      await expectInboxTab(page, "Inbox");
      await expect(rowLink(inboxRow(page, title))).toHaveAccessibleName(/\bUnread\b/);
      expect(await tabUnread(page)).toBe(unreadBefore + 1);
      expect(await bellUnread(j)).toBe(unreadBefore + 1);
    });

    await j.step(7, "Menu ⋯ baris task › Archive: baris keluar dari tab Inbox, toast Archived dengan Undo", async () => {
      await rowAction(inboxRow(page, title), title, "Archive");
      await expect(toast(page, "Archived").getByRole("button", { name: "Undo" })).toBeVisible();
      await expect(inboxRow(page, title)).toHaveCount(0);
      await expect.poll(() => tabUnread(page)).toBe(unreadBefore);
    });

    await j.step(8, "Tab Archived: baris task ada dan tetap belum dibaca; muat ulang", async () => {
      await chooseInboxTab(page, "Archived");
      const row = inboxRow(page, title);
      await expect(row).toHaveCount(1);
      await expect(rowLink(row)).toHaveAccessibleName(/\bUnread\b/);
      await j.reload();
      await expectInboxTab(page, "Archived");
      await expect(rowLink(inboxRow(page, title))).toHaveAccessibleName(/\bUnread\b/);
      expect(await bellUnread(j)).toBe(unreadBefore);
    });

    await j.step(9, "Menu ⋯ baris task › Unarchive: kembali di atas tab Inbox; muat ulang", async () => {
      await rowAction(inboxRow(page, title), title, "Unarchive");
      await expect(inboxRow(page, title)).toHaveCount(0);
      await chooseInboxTab(page, "Inbox");
      await expect(rowLink(inboxRows(page).first())).toHaveAccessibleName(new RegExp(`^${escapeRe(title)} Unread\\b`));
      await j.reload();
      await expectInboxTab(page, "Inbox");
      await expect(rowLink(inboxRow(page, title))).toHaveAccessibleName(/\bUnread\b/);
      const unread = await tabUnread(page);
      expect(unread).toBe(unreadBefore + 1);
      expect(await bellUnread(j)).toBe(unread);
    });
  } finally {
    await second?.close();
  }
});

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
