import { expect, type Locator } from "@playwright/test";

export async function openDetailInfo(scope: Locator): Promise<void> {
  const toggle = scope.getByRole("button", { name: "Info", exact: true });
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
}

export function taskActivity(scope: Locator): Locator {
  return scope.getByRole("region", { name: "Activity", exact: true });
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
