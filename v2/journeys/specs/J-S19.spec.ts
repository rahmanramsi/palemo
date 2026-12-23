import { taskActivity } from "../lib/detail";
import type { Page } from "@playwright/test";
import { expect, test } from "../lib/journey";
import {
  chooseInboxTab,
  expectBoardHasOnly,
  inboxRow,
  openInboxFromPanel,
  rowLink,
  rowMenu,
  supervisorComments,
  supervisorCreatesTask,
  toast,
} from "../lib/new-inbox";
import { picSummary } from "../lib/people";
import { openSecondUser, type SecondUser } from "../lib/second-user";
import { backToBoard, expectView, openTaskDetail, openTasks, openWorkView, searchTasks } from "../lib/tasks";

const LIVE_UPDATE_TIMEOUT_MS = 10_000;

test("J-S19 Mengikuti task orang lain lalu berhenti mengikuti dari Kotak masuk", async ({ j, page, browser, baseURL }) => {
  const title = `${j.uid("diikuti")} ${j.project}`;
  let second: SecondUser | undefined;
  let sup: Page;

  const followButton = (name: "Follow" | "Unfollow") =>
    taskActivity(page.getByRole("main")).getByRole("button", { name, exact: true });

  const expectFollowState = async (name: "Follow" | "Unfollow") => {
    await searchTasks(page, title);
    const detail = await openTaskDetail(page, title);
    await expect(taskActivity(detail).getByRole("button", { name, exact: true })).toBeVisible();
    await backToBoard(page, title);
  };

  try {
    await j.login("staff");

    await j.step(1, "Supervisor (jendela kedua): Tasks › Create task dengan PIC Dev Supervisor", async () => {
      second = await openSecondUser(browser, baseURL, "supervisor");
      sup = second.page;
      await supervisorCreatesTask(sup, title);
    });

    await j.step(2, "Staff: Tasks › cari judul › buka kartu › Activity › Follow", async () => {
      await openTasks(j);
      await searchTasks(page, title);
      const detail = await openTaskDetail(page, title);
      await expect(picSummary(detail)).toHaveText("PIC: Dev Supervisor");
      await followButton("Follow").click();
      await expect(followButton("Unfollow")).toBeVisible();
      await backToBoard(page, title);
    });

    await j.step(3, "Panel Work › Followed: kartu task ada; muat ulang", async () => {
      await openWorkView(j, "Followed");
      await searchTasks(page, title);
      await expectBoardHasOnly(page, title, 1);
      await j.reload();
      await expect(page).toHaveURL(/[?&]view=followed/);
      await expectView(page, "Followed");
      await expectBoardHasOnly(page, title, 1);
    });

    await j.step(4, "Supervisor: komentar \"JRN pembaruan\" di task itu", async () => {
      await supervisorComments(sup, title, "JRN pembaruan", false);
    });

    await j.step(5, "Staff: panel Inbox › View all: baris task berlabel New comment, belum dibaca", async () => {
      await openInboxFromPanel(j);
      await chooseInboxTab(page, "Inbox");
      const row = inboxRow(page, title);
      await expect(row).toHaveCount(1, { timeout: LIVE_UPDATE_TIMEOUT_MS });
      await expect(rowLink(row)).toHaveAccessibleName(/Unread, .*New comment · Dev Supervisor/);
    });

    await j.step(6, "Menu ⋯ baris › Unfollow & archive, lalu Undo di toast", async () => {
      const menu = await rowMenu(inboxRow(page, title), title);
      await menu.getByRole("menuitem", { name: "Unfollow & archive", exact: true }).click();
      const undo = toast(page, "Unfollowed and archived").getByRole("button", { name: "Undo" });
      await expect(undo).toBeVisible();
      await expect(inboxRow(page, title)).toHaveCount(0);
      await undo.click();
      await expect(inboxRow(page, title)).toHaveCount(1);
      await j.reload();
      await expect(inboxRow(page, title)).toHaveCount(1);
    });

    await j.step(7, "Panel Work › Followed: task masih diikuti (tombol Unfollow)", async () => {
      await openWorkView(j, "Followed");
      await searchTasks(page, title);
      await expectBoardHasOnly(page, title, 1);
      await expectFollowState("Unfollow");
    });

    await j.step(8, "Panel Inbox › View all › menu ⋯ baris › Unfollow & archive tanpa Undo", async () => {
      await openInboxFromPanel(j);
      await chooseInboxTab(page, "Inbox");
      const menu = await rowMenu(inboxRow(page, title), title);
      await menu.getByRole("menuitem", { name: "Unfollow & archive", exact: true }).click();
      await expect(toast(page, "Unfollowed and archived")).toBeVisible();
      await expect(inboxRow(page, title)).toHaveCount(0);
      await chooseInboxTab(page, "Archived");
      await expect(inboxRow(page, title)).toHaveCount(1);
    });

    await j.step(9, "Muat ulang; panel Work › Followed: task tidak ada lagi, tombol Follow tampil", async () => {
      await j.reload();
      await expect(inboxRow(page, title)).toHaveCount(1);
      await openWorkView(j, "Followed");
      await searchTasks(page, title);
      await expectBoardHasOnly(page, title, 0);
      await openWorkView(j, "All tasks");
      await expectFollowState("Follow");
    });
  } finally {
    await second?.close();
  }
});
