import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../lib/journey";

const STAFF_EMAIL = "w2staff-coordsmoke-1796962515@palemo.test";
const STAFF_LABEL = "Staff (W2 Smoke Staff)";

test("J-V7 Menolak task dengan alasan dan staff melihat akibatnya", { tag: "@mobile" }, async ({ j, page }) => {
  const title = `${j.uid("tolak V7")} ${j.project}`;
  const submitNote = "JRN mohon review";
  const reason = "JRN di luar lingkup divisi";
  const main = page.getByRole("main");
  const today = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

  await j.login("staff", { as: STAFF_LABEL, email: STAFF_EMAIL });

  await j.step(1, "Staff membuat task JRN lalu mengajukan review", async () => {
    await main.getByRole("button", { name: "Create task" }).click();
    const dialog = page.getByRole("dialog", { name: "Create task" });
    await dialog.getByRole("textbox", { name: "Title" }).fill(title);
    await dialog.getByRole("button", { name: "Choose date" }).click();
    await page.getByRole("button", { name: /^Today, / }).click();
    await dialog.getByRole("button", { name: "Create task" }).click();
    await page.getByRole("dialog", { name: `Task “${title}” created` }).getByRole("button", { name: "Open task" }).click();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await main.getByRole("button", { name: "Submit for review" }).click();
    const confirm = page.getByRole("alertdialog", { name: `Submit “${title}” for review?` });
    await confirm.getByRole("textbox", { name: "Note for the reviewer" }).fill(submitNote);
    await confirm.getByRole("button", { name: "Submit for review" }).click();
    await expect(main.getByText("In review", { exact: true }).first()).toBeVisible();
  });

  await j.step(2, "Staff keluar", async () => {
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  });

  await j.login("supervisor", { as: "Reviewer (Supervisor)" });

  await j.step(3, "Review queue: buka review task itu, baca catatan pengajuan", async () => {
    await j.nav("Review queue");
    await expect(page.getByRole("heading", { level: 1, name: "Review queue" })).toBeVisible();
    const link = queueLink(page, title);
    await clickNextThroughQueueUntilVisible(page, link);
    await link.click();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(main.getByRole("region", { name: "Submitted work" }).getByText(submitNote)).toBeVisible();
  });

  await j.step(4, "Isi alasan, \"Reject task\", konfirmasi", async () => {
    await main.getByRole("region", { name: "Decision" }).getByRole("textbox", { name: "Notes for the PIC" }).fill(reason);
    await main.getByRole("button", { name: "Reject task" }).click();
    await page.getByRole("alertdialog", { name: `Reject task “${title}”?` }).getByRole("button", { name: "Reject task" }).click();
    await expect(page.getByRole("status").filter({ hasText: title }).first()).toBeVisible();
  });

  await j.step(5, "Antrean: review hilang; Show › Decided menampilkan \"Rejected\"", async () => {
    await j.nav("Review queue");
    const link = queueLink(page, title);
    await clickNextThroughQueueUntilVisible(page, link);
    await expect(link).toHaveCount(0);
    await page.getByRole("combobox", { name: "Show" }).click();
    await page.getByRole("option", { name: "Decided" }).click();
    const decided = page.getByRole("table", { name: "Decided reviews" }).getByRole("row")
      .or(page.getByRole("list", { name: "Decided reviews" }).getByRole("listitem"));
    await expect(decided.filter({ hasText: title }).first()).toContainText("Rejected");
  });

  await j.step(6, "Supervisor keluar", async () => {
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  });

  await j.login("staff", { as: STAFF_LABEL, email: STAFF_EMAIL });

  await j.step(7, "Staff: task tidak lagi ada di My work › All open", async () => {
    await main.getByRole("combobox", { name: "Due" }).click();
    await page.getByRole("option", { name: "All open" }).click();
    await main.getByRole("searchbox", { name: "Search" }).fill(title);
    await expect(main.getByText(`No open tasks match “${title}”`)).toBeVisible();
  });

  await j.step(8, "My work › Due \"Done or rejected\": buka task, status Rejected, banner, dan alasan", async () => {
    await main.getByRole("combobox", { name: "Due" }).click();
    await page.getByRole("option", { name: "Done or rejected", exact: true }).click();
    await expect(main.getByRole("searchbox", { name: "Search" })).toHaveValue(title);
    const card = main.getByRole("region", { name: "Tasks", exact: true }).getByRole("article").filter({ hasText: title });
    await expect(card).toHaveCount(1);
    await expect(card).toContainText("Rejected");
    await card.getByRole("link", { name: title, exact: true }).click();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(main.getByText("Rejected", { exact: true }).first()).toBeVisible();
    await expect(main.getByText(new RegExp(`^Rejected ${today}.* by Dev Supervisor$`))).toBeVisible();
    const history = main.getByRole("region", { name: "Review history" });
    await expect(history.getByText(/Submission #1\s*Rejected/)).toBeVisible();
    await expect(history.getByText(reason)).toBeVisible();
    await expect(main.getByRole("button", { name: /Resubmit for review|Submit for review/ })).toHaveCount(0);
  });

  await j.step(9, "Muat ulang: status dan alasan tetap", async () => {
    await j.reload();
    await expect(main.getByText(new RegExp(`^Rejected ${today}.* by Dev Supervisor$`))).toBeVisible();
    await expect(main.getByRole("region", { name: "Review history" }).getByText(reason)).toBeVisible();
  });
});

function queueLink(page: Page, title: string) {
  return page.getByRole("main")
    .getByRole("table", { name: "Waiting reviews" })
    .or(page.getByRole("main").getByRole("list", { name: "Waiting reviews" }))
    .getByRole("link", { name: title, exact: true });
}

async function clickNextThroughQueueUntilVisible(page: Page, target: Locator) {
  const next = page.getByRole("navigation", { name: "Review pages" }).getByRole("button", { name: "Next" });
  await expect(
    page.getByRole("table", { name: "Waiting reviews" })
      .or(page.getByRole("list", { name: "Waiting reviews" }))
      .or(page.getByText(/No .*reviews/))
      .first(),
  ).toBeVisible();
  for (let i = 0; i < 20; i++) {
    if (await target.isVisible()) return;
    if (!(await next.isVisible()) || (await next.isDisabled())) return;
    await next.click();
    await page.waitForTimeout(800);
  }
}
