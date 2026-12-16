import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../lib/journey";
import { openSecondUser, type SecondUser } from "../lib/second-user";
import {
  boardCard,
  laneCard as card,
  openTasks,
  searchTasks,
  tasksBoard,
} from "../lib/tasks";

const LIVE_UPDATE_TIMEOUT_MS = 5_000;

async function unread(link: Locator): Promise<number> {
  const badge = link.locator(
    '[data-slot="notification-count"] [aria-hidden="true"]',
  );
  if ((await badge.count()) === 0) return 0;
  return Number.parseInt((await badge.textContent()) ?? "0", 10);
}

test("J-S13 Berkolaborasi di task: mention, notifikasi, dan papan yang berubah tanpa muat ulang", async ({
  j,
  page,
  browser,
  baseURL,
}) => {
  const title = `${j.uid("kolaborasi S13")} ${j.project}`;
  const main = page.getByRole("main");
  const bell = page.getByRole("link", { name: /^Inbox/ });
  const createDialog = page.getByRole("dialog", { name: "Create task" });
  let second: SecondUser | undefined;
  let sup: Page;

  try {
    await j.login("staff");

    await j.step(
      1,
      "Staff: Tasks › Create task untuk diri sendiri, lalu cari kartunya",
      async () => {
        await openTasks(j);
        await main.getByRole("button", { name: "Create task" }).click();
        await createDialog.getByRole("textbox", { name: "Title" }).fill(title);
        await expect(
          createDialog.getByRole("button", { name: "Remove Dev Staff" }),
        ).toBeVisible();
        await createDialog.getByRole("button", { name: "Create task" }).click();
        await expect(createDialog).toBeHidden();
        await searchTasks(page, title);
        await expect(card(page, "To do", title)).toBeVisible();
      },
    );

    const staffBefore = await unread(bell);

    await j.step(
      2,
      "Supervisor (jendela kedua): Tasks › buka kartu › komentar dengan @Dev Staff",
      async () => {
        second = await openSecondUser(browser, baseURL, "supervisor");
        sup = second.page;
        await sup
          .getByRole("navigation", { name: "Main" })
          .getByRole("link", { name: "Tasks" })
          .click();
        await expect(tasksBoard(sup)).toBeVisible();
        await searchTasks(sup, title);
        await boardCard(sup, title)
          .getByRole("link", { name: title, exact: true })
          .click();
        const sheet = sup.getByRole("dialog", { name: title });
        const composer = sheet.getByRole("combobox", { name: "Comment" });
        await composer.fill("JRN mohon cek @Dev St");
        await sheet.getByRole("option", { name: "Dev Staff" }).click();
        await composer.pressSequentially("lampiran sudah siap");
        await sheet
          .getByRole("button", { name: "Comment", exact: true })
          .click();
        await expect(
          sheet.getByRole("article", { name: "Comment by Dev Supervisor" }),
        ).toContainText("@Dev Staff");
        await expect(composer).toHaveValue("");
      },
    );

    await j.step(
      3,
      "Staff, tanpa muat ulang: lonceng menunjukkan 1 belum dibaca",
      async () => {
        await expect
          .poll(() => unread(bell), { timeout: LIVE_UPDATE_TIMEOUT_MS })
          .toBe(staffBefore + 1);
        await expect(bell).toHaveAccessibleName(/^Inbox\W+\d+ unread$/);
      },
    );

    await j.step(4, "Supervisor: Move ‹judul› to… › In progress", async () => {
      await sup.keyboard.press("Escape");
      await sup.getByRole("button", { name: `Move ${title} to…` }).click();
      await sup
        .getByRole("menuitem", { name: "In progress", exact: true })
        .click();
      await expect(card(sup, "In progress", title)).toBeVisible();
    });

    await j.step(
      5,
      "Staff, tanpa muat ulang: kartu pindah ke In progress",
      async () => {
        await expect(card(page, "In progress", title)).toBeVisible({
          timeout: LIVE_UPDATE_TIMEOUT_MS,
        });
        await expect(card(page, "To do", title)).toHaveCount(0);
      },
    );

    await j.step(
      6,
      "Staff: lonceng › Inbox › buka baris task: komentar tersorot di halaman task",
      async () => {
        await bell.click();
        await expect(
          main.getByRole("heading", { level: 1, name: "Inbox" }),
        ).toBeVisible();
        const row = main.getByRole("link", { name: new RegExp(title) });
        await expect(row).toContainText("Mentioned you");
        await expect(row).toContainText("Unread");
        await expect(row).toContainText("Dev Supervisor");
        await row.click();
        await expect(
          main.getByRole("heading", { level: 1, name: title }),
        ).toBeVisible();
        await expect(page).toHaveURL(/[?&]comment=/);
        const comment = main.getByRole("article", {
          name: "Comment by Dev Supervisor",
        });
        await expect(comment).toBeInViewport();
      },
    );

    await j.step(
      7,
      "Staff: balas komentar; Supervisor (pengikut) mendapat notifikasi New comment",
      async () => {
        const supBell = sup.getByRole("link", { name: /^Inbox/ });
        const supBefore = await unread(supBell);
        const composer = main.getByRole("combobox", { name: "Comment" });
        await composer.fill("JRN sudah saya cek");
        await main
          .getByRole("button", { name: "Comment", exact: true })
          .click();
        await expect(
          main.getByRole("article", { name: "Comment by Dev Staff" }),
        ).toContainText("JRN sudah saya cek");
        await expect
          .poll(() => unread(supBell), { timeout: LIVE_UPDATE_TIMEOUT_MS })
          .toBe(supBefore + 1);
        await supBell.click();
        await expect(
          sup.getByRole("main").getByRole("link", { name: new RegExp(title) }),
        ).toContainText("New comment");
      },
    );

    await j.step(
      8,
      "Staff: muat ulang; kedua komentar tetap ada, tombol Unfollow tampil",
      async () => {
        await j.reload();
        await expect(
          main.getByRole("article", { name: "Comment by Dev Supervisor" }),
        ).toBeVisible();
        await expect(
          main.getByRole("article", { name: "Comment by Dev Staff" }),
        ).toBeVisible();
        await expect(
          main.getByRole("button", { name: "Unfollow" }),
        ).toBeVisible();
      },
    );
  } finally {
    await second?.close();
  }
});
