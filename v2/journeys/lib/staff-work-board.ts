import type { Locator, Page } from "@playwright/test";
import { expect } from "./journey";
import { lane } from "./tasks";

export async function dragCard(page: Page, card: Locator, target: Locator, where: "top" | "bottom" | "middle" = "middle"): Promise<void> {
  await card.scrollIntoViewIfNeeded();
  const from = await card.boundingBox();
  expect(from, "kartu terlihat").not.toBeNull();
  const x = from!.x + from!.width / 2;
  const y = from!.y + from!.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 12, y + 6, { steps: 4 });
  await target.scrollIntoViewIfNeeded();
  const to = await target.boundingBox();
  expect(to, "tujuan terlihat").not.toBeNull();
  const tx = to!.x + to!.width / 2;
  const ty = where === "top" ? to!.y + 4 : where === "bottom" ? to!.y + to!.height - 4 : to!.y + to!.height / 2;
  await page.mouse.move(tx, ty, { steps: 16 });
  await page.waitForTimeout(150);
  await page.mouse.up();
}

export async function addQuickCard(page: Page, status: string, title: string): Promise<void> {
  const column = lane(page, status);
  await column.getByRole("button", { name: `Add card to ${status}`, exact: true }).click();
  const input = column.getByRole("textbox", { name: `Card title in ${status}`, exact: true });
  await expect(input).toBeVisible();
  await input.fill(title);
  await input.press("Enter");
  await expect(input).toHaveValue("");
  await input.press("Escape");
  await expect(input).toBeHidden();
}
