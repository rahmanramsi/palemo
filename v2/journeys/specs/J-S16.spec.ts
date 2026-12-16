import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../lib/journey";
import { laneCard as card, openTasks, searchTasks } from "../lib/tasks";

test("J-S16 Memindahkan task tanpa PIC yang wajib review ke kolom mana pun tanpa tertahan", async ({
  j,
  page,
}) => {
  await j.login("staff");
  const title = `${j.uid("kartu S16")} ${j.project}`;
  const main = page.getByRole("main");
  const dialog = page.getByRole("dialog", { name: "Create task" });
  const notifications = page.getByRole("region", { name: "Notifications" });

  await j.step(
    1,
    "Tasks › Create task tanpa PIC dengan Requires review",
    async () => {
      await openTasks(j);
      await main.getByRole("button", { name: "Create task" }).click();
      await expect(dialog).toBeVisible();
      await dialog.getByRole("textbox", { name: "Title" }).fill(title);
      await dialog.getByRole("button", { name: "Remove Dev Staff" }).click();
      await dialog.getByRole("checkbox", { name: "Requires review" }).check();
      await dialog.getByRole("button", { name: "Create task" }).click();
      await expect(dialog).toBeHidden();
      await expect(
        main.getByRole("heading", { level: 1, name: title }),
      ).toBeVisible();
    },
  );

  await j.step(
    2,
    "Kembali ke Tasks, cari judul: kartu di To do dengan penanda Review requested",
    async () => {
      await openTasks(j);
      await searchTasks(page, title);
      await expect(card(page, "To do", title)).toContainText(
        "Review requested",
      );
    },
  );

  await j.step(
    3,
    "Move to… › In review tanpa PIC: review diajukan",
    async () => {
      await moveTo(page, title, "In review");
      await expect(
        notifications.getByText("Submitted for review").first(),
      ).toBeVisible();
      await expect(card(page, "In review", title)).toBeVisible();
    },
  );

  await j.step(
    4,
    "Move to… › In progress: kartu keluar dari In review tanpa menunggu reviewer",
    async () => {
      await moveTo(page, title, "In progress");
      await expect(
        notifications.getByText("Moved to In progress").first(),
      ).toBeVisible();
      await expect(card(page, "In progress", title)).toBeVisible();
      await expect(card(page, "In review", title)).toHaveCount(0);
    },
  );

  await j.step(
    5,
    "Move to… › Done tanpa dialog: kartu di Done tanpa penanda persetujuan",
    async () => {
      await moveTo(page, title, "Done");
      await expect(page.getByRole("alertdialog")).toHaveCount(0);
      await expect(
        notifications.getByText("Moved to Done").first(),
      ).toBeVisible();
      await expect(card(page, "Done", title)).not.toContainText(
        "Not yet approved",
      );
    },
  );

  await j.step(
    6,
    "Buka kartu di sheet: riwayat review berisi Withdrawn dan In review",
    async () => {
      await card(page, "Done", title)
        .getByRole("link", { name: title, exact: true })
        .click();
      const sheet = page.getByRole("dialog", { name: title });
      await expect(sheet).toBeVisible();
      const history = sheet.getByRole("region", { name: "Review history" });
      await expect(history.getByText(/Withdrawn/).first()).toBeVisible();
      await expect(history.getByText(/In review/).first()).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(sheet).toBeHidden();
    },
  );

  await j.step(
    7,
    "Move to… › To do: task Done dibuka kembali tanpa langkah lain",
    async () => {
      await moveTo(page, title, "To do");
      await expect(
        notifications.getByText("Moved to To do").first(),
      ).toBeVisible();
      await expect(card(page, "To do", title)).toBeVisible();
      await expect(card(page, "Done", title)).toHaveCount(0);
    },
  );
});

function menu(page: Page, title: string): Locator {
  return page.getByRole("button", { name: `Move ${title} to…` });
}

async function moveTo(
  page: Page,
  title: string,
  status: string,
): Promise<void> {
  await menu(page, title).click();
  await page.getByRole("menuitem", { name: status, exact: true }).click();
}
