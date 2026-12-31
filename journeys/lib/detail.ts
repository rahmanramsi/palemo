import { expect, type Locator } from "@playwright/test";

export async function openDetailInfo(scope: Locator): Promise<void> {
  const more = scope.getByRole("button", { name: "Show details", exact: true });
  const details = scope.getByRole("region", { name: "Details", exact: true }).last();
  await expect(details.or(more).first()).toBeVisible();
  if (await more.isVisible()) await more.click();
}

export function taskComments(scope: Locator): Locator {
  return scope.getByRole("region", { name: "Conversation", exact: true });
}

export async function openTaskActivity(scope: Locator): Promise<Locator> {
  await scope.getByRole("button", { name: "More", exact: true }).first().click();
  await scope.page().getByRole("menuitem", { name: "Open activity", exact: true }).click();
  const sheet = scope.page().getByRole("dialog", { name: "Activity", exact: true });
  await expect(sheet).toBeVisible();
  return sheet;
}

export function taskStatusControl(scope: Locator): Locator {
  return scope.getByRole("button", { name: /^Status: / });
}

export async function openTaskDetailStatus(scope: Locator): Promise<Locator> {
  await taskStatusControl(scope).click();
  const menu = scope.page().getByRole("menu").filter({ has: scope.page().getByRole("menuitemradio") });
  await expect(menu).toBeVisible();
  return menu;
}

export async function setStatusInDetail(scope: Locator, status: string): Promise<void> {
  const menu = await openTaskDetailStatus(scope);
  await menu.getByRole("menuitemradio", { name: status, exact: true }).click();
  await expect(menu).toBeHidden();
  await expect(scope.getByRole("button", { name: `Status: ${status}`, exact: true })).toBeVisible();
}
