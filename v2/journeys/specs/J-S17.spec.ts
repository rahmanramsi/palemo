import type { Page } from "@playwright/test";
import { expect, test } from "../lib/journey";
import {
  chooseInboxTab,
  closeDrawer,
  createOwnTask,
  inboxRow,
  inboxRows,
  inboxTab,
  openInboxFromPanel,
  panelHeading,
  panelInbox,
  panelRow,
  panelRows,
  panelUnread,
  rowAction,
  rowLink,
  supervisorComments,
  tabUnread,
  toast,
} from "../lib/new-inbox";
import { openSecondUser, type SecondUser } from "../lib/second-user";
import { expectTasksPage } from "../lib/tasks";

const LIVE_UPDATE_TIMEOUT_MS = 10_000;

test("J-S17 Membaca, menandai belum dibaca, mengarsipkan, dan mengembalikan notifikasi di Kotak masuk", { tag: "@mobile" }, async ({ j, page, browser, baseURL }) => {
  const title = `${j.uid("kotak masuk")} ${j.project}`;
  const main = page.getByRole("main");
  let second: SecondUser | undefined;
  let sup: Page;

  try {
    await j.login("staff");

    await j.step(1, "Staff: Create task untuk diri sendiri", async () => {
      await expectTasksPage(page);
      await createOwnTask(page, title);
    });

    await j.step(2, "Supervisor (jendela kedua): Tasks › buka task › komentar dengan @Dev Staff", async () => {
      second = await openSecondUser(browser, baseURL, "supervisor");
      sup = second.page;
      await supervisorComments(sup, title, "JRN kotak masuk", true);
    });

    await j.step(3, "Staff: panel Work › bagian Inbox (di ponsel lewat Open navigation)", async () => {
      const panel = await panelInbox(j);
      await expect(panelRow(panel, title)).toHaveCount(1, { timeout: LIVE_UPDATE_TIMEOUT_MS });
      await expect(panelRows(panel).first().getByRole("link")).toHaveAccessibleName(new RegExp(`^Unread, [A-Z][A-Z0-9]*-\\d+ ${escapeRe(title)}$`));
      expect(await panelRows(panel).count(), "panel shows at most 5 rows").toBeLessThanOrEqual(5);
      await expect(panel.getByRole("link", { name: "View all", exact: true })).toBeVisible();
      await expect(panelHeading(panel)).toHaveAccessibleName(/^Inbox\W+\d+ unread$/);
      await closeDrawer(j);
    });

    await j.step(4, "Klik baris task di panel Inbox: Task detail terbuka dan baris tidak lagi belum dibaca", async () => {
      const panel = await panelInbox(j);
      await panelRow(panel, title).getByRole("link").click();
      await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
      await expect(page).toHaveURL(/[?&]comment=/);
      await expect(main.getByRole("article", { name: "Comment by Dev Supervisor" }).first()).toBeVisible();
      const after = await panelInbox(j);
      await expect(panelRow(after, title).getByRole("link")).toHaveAccessibleName(new RegExp(`^[A-Z][A-Z0-9]*-\\d+ ${escapeRe(title)}$`));
      await closeDrawer(j);
    });

    await j.step(5, "Panel Inbox › View all: angka Inbox sama dengan angka di panel", async () => {
      await openInboxFromPanel(j);
      await chooseInboxTab(page, "Inbox");
      const row = inboxRow(page, title);
      await expect(row).toHaveCount(1);
      await expect(rowLink(row)).not.toHaveAccessibleName(/Unread/);
      await expect(rowLink(row)).toHaveAccessibleName(/Mentioned you · Dev Supervisor/);
      expect(await tabUnread(page)).toBe(await panelUnread(j));
    });

    let unreadBefore = 0;
    await j.step(6, "Menu ⋯ baris task › Mark as unread, lalu muat ulang", async () => {
      unreadBefore = await tabUnread(page);
      const row = inboxRow(page, title);
      await rowAction(row, title, "Mark as unread");
      await expect(rowLink(row)).toHaveAccessibleName(/Unread, /);
      await expect.poll(() => tabUnread(page)).toBe(unreadBefore + 1);
      await j.reload();
      await expect(inboxTab(page, "Inbox")).toHaveAttribute("aria-pressed", "true");
      await expect(rowLink(inboxRow(page, title))).toHaveAccessibleName(/Unread, /);
      expect(await tabUnread(page)).toBe(unreadBefore + 1);
      expect(await panelUnread(j)).toBe(unreadBefore + 1);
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
      await expect(rowLink(row)).toHaveAccessibleName(/Unread, /);
      await j.reload();
      await expect(inboxTab(page, "Archived")).toHaveAttribute("aria-pressed", "true");
      await expect(rowLink(inboxRow(page, title))).toHaveAccessibleName(/Unread, /);
      expect(await panelUnread(j)).toBe(unreadBefore);
    });

    await j.step(9, "Menu ⋯ baris task › Unarchive: kembali di atas tab Inbox; muat ulang", async () => {
      await rowAction(inboxRow(page, title), title, "Unarchive");
      await expect(inboxRow(page, title)).toHaveCount(0);
      await chooseInboxTab(page, "Inbox");
      await expect(rowLink(inboxRows(page).first())).toHaveAccessibleName(new RegExp(`Unread, ${escapeRe(title)} `));
      await j.reload();
      await expect(inboxTab(page, "Inbox")).toHaveAttribute("aria-pressed", "true");
      await expect(rowLink(inboxRow(page, title))).toHaveAccessibleName(/Unread, /);
      const unread = await tabUnread(page);
      expect(unread).toBe(unreadBefore + 1);
      expect(await panelUnread(j)).toBe(unread);
    });
  } finally {
    await second?.close();
  }
});

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
