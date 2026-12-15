import { expect, test } from "../lib/journey";

test("J-M3 Mereview task supervisor lewat antrean bersama", async ({ j, page }) => {
  const main = page.getByRole("main");
  const title = j.uid("review sup");
  const badge = async () => {
    const link = page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: /^Review queue/ });
    const m = ((await link.getAttribute("aria-label")) ?? (await link.innerText())).match(/(\d+)/);
    return m ? Number(m[1]) : 0;
  };

  await j.login("supervisor", { as: "Supervisor (persiapan)" });

  await j.step(1, `Supervisor: My work › Create task "${title}" untuk diri sendiri`, async () => {
    await j.nav("My work");
    await main.getByRole("button", { name: "Create task" }).first().click();
    const dlg = page.getByRole("dialog", { name: "Create task" });
    await dlg.getByRole("textbox", { name: /^Title/ }).fill(title);
    await expect(dlg.getByRole("button", { name: "Remove Dev Supervisor" })).toBeVisible();
    await dlg.getByRole("button", { name: "Create task" }).click();
    await expect(dlg).toBeHidden();
  });

  await j.step(2, "Supervisor: buka task lalu Submit for review", async () => {
    if (!(await main.getByRole("heading", { level: 1, name: title }).isVisible())) {
      await main.getByRole("combobox", { name: "Due" }).click();
      await page.getByRole("option", { name: /No due date|All/ }).first().click();
      await main.getByRole("link", { name: title }).first().click();
    }
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await main.getByRole("button", { name: "Submit for review" }).click();
    const dlg = page.getByRole("alertdialog", { name: /for review\?/ });
    await expect(dlg).toBeVisible();
    await dlg.getByRole("button", { name: "Submit for review" }).click();
    await expect(main.getByText("In review").first()).toBeVisible();
  });

  await j.step(3, "Supervisor keluar", async () => {
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  });

  await j.login("manager");
  let before = 0;

  await j.step(4, "Manager: buka Review queue", async () => {
    before = await badge();
    expect(before).toBeGreaterThan(0);
    await j.nav("Review queue");
    await expect(main.getByRole("heading", { level: 1, name: "Review queue" })).toBeVisible();
    const row = main.getByRole("row", { name: new RegExp(title) });
    await expect(row).toBeVisible();
    await expect(row).toContainText("Dev Supervisor");
    await expect(row).toContainText("All managers");
  });

  await j.step(5, "Buka review task supervisor", async () => {
    await main.getByRole("link", { name: title, exact: true }).click();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(main.getByRole("region", { name: "Decision" })).toContainText("All managers");
  });

  await j.step(6, `Klik "Approve task"`, async () => {
    await page.getByRole("button", { name: "Approve task" }).click();
    const confirmIfShown = page.getByRole("alertdialog");
    await confirmIfShown.waitFor({ timeout: 2_000 }).catch(() => {});
    if (await confirmIfShown.isVisible()) await confirmIfShown.getByRole("button", { name: /Approve/ }).last().click();
    await j.settle(500);
  });

  await j.step(7, "Review hilang dari antrean, badge berkurang", async () => {
    await j.nav("Review queue");
    await expect(main.getByRole("heading", { level: 1, name: "Review queue" })).toBeVisible();
    await expect(main.getByRole("table", { name: "Waiting reviews" }).or(main.getByText(/No reviews/i)).first()).toBeVisible();
    await expect(main.getByRole("link", { name: title, exact: true })).toHaveCount(0);
    await expect.poll(badge).toBeLessThan(before);
  });

  await j.step(8, "Task berstatus Done", async () => {
    await main.getByRole("combobox", { name: "Show" }).click();
    const opts = page.getByRole("option");
    await expect(opts.first()).toBeVisible();
    await page.getByRole("option", { name: /Decided|Approved|All|Done/ }).first().click();
    await main.getByRole("link", { name: title, exact: true }).first().click();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    const open = main.getByRole("link", { name: "Task page" });
    if (await open.isVisible().catch(() => false)) {
      await open.click();
      await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    }
    await expect(main.getByText("Done", { exact: true }).first()).toBeVisible();
  });
});
