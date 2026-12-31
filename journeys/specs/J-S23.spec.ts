import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../lib/journey";
import { createTaskOnBoard, toast } from "../lib/new-work";
import { openTasks, showAssignedToMe, taskDetail, taskSearch } from "../lib/tasks";

const GROUPS = ["Recently assigned", "Today", "Next week", "Later"] as const;
type Group = (typeof GROUPS)[number];

function group(page: Page, name: Group): Locator {
  return page.getByRole("main").getByRole("region", { name, exact: true });
}

function row(scope: Locator, title: string): Locator {
  return scope.getByRole("listitem").filter({ has: scope.page().getByRole("link", { name: title, exact: true }) });
}

async function expectOnlyIn(page: Page, title: string, name: Group): Promise<void> {
  await expect(row(group(page, name), title)).toBeVisible();
  for (const other of GROUPS.filter((g) => g !== name)) await expect(row(group(page, other), title)).toHaveCount(0);
}

async function expectAbove(page: Page, name: Group, upper: string, lower: string): Promise<void> {
  const titles = group(page, name).getByRole("listitem").getByRole("link");
  await expect
    .poll(async () => {
      const shown = await titles.allTextContents();
      return shown.indexOf(upper) >= 0 && shown.indexOf(upper) < shown.indexOf(lower);
    })
    .toBe(true);
}

async function openRowMenu(page: Page, title: string): Promise<Locator> {
  const main = page.getByRole("main");
  await row(main, title).hover();
  await main.getByRole("button", { name: `Actions for ${title}`, exact: true }).click();
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  return menu;
}

async function dragRowInto(page: Page, title: string, name: Group): Promise<void> {
  const source = row(page.getByRole("main"), title);
  await source.scrollIntoViewIfNeeded();
  const from = await source.boundingBox();
  const to = await group(page, name).getByRole("heading", { level: 2 }).boundingBox();
  if (!from || !to) throw new Error(`${title} or ${name} is not on screen`);
  const x = from.x + from.width / 2;
  await page.mouse.move(x, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(x + 8, from.y + from.height / 2 + 8, { steps: 4 });
  await page.mouse.move(x, to.y + to.height / 2, { steps: 16 });
  await page.waitForTimeout(150);
  await page.mouse.up();
}

test("J-S23 Mengatur task saya di kelompok pribadi", { tag: "@mobile" }, async ({ j, page }) => {
  const base = `${j.uid("rencana")} ${j.project}`;
  const first = `${base} satu`;
  const second = `${base} dua`;
  const main = page.getByRole("main");

  await j.login("staff");

  await j.step(1, "Tasks › Create task dua kali", async () => {
    await openTasks(j);
    await createTaskOnBoard(page, first);
    await createTaskOnBoard(page, second);
  });

  await j.step(2, "Assigned to me › List, cari judul: kedua task ada di Recently assigned", async () => {
    await showAssignedToMe(page);
    await main.getByRole("tablist", { name: "View" }).getByRole("tab", { name: "List" }).click();
    await taskSearch(page).fill(base);
    await expect.poll(() => new URL(page.url()).searchParams.get("q")).toBe(base);
    for (const name of GROUPS) await expect(group(page, name)).toBeVisible();
    await expectOnlyIn(page, first, "Recently assigned");
    await expectOnlyIn(page, second, "Recently assigned");
  });

  await j.step(3, "Menu Actions › Today: task pertama pindah ke Today", async () => {
    const menu = await openRowMenu(page, first);
    for (const name of GROUPS) await expect(menu.getByRole("menuitemradio", { name, exact: true })).toBeVisible();
    await expect(menu.getByRole("menuitemradio", { name: "Recently assigned", exact: true })).toHaveAttribute("aria-checked", "true");
    await menu.getByRole("menuitemradio", { name: "Today", exact: true }).click();
    await expect(toast(page, "Moved to Today")).toBeVisible();
    await expectOnlyIn(page, first, "Today");
  });

  await j.step(4, j.isMobile ? "Pindahkan task kedua ke Today lewat menu" : "Seret task kedua ke Today", async () => {
    if (j.isMobile) {
      await (await openRowMenu(page, second)).getByRole("menuitemradio", { name: "Today", exact: true }).click();
    } else await dragRowInto(page, second, "Today");
    await expectOnlyIn(page, second, "Today");
  });

  await j.step(5, "Move up dan Move down: urutan di Today mengikuti", async () => {
    await expect(toast(page, "Moved to Today").last()).toBeVisible();
    const firstIsOnTop = async () => {
      const titles = await group(page, "Today").getByRole("listitem").getByRole("link").allTextContents();
      return titles.indexOf(first) < titles.indexOf(second);
    };
    if (await firstIsOnTop()) {
      await (await openRowMenu(page, second)).getByRole("menuitem", { name: "Move up", exact: true }).click();
      await expectAbove(page, "Today", second, first);
    }
    await (await openRowMenu(page, second)).getByRole("menuitem", { name: "Move down", exact: true }).click();
    await expectAbove(page, "Today", first, second);
  });

  await j.step(6, "Pindahkan task kedua ke Later, lalu Undo", async () => {
    await (await openRowMenu(page, second)).getByRole("menuitemradio", { name: "Later", exact: true }).click();
    await expectOnlyIn(page, second, "Later");
    await toast(page, "Moved to Later").getByRole("button", { name: "Undo", exact: true }).click();
    await expectOnlyIn(page, second, "Today");
    await expectAbove(page, "Today", first, second);
  });

  await j.step(7, "Muat ulang: kelompok dan urutan tetap", async () => {
    await j.reload();
    await expectOnlyIn(page, first, "Today");
    await expectOnlyIn(page, second, "Today");
    await expectAbove(page, "Today", first, second);
  });

  await j.step(8, "Buka task: statusnya tetap To do", async () => {
    await row(group(page, "Today"), first).getByRole("link", { name: first, exact: true }).click();
    const detail = taskDetail(page, first);
    await expect(detail.getByRole("button", { name: "Status: To do", exact: true })).toBeVisible();
  });
});
