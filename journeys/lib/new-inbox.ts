import type { Locator, Page } from "@playwright/test";
import { expect, type Journey } from "./journey";
import { escapeRe, toast } from "./division";
import { navDrawer, workPanel } from "./shell";

export { toast } from "./division";
import { backToBoard, boardCard, expectBoardLoaded, openTaskDetail, searchTasks, tasksBoard } from "./tasks";

export type InboxTab = "Inbox" | "Snoozed" | "Archived";

const SNOOZE_PRESETS = ["1 hour", "3 hours", "1 day", "3 days", "1 week"];

export function unreadIn(name: string): number {
  const m = name.match(/(\d+) unread/);
  return m ? Number(m[1]) : 0;
}

export async function panelInbox(j: Journey): Promise<Locator> {
  return (await workPanel(j)).getByRole("region", { name: "Inbox" });
}

export async function closeDrawer(j: Journey): Promise<void> {
  if (!j.isMobile) return;
  if (await navDrawer(j.page).isVisible().catch(() => false)) await j.page.keyboard.press("Escape");
  await expect(navDrawer(j.page)).toBeHidden();
}

export function panelHeading(panel: Locator): Locator {
  return panel.getByRole("link", { name: /^Inbox\b/ });
}

export function panelRows(panel: Locator): Locator {
  return panel.getByRole("list").getByRole("listitem");
}

export function panelRow(panel: Locator, title: string): Locator {
  return panelRows(panel).filter({ has: panel.page().getByRole("link", { name: new RegExp(`${escapeRe(title)}$`) }) });
}

export async function panelUnread(j: Journey): Promise<number> {
  const panel = await panelInbox(j);
  await expect(panelHeading(panel)).toBeVisible();
  const n = unreadIn(await panelHeading(panel).ariaSnapshot());
  await closeDrawer(j);
  return n;
}

export async function openInboxFromPanel(j: Journey): Promise<Locator> {
  const panel = await panelInbox(j);
  await panel.getByRole("link", { name: "View all", exact: true }).click();
  const main = j.page.getByRole("main");
  await expect(main.getByRole("heading", { level: 1, name: "Inbox" })).toBeVisible();
  await expect(j.page).toHaveURL(/\/inbox(\?|$)/);
  await closeDrawer(j);
  return main;
}

export function inboxTab(page: Page, tab: InboxTab): Locator {
  return page
    .getByRole("main")
    .getByRole("group", { name: "Notifications" })
    .getByRole("button", { name: new RegExp(`^${tab}\\b`) });
}

export async function chooseInboxTab(page: Page, tab: InboxTab): Promise<void> {
  await inboxTab(page, tab).click();
  await expect(inboxTab(page, tab)).toHaveAttribute("aria-pressed", "true");
}

export async function tabUnread(page: Page): Promise<number> {
  const tab = inboxTab(page, "Inbox");
  await expect(tab).toBeVisible();
  return unreadIn(await tab.ariaSnapshot());
}

export function inboxRows(page: Page): Locator {
  return page.getByRole("main").getByRole("list").getByRole("listitem");
}

export function inboxRow(page: Page, title: string): Locator {
  return inboxRows(page).filter({ has: page.getByRole("link", { name: new RegExp(`(^|\\s)${escapeRe(title)}(\\s|$)`) }) });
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
  const menu = page.getByRole("menu", { name: "Snooze" });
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
  await sup.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Tasks", exact: true }).click();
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

export async function supervisorComments(sup: Page, title: string, text: string, mentionStaff: boolean): Promise<void> {
  if (!(await tasksBoard(sup).isVisible().catch(() => false))) await supervisorTasks(sup);
  await searchTasks(sup, title);
  await expect(boardCard(sup, title)).toHaveCount(1);
  const detail = await openTaskDetail(sup, title);
  const composer = detail.getByRole("combobox", { name: "Comment" });
  if (mentionStaff) {
    await composer.fill(`${text} @Dev St`);
    await detail.getByRole("option", { name: "Dev Staff" }).click();
    await composer.pressSequentially(" mohon cek");
  } else {
    await composer.fill(text);
  }
  await detail.getByRole("button", { name: "Comment", exact: true }).click();
  await expect(detail.getByRole("article", { name: "Comment by Dev Supervisor" }).filter({ hasText: text }).first()).toBeVisible();
  await expect(composer).toHaveValue("");
  await backToBoard(sup, title);
}

export async function expectBoardHasOnly(page: Page, title: string, count: number): Promise<void> {
  await expectBoardLoaded(page);
  await expect(boardCard(page, title)).toHaveCount(count);
}
