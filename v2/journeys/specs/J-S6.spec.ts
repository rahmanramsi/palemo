import { expect, test } from "../lib/journey";
import { boardCard, chooseDue, expectTasksPage, laneCard, openTaskPage, searchTasks, showAssignedToMe } from "../lib/tasks";
import type { Locator, Page } from "@playwright/test";

test("J-S6 Melihat alasan revisi lalu memperbaiki (lintas role)", async ({ j, page }) => {
  const title = `${j.uid("revisi")} ${j.project}`;
  const submitNote = "JRN mohon review";
  const revisionNote = "JRN perbaiki lampiran";
  const items = ["JRN siapkan lampiran", "JRN cek angka"];
  const main = page.getByRole("main");
  const checklist = main.getByRole("region", { name: "Checklist" });
  let badgeBeforeDecision = 0;

  await j.login("staff");

  await j.step(1, "Staff membuat task JRN dan menyelesaikan dua item checklist", async () => {
    await main.getByRole("button", { name: "Create task" }).click();
    const dialog = page.getByRole("dialog", { name: "Create task" });
    await dialog.getByRole("textbox", { name: "Title" }).fill(title);
    await dialog.getByRole("button", { name: "Choose date" }).click();
    await page.getByRole("button", { name: /^Today, / }).click();
    await dialog.getByRole("button", { name: "Create task" }).click();
    await page.getByRole("dialog", { name: `Task “${title}” created` }).getByRole("button", { name: "Open task" }).click();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    for (const item of items) {
      await checklist.getByRole("textbox", { name: "New checklist item" }).fill(item);
      await checklist.getByRole("button", { name: "Add checklist item" }).click();
      await checklist.getByRole("checkbox", { name: item }).click();
      await expect(checklist.getByRole("checkbox", { name: item })).toBeChecked();
    }
    await expect(checklist.getByText("2 of 2 done")).toBeVisible();
  });

  await j.step(2, "Submit for review dengan catatan, lalu keluar", async () => {
    await main.getByRole("button", { name: "Submit for review" }).click();
    const confirm = page.getByRole("alertdialog", { name: `Submit “${title}” for review?` });
    await confirm.getByRole("textbox", { name: "Note for the reviewer" }).fill(submitNote);
    await confirm.getByRole("button", { name: "Submit for review" }).click();
    await expect(main.getByText("In review", { exact: true }).first()).toBeVisible();
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  });

  await j.login("supervisor", { as: "Reviewer (Supervisor)" });

  await j.step(3, "Badge Review queue menunjukkan review menunggu; task ada di antrean", async () => {
    await expect.poll(() => reviewBadge(page), { message: "badge counts waiting reviews" }).toBeGreaterThan(0);
    await j.nav("Review queue");
    await expect(page.getByRole("heading", { level: 1, name: "Review queue" })).toBeVisible();
    const link = main.getByRole("table", { name: "Waiting reviews" }).getByRole("link", { name: title, exact: true });
    await clickNextThroughQueueUntilVisible(page, link);
    await expect(link).toBeVisible();
    await link.click();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    const submitted = main.getByRole("region", { name: "Submitted work" });
    await expect(submitted.getByText(submitNote)).toBeVisible();
    for (const item of items) await expect(submitted.getByRole("listitem").filter({ hasText: `Done, ${item}` })).toBeVisible();
  });

  await j.step(4, `Request revision dengan catatan "${revisionNote}"`, async () => {
    badgeBeforeDecision = await reviewBadge(page);
    await main.getByRole("textbox", { name: "Notes for the PIC" }).fill(revisionNote);
    await main.getByRole("button", { name: "Request revision" }).click();
    await expect(main.getByText(`Revision requested for “${title}”`)).toBeVisible();
  });

  await j.step(5, "Task hilang dari Review queue; badge berkurang satu", async () => {
    await j.nav("Review queue");
    await expect(page.getByRole("heading", { level: 1, name: "Review queue" })).toBeVisible();
    const link = main.getByRole("table", { name: "Waiting reviews" }).getByRole("link", { name: title, exact: true });
    await clickNextThroughQueueUntilVisible(page, link);
    await expect(link).toHaveCount(0);
    await expect.poll(() => reviewBadge(page), { message: "badge drops the decided review" }).toBe(badgeBeforeDecision - 1);
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  });

  await j.login("staff");

  await j.step(6, "Staff: Tasks › Assigned to me, Due \"Due today\", cari judul: kartu di kolom In progress dengan penanda Revision requested", async () => {
    await expectTasksPage(page);
    await showAssignedToMe(page);
    await chooseDue(page, "Due today");
    await searchTasks(page, title);
    await expect(boardCard(page, title)).toHaveCount(1);
    await expect(laneCard(page, "In progress", title)).toHaveCount(1);
    await expect(laneCard(page, "In progress", title)).toContainText("Revision requested");
    await openTaskPage(page, title);
  });

  await j.step(7, "Baca alasan revisi; riwayat review utuh", async () => {
    await expect(main.getByText("In progress", { exact: true }).first()).toBeVisible();
    const alert = main.getByRole("alert").filter({ hasText: "Revision requested" });
    await expect(alert).toContainText(revisionNote);
    const history = main.getByRole("region", { name: "Review history" });
    await expect(history.getByText(/Submission\s*Revision requested/)).toBeVisible();
    await expect(history.getByText(submitNote)).toBeVisible();
    await expect(history.getByText(revisionNote)).toBeVisible();
    await expect(main.getByRole("button", { name: "Resubmit for review" })).toBeVisible();
  });
});

async function reviewBadge(page: Page): Promise<number> {
  const link = page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: /^Review queue\b/ }).first();
  await expect(link).toBeVisible();
  const name = await link.ariaSnapshot();
  return Number(/, (\d+) waiting\b/.exec(name)?.[1] ?? 0);
}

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
