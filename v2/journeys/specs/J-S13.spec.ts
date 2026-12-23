import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../lib/journey";
import { openSecondUser, type SecondUser } from "../lib/second-user";
import { openInbox } from "../lib/shell";
import { dragCard } from "../lib/staff-work-board";
import { backToBoard, boardCard, lane, laneCard as card, openTasks, searchTasks, taskDetail, tasksBoard } from "../lib/tasks";

const LIVE_UPDATE_TIMEOUT_MS = 5_000;

function inboxLink(page: Page): Locator {
  return page.getByRole("navigation", { name: "Work" }).getByRole("region", { name: "Inbox" }).getByRole("link", { name: /^Inbox\b/ });
}

async function unread(page: Page): Promise<number> {
  const link = inboxLink(page);
  await expect(link).toBeVisible();
  const name = (await link.getAttribute("aria-label")) ?? (await link.textContent()) ?? "";
  return Number(/(\d+) unread/.exec(name)?.[1] ?? 0);
}

test("J-S13 Berkolaborasi di task: mention, notifikasi, dan papan yang berubah tanpa muat ulang", async ({ j, page, browser, baseURL }) => {
  const title = `${j.uid("kolaborasi S13")} ${j.project}`;
  const main = page.getByRole("main");
  const createDialog = page.getByRole("dialog", { name: "Create task" });
  let second: SecondUser | undefined;
  let sup: Page;

  try {
    await j.login("staff");

    await j.step(1, "Staff: Tasks › Create task untuk diri sendiri, lalu cari kartunya", async () => {
      await openTasks(j);
      await main.getByRole("button", { name: "Create task" }).click();
      await createDialog.getByRole("textbox", { name: "Title" }).fill(title);
      await expect(createDialog.getByRole("button", { name: "Remove Dev Staff" })).toBeVisible();
      await createDialog.getByRole("button", { name: "Create task" }).click();
      await expect(createDialog).toBeHidden();
      await searchTasks(page, title);
      await expect(card(page, "To do", title)).toBeVisible();
    });

    const staffBefore = await unread(page);

    await j.step(2, "Supervisor (jendela kedua): Tasks › buka kartu › komentar dengan @Dev Staff", async () => {
      second = await openSecondUser(browser, baseURL, "supervisor");
      sup = second.page;
      await sup.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Tasks", exact: true }).click();
      await expect(tasksBoard(sup)).toBeVisible();
      await searchTasks(sup, title);
      await boardCard(sup, title).getByRole("link", { name: title, exact: true }).click();
      const detail = taskDetail(sup, title);
      await expect(detail).toBeVisible();
      const composer = detail.getByRole("combobox", { name: "Comment" });
      await composer.fill("JRN mohon cek @Dev St");
      await detail.getByRole("option", { name: "Dev Staff" }).click();
      await composer.pressSequentially("lampiran sudah siap");
      await detail.getByRole("button", { name: "Comment", exact: true }).click();
      await expect(detail.getByRole("article", { name: "Comment by Dev Supervisor" })).toContainText("@Dev Staff");
      await expect(composer).toHaveValue("");
    });

    await j.step(3, "Staff, tanpa muat ulang: Inbox di panel Work bertambah satu", async () => {
      await expect.poll(() => unread(page), { timeout: LIVE_UPDATE_TIMEOUT_MS }).toBe(staffBefore + 1);
      await expect(inboxLink(page)).toHaveAccessibleName(/^Inbox\W+\d+ unread$/);
      await expect(page.getByRole("navigation", { name: "Work" }).getByRole("region", { name: "Inbox" }).getByRole("link", { name: new RegExp(`^Unread, [A-Z][A-Z0-9]*-\\d+ ${title}$`) })).toBeVisible();
    });

    await j.step(4, "Supervisor: kembali ke papan, seret kartu ke In progress", async () => {
      await backToBoard(sup, title);
      await dragCard(sup, boardCard(sup, title), lane(sup, "In progress").getByRole("heading", { level: 3 }), "bottom");
      await expect(card(sup, "In progress", title)).toBeVisible();
    });

    await j.step(5, "Staff, tanpa muat ulang: kartu pindah ke In progress", async () => {
      await expect(card(page, "In progress", title)).toBeVisible({ timeout: LIVE_UPDATE_TIMEOUT_MS });
      await expect(card(page, "To do", title)).toHaveCount(0);
    });

    await j.step(6, "Staff: Inbox › buka baris task: komentar tersorot di halaman task", async () => {
      const inbox = await openInbox(j);
      const row = inbox.getByRole("listitem").getByRole("link", { name: new RegExp(`Unread, ${title} Mentioned you · Dev Supervisor`) });
      await expect(row).toBeVisible();
      await row.click();
      await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
      await expect(page).toHaveURL(/[?&]comment=/);
      await expect(main.getByRole("article", { name: "Comment by Dev Supervisor" })).toBeInViewport();
    });

    await j.step(7, "Staff: balas komentar; Supervisor (pengikut) mendapat notifikasi New comment", async () => {
      const supBefore = await unread(sup);
      const composer = main.getByRole("combobox", { name: "Comment" });
      await composer.fill("JRN sudah saya cek");
      await main.getByRole("button", { name: "Comment", exact: true }).click();
      await expect(main.getByRole("article", { name: "Comment by Dev Staff" })).toContainText("JRN sudah saya cek");
      await expect.poll(() => unread(sup), { timeout: LIVE_UPDATE_TIMEOUT_MS }).toBe(supBefore + 1);
      await inboxLink(sup).click();
      await expect(sup.getByRole("main").getByRole("heading", { level: 1, name: "Inbox" })).toBeVisible();
      await expect(sup.getByRole("main").getByRole("listitem").getByRole("link", { name: new RegExp(`Unread, ${title} New comment`) })).toBeVisible();
    });

    await j.step(8, "Staff: muat ulang; kedua komentar tetap ada, tombol Unfollow tampil", async () => {
      await j.reload();
      await expect(main.getByRole("article", { name: "Comment by Dev Supervisor" })).toBeVisible();
      await expect(main.getByRole("article", { name: "Comment by Dev Staff" })).toBeVisible();
      await expect(main.getByRole("button", { name: "Unfollow" })).toBeVisible();
    });
  } finally {
    await second?.close();
  }
});
