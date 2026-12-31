import { expect, test } from "../lib/journey";
import { expectTasksPage, openTaskDetail, showAssignedToMe, tasksBoard } from "../lib/tasks";
import type { Page } from "@playwright/test";

test("J-N2 Keluar dari aplikasi di perangkat bersama", { tag: "@mobile" }, async ({ j, page }) => {
  await j.login("staff");
  const main = page.getByRole("main");
  let taskTitle = "";

  await j.step(1, "Beranda Tasks: Tasks › Assigned to me, buka task saya dari kartunya", async () => {
    await expectTasksPage(page);
    await showAssignedToMe(page);
    const firstTitle = tasksBoard(page).getByRole("article").first().getByRole("heading", { level: 4 });
    await expect(firstTitle).toBeVisible();
    taskTitle = (await firstTitle.innerText()).trim();
    await openTaskDetail(page, taskTitle);
    await expect(main.getByRole("heading", { level: 1, name: taskTitle })).toBeVisible();
  });

  await j.step(2, "Menu akun di rel › Sign out", async () => {
    await j.account("Sign out");
    await expectSignedOutPage(page, taskTitle);
    await expect(page.getByText("Signed out", { exact: true })).toBeVisible();
  });

  await j.step(3, "Muat ulang: tetap di halaman masuk", async () => {
    await j.reload();
    await expectSignedOutPage(page, taskTitle);
  });

  await j.step(4, "Tombol Back browser: kembali ke halaman aplikasi tanpa data", async () => {
    const signedOutAddress = page.url();
    await pressBrowserBackButton(page);
    await expect.poll(() => page.url(), { message: "Back should leave the signed-out page" }).not.toBe(signedOutAddress);
    await j.settle(1_000);
    await expectSignedOutPage(page, taskTitle);
  });
});

async function expectSignedOutPage(page: Page, taskTitle: string) {
  await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in as…" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: /^(Spaces|Work|Strategy|Knowledge)$/ })).toHaveCount(0);
  await expect(page.getByRole("complementary", { name: "Sidebar" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Open navigation/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /account menu for / })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "All tasks" })).toHaveCount(0);
  await expect(page.getByText(taskTitle)).toHaveCount(0);
}

async function pressBrowserBackButton(page: Page) {
  const mouseWithBackButton = await page.context().newCDPSession(page);
  const at = { x: 200, y: 200, button: "back" as const, clickCount: 1 };
  await mouseWithBackButton.send("Input.dispatchMouseEvent", { type: "mousePressed", buttons: 8, ...at });
  await mouseWithBackButton.send("Input.dispatchMouseEvent", { type: "mouseReleased", buttons: 0, ...at });
  await mouseWithBackButton.detach();
}
