import { expect, test } from "../lib/journey";
import type { Locator, Page } from "@playwright/test";

test("J-S8 Menyelesaikan task sampai Done setelah revisi (lintas role)", async ({ j, page }) => {
  const title = `${j.uid("selesai")} ${j.project}`;
  const submitNote = "JRN hasil pertama";
  const revisionNote = "JRN lengkapi angka";
  const resubmitNote = "JRN angka sudah dilengkapi";
  const main = page.getByRole("main");
  const history = main.getByRole("region", { name: "Review history" });
  const queueLink = main.getByRole("table", { name: "Waiting reviews" }).getByRole("link", { name: title, exact: true });

  async function signOut() {
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  }

  async function openFromReviewQueue() {
    await j.nav("Review queue");
    await expect(page.getByRole("heading", { level: 1, name: "Review queue" })).toBeVisible();
    await clickNextThroughQueueUntilVisible(page, queueLink);
    await queueLink.click();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
  }

  async function expectQueueWithoutTask() {
    await j.nav("Review queue");
    await expect(page.getByRole("heading", { level: 1, name: "Review queue" })).toBeVisible();
    await clickNextThroughQueueUntilVisible(page, queueLink);
    await expect(queueLink).toHaveCount(0);
  }

  await j.login("staff");

  await j.step(1, "Staff membuat task JRN dan mengajukan review, lalu keluar", async () => {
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
    await signOut();
  });

  await j.login("supervisor", { as: "Reviewer (Supervisor)" });

  await j.step(2, `Supervisor meminta revisi dengan catatan "${revisionNote}", lalu keluar`, async () => {
    await openFromReviewQueue();
    await main.getByRole("textbox", { name: "Notes for the PIC" }).fill(revisionNote);
    await main.getByRole("button", { name: "Request revision" }).click();
    await expect(main.getByText(`Revision requested for “${title}”`)).toBeVisible();
    await signOut();
  });

  await j.login("staff");

  await j.step(3, "Staff membuka task \"Needs revision\" dari My work dan mengajukan ulang", async () => {
    await main.getByRole("searchbox", { name: "Search" }).fill(title);
    const card = main.getByRole("region", { name: "Tasks", exact: true }).getByRole("article").filter({ hasText: title });
    await expect(card.getByText("Needs revision")).toBeVisible();
    await card.getByRole("link", { name: title }).click();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(main.getByRole("alert").filter({ hasText: "Revision requested" })).toContainText(revisionNote);
    await main.getByRole("button", { name: "Resubmit for review" }).click();
    const confirm = page.getByRole("alertdialog", { name: /for review\?$/ });
    await confirm.getByRole("textbox", { name: "Note for the reviewer" }).fill(resubmitNote);
    await confirm.getByRole("button", { name: /^(Resubmit|Submit) for review$/ }).click();
    await expect(main.getByText("In review", { exact: true }).first()).toBeVisible();
    await expect(history.getByText(/Submission #2\s*In review/)).toBeVisible();
    await signOut();
  });

  await j.login("supervisor", { as: "Reviewer (Supervisor)" });

  await j.step(4, "Supervisor menemukan pengajuan ke-2 di Review queue dan menyetujuinya", async () => {
    await openFromReviewQueue();
    await expect(main.getByRole("region", { name: "Submitted work" }).getByText(resubmitNote)).toBeVisible();
    await main.getByRole("button", { name: "Approve task" }).click();
    await page.getByRole("alertdialog", { name: `Approve task “${title}”?` }).getByRole("button", { name: "Approve task" }).click();
    await expect(page.getByRole("status").filter({ hasText: `Approved “${title}”` })).toBeVisible();
  });

  await j.step(5, "Task tidak lagi ada di Review queue, lalu keluar", async () => {
    await expectQueueWithoutTask();
    await signOut();
  });

  await j.login("staff");

  await j.step(6, "My work (All open): task tidak lagi di daftar task terbuka", async () => {
    await main.getByRole("combobox", { name: "Due" }).click();
    await page.getByRole("option", { name: "All open", exact: true }).click();
    await main.getByRole("searchbox", { name: "Search" }).fill(title);
    await expect(main.getByText(`No open tasks match “${title}”`)).toBeVisible();
    await expect(main.getByRole("region", { name: "Tasks", exact: true }).getByRole("article").filter({ hasText: title })).toHaveCount(0);
  });

  await j.step(7, "My work › Due \"Done or rejected\": buka task, status Done, riwayat dua pengajuan", async () => {
    await main.getByRole("combobox", { name: "Due" }).click();
    await page.getByRole("option", { name: "Done or rejected", exact: true }).click();
    await expect(main.getByRole("searchbox", { name: "Search" })).toHaveValue(title);
    const card = main.getByRole("region", { name: "Tasks", exact: true }).getByRole("article").filter({ hasText: title });
    await expect(card).toHaveCount(1);
    await expect(card).toContainText("Done");
    await card.getByRole("link", { name: title, exact: true }).click();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expectDoneWithFullHistory();
  });

  await j.step(8, "Muat ulang: tetap Done", async () => {
    await j.reload();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expectDoneWithFullHistory();
  });

  async function expectDoneWithFullHistory() {
    await expect(main.getByText("Done", { exact: true }).first()).toBeVisible();
    await expect(main.getByRole("button", { name: /^(Resubmit|Submit) for review$/ })).toHaveCount(0);
    await expect(history.getByText(/Submission #1\s*Revision requested/)).toBeVisible();
    await expect(history.getByText(revisionNote)).toBeVisible();
    await expect(history.getByText(/Submission #2\s*Approved/)).toBeVisible();
    await expect(history.getByText(resubmitNote)).toBeVisible();
  }
});

async function clickNextThroughQueueUntilVisible(page: Page, target: Locator) {
  const next = page.getByRole("navigation", { name: "Review pages" }).getByRole("button", { name: "Next" });
  await expect(page.getByRole("table", { name: "Waiting reviews" }).or(page.getByText(/No .*reviews/)).first()).toBeVisible();
  for (let i = 0; i < 20; i++) {
    if (await target.isVisible()) return;
    if (!(await next.isVisible()) || (await next.isDisabled())) return;
    await next.click();
    await page.waitForTimeout(800);
  }
}
