import { expect, test } from "../lib/journey";
import { navDrawer, shellRoot } from "../lib/shell";

test("J-S3 Mencatat waktu dengan timer", { tag: "@mobile" }, async ({ j, page }) => {
  await j.login("staff");
  const title = `${j.uid("timer")} ${j.project}`;
  const main = page.getByRole("main");
  const time = main.getByRole("region", { name: "Time", exact: true });
  const logged = time.getByRole("region", { name: "Time logged" });
  const ctl = main;
  const sidebarTimer = async () => (await shellRoot(j)).getByRole("group", { name: "Running timer" });

  await j.step(1, "Buat task JRN lalu buka", async () => {
    await main.getByRole("button", { name: "Create task" }).click();
    const dialog = page.getByRole("dialog", { name: "Create task" });
    await dialog.getByRole("textbox", { name: "Title" }).fill(title);
    await dialog.getByRole("button", { name: "Create task" }).click();
    await page.getByRole("dialog", { name: `Task “${title}” created` }).getByRole("button", { name: "Open task" }).click();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(logged.getByText("No time logged yet")).toBeVisible();
  });

  await j.step(2, "Start timer", async () => {
    const stopTimerLeftRunningElsewhere = ctl.getByRole("button", { name: "Stop the other timer and start this one" });
    if (await stopTimerLeftRunningElsewhere.isVisible()) await stopTimerLeftRunningElsewhere.click();
    else await ctl.getByRole("button", { name: "Start timer" }).click();
    await expect(ctl.getByRole("button", { name: "Stop timer" })).toBeVisible();
    await expect(ctl.getByText("Timer running")).toBeVisible();
  });

  await j.step(3, "Pindah ke Projects: timer aktif terlihat di bilah samping", async () => {
    await j.nav("Projects");
    await expect(page.getByRole("heading", { level: 1, name: "Projects" })).toBeVisible();
    const timer = await sidebarTimer();
    await expect(timer).toBeVisible();
    await expect(timer.getByRole("link", { name: title })).toBeVisible();
  });

  await j.step(4, "Kembali ke task lewat timer di bilah samping", async () => {
    await (await sidebarTimer()).getByRole("link", { name: title }).click();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(navDrawer(page)).toBeHidden();
  });

  await j.step(5, "Stop timer: satu entri waktu tercatat", async () => {
    await ctl.getByRole("button", { name: "Stop timer" }).click();
    await expect(ctl.getByRole("button", { name: "Start timer" })).toBeVisible();
    const entries = logged.getByRole("listitem");
    await expect(entries).toHaveCount(1);
    await expect(entries.first()).not.toContainText("Running");
    await expect(entries.first()).toContainText(/Under 1 min|\d+\s*(min|h)/);
    await expect(entries.first()).not.toContainText(/\b0\s*min/);
  });

  await j.step(6, "Muat ulang: entri tetap ada, tidak ada timer berjalan", async () => {
    await j.reload();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(logged.getByRole("listitem")).toHaveCount(1);
    await expect(logged.getByRole("listitem").first()).not.toContainText("Running");
    await expect(ctl.getByRole("button", { name: "Start timer" })).toBeVisible();
    await expect(await sidebarTimer()).toHaveCount(0);
    if (j.isMobile) {
      await page.keyboard.press("Escape");
      await expect(navDrawer(page)).toBeHidden();
    }
  });
});
