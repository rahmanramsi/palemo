import { expect, type Locator } from "@playwright/test";

export async function openDetailInfo(scope: Locator): Promise<void> {
  const toggle = scope.getByRole("button", { name: "Info", exact: true });
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
}
