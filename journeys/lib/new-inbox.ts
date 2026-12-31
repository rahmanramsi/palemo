import type { Locator, Page } from "@playwright/test";
import { expect, type Journey } from "./journey";
import { escapeRe } from "./division";
import { bellButton, bellPanel, closeBell, mainNav, openBell, openInbox, shellRoot, shellRootOf } from "./shell";

export { toast } from "./division";
import { backToBoard, boardCard, expectBoardLoaded, openTaskDetail, searchTasks, tasksBoard } from "./tasks";

export type InboxTab = "Inbox" | "Snoozed" | "Archived";

const SNOOZE_PRESETS = ["1 hour", "3 hours", "1 day", "3 days", "1 week"];

export function unreadIn(name: string): number {
  const m = name.match(/(\d+) unread/);
  return m ? Number(m[1]) : 0;
}

export async function openNotifications(j: Journey): Promise<Locator> {
  return openBell(j.page);
}

export async function closeNotifications(j: Journey): Promise<void> {
  await closeBell(j.page);
}

export function panelRows(panel: Locator): Locator {
  return panel.getByRole("list").getByRole("listitem");
}

export function panelRow(panel: Locator, title: string): Locator {
  return panelRows(panel).filter({ has: panel.page().getByRole("link", { name: titleAtStart(title) }) });
}

export async function bellUnread(j: Journey): Promise<number> {
  if (await bellPanel(j.page).isVisible().catch(() => false)) await closeBell(j.page);
  const bell = bellButton(await shellRoot(j));
  await expect(bell).toBeVisible();
  const n = unreadIn((await bell.getAttribute("aria-label")) ?? (await bell.ariaSnapshot()));
  await closeBell(j.page);
  return n;
}

export async function openNotificationsPage(j: Journey): Promise<Locator> {
  return openInbox(j);
}

export function inboxTab(page: Page, tab: InboxTab): Locator {
  return page
    .getByRole("main")
    .getByRole("tablist", { name: "Notifications" })
    .getByRole("tab", { name: new RegExp(`^${tab}\\b`) });
}

export async function chooseInboxTab(page: Page, tab: InboxTab): Promise<void> {
  await inboxTab(page, tab).click();
  await expectInboxTab(page, tab);
}

export async function expectInboxTab(page: Page, tab: InboxTab): Promise<void> {
  await expect(inboxTab(page, tab)).toHaveAttribute("aria-selected", "true");
}

export async function tabUnread(page: Page): Promise<number> {
  const tab = inboxTab(page, "Inbox");
  await expect(tab).toBeVisible();
  return unreadIn(await tab.ariaSnapshot());
}

export function inboxRows(page: Page): Locator {
  return page.getByRole("main").locator('li:has([data-slot="inbox-row"])');
}

function titleAtStart(title: string): RegExp {
  return new RegExp(`^${escapeRe(title)}(\\s|$)`);
}

export function inboxRow(page: Page, title: string): Locator {
  return inboxRows(page).filter({ has: page.getByRole("link", { name: titleAtStart(title) }) });
}

export function rowLink(row: Locator): Locator {
  return row.getByRole("link").first();
}

export async function rowMenu(row: Locator, title: string): Promise<Locator> {
  const page = row.page();
  await row.getByRole("button", { name: `Actions for ${title}`, exact: true }).click();
  const menu = page.getByRole("menu", { name: `Actions for ${title}` });
  await expect(menu).toBeVisible();
  return menu;
}

export async function rowAction(row: Locator, title: string, action: string): Promise<void> {
  const menu = await rowMenu(row, title);
  await menu.getByRole("menuitem", { name: action, exact: true }).click();
}

export async function snoozeRow(row: Locator, title: string, option: string): Promise<string> {
  await rowAction(row, title, "Snooze");
  return pickSnooze(row.page(), option);
}

export async function pickSnooze(page: Page, option: string): Promise<string> {
  const menu = page.getByRole("menu", { name: /^(Snooze|Snooze task|Change snooze time)$/ });
  await expect(menu).toBeVisible();
  const returnTime = /\d{4}, \d{1,2}:\d{2}\s?[AP]M$/;
  for (const preset of SNOOZE_PRESETS) {
    const each = menu.getByRole("menuitem", { name: new RegExp(`^${escapeRe(preset)} `) });
    await expect(each).toBeVisible();
    const text = (await each.innerText()).replace(preset, "").replace(/\s+/g, " ").trim();
    expect(text, `Snooze option "${preset}" shows its return time`).toMatch(returnTime);
  }
  const item = menu.getByRole("menuitem", { name: new RegExp(`^${escapeRe(option)} `) });
  const when = ((await item.innerText()).replace(option, "").replace(/\s+/g, " ").trim());
  expect(when, `${option} shows its return time`).toMatch(returnTime);
  await item.click();
  await expect(menu).toBeHidden();
  return when;
}

export async function createOwnTask(page: Page, title: string): Promise<void> {
  const main = page.getByRole("main");
  const dialog = page.getByRole("dialog", { name: "Create task" });
  await main.getByRole("button", { name: "Create task" }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole("textbox", { name: /^Title/ }).fill(title);
  await expect(dialog.getByRole("button", { name: "Remove Dev Staff" })).toBeVisible();
  await dialog.getByRole("button", { name: "Create task" }).click();
  await expect(dialog).toBeHidden();
}

export async function supervisorTasks(sup: Page): Promise<void> {
  await mainNav(await shellRootOf(sup)).getByRole("link", { name: "Tasks", exact: true }).click();
  await expect(tasksBoard(sup)).toBeVisible();
}

export async function supervisorCreatesTask(sup: Page, title: string): Promise<void> {
  await supervisorTasks(sup);
  const dialog = sup.getByRole("dialog", { name: "Create task" });
  await sup.getByRole("main").getByRole("button", { name: "Create task" }).click();
  await dialog.getByRole("textbox", { name: /^Title/ }).fill(title);
  await expect(dialog.getByRole("button", { name: "Remove Dev Supervisor" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Remove Dev Staff" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Create task" }).click();
  await expect(dialog).toBeHidden();
}

export async function commentEditor(scope: Locator): Promise<Locator> {
  const editor = scope.getByRole("textbox", { name: "Comment", exact: true });
  await expect(editor).toHaveAttribute("contenteditable", "true");
  return editor;
}

export async function supervisorComments(sup: Page, title: string, text: string, mentionStaff: boolean): Promise<void> {
  if (!(await tasksBoard(sup).isVisible().catch(() => false))) await supervisorTasks(sup);
  await searchTasks(sup, title);
  await expect(boardCard(sup, title)).toHaveCount(1);
  const detail = await openTaskDetail(sup, title);
  const composer = await commentEditor(detail);
  if (mentionStaff) {
    await composer.fill(`${text} @Dev St`);
    await detail.getByRole("option", { name: "Dev Staff" }).click();
    await sup.keyboard.type("mohon cek");
  } else {
    await composer.fill(text);
  }
  await detail.getByRole("button", { name: "Comment", exact: true }).click();
  await expect(detail.getByRole("article", { name: "Comment: Dev Supervisor" }).filter({ hasText: text }).first()).toBeVisible();
  await expect(composer).toHaveText("");
  await backToBoard(sup, title);
}

export async function expectBoardHasOnly(page: Page, title: string, count: number): Promise<void> {
  await expectBoardLoaded(page);
  await expect(boardCard(page, title)).toHaveCount(count);
}
