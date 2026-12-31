import { taskStatusControl } from "../lib/detail";
import { expect, test } from "../lib/journey";
import { decisionAnnouncement, decisionSection, expectNotInQueue, findInQueue, openReviewQueue, reviewBadge, reviewEntry, submittedBy } from "../lib/supervisor-reviews";
import { boardCard, chooseDue, expectTasksPage, laneCard, openTaskDetail, searchTasks, showAssignedToMe } from "../lib/tasks";

test("J-S6 Melihat alasan revisi lalu memperbaiki (lintas role)", async ({ j, page }) => {
  const title = `${j.uid("revisi")} ${j.project}`;
  const submitNote = "JRN mohon review";
  const revisionNote = "JRN perbaiki lampiran";
  const main = page.getByRole("main");
  let badgeBeforeDecision = 0;

  await j.login("staff");

  await j.step(1, "Staff membuat task JRN yang wajib review dengan tenggat hari ini", async () => {
    await main.getByRole("button", { name: "Create task" }).click();
    const dialog = page.getByRole("dialog", { name: "Create task" });
    await dialog.getByRole("textbox", { name: "Title" }).fill(title);
    await dialog.getByRole("checkbox", { name: "Requires review" }).check();
    await dialog.getByRole("button", { name: "Choose date" }).click();
    await page.getByRole("button", { name: /^Today, / }).click();
    await dialog.getByRole("button", { name: "Create task" }).click();
    await page.getByRole("dialog", { name: `Task “${title}” created` }).getByRole("button", { name: "Open task" }).click();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
  });

  await j.step(2, "Submit for review dengan catatan, lalu keluar", async () => {
    await main.getByRole("button", { name: "Submit for review" }).click();
    const confirm = page.getByRole("alertdialog", { name: `Submit “${title}” for review?` });
    await confirm.getByRole("textbox", { name: "Note for the reviewer" }).fill(submitNote);
    await confirm.getByRole("button", { name: "Submit for review" }).click();
    await expect(taskStatusControl(main)).toHaveAccessibleName("Status: In review");
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  });

  await j.login("supervisor", { as: "Reviewer (Supervisor)" });

  await j.step(3, "Badge Review queue menunjukkan review menunggu; task ada di antrean", async () => {
    await expect.poll(() => reviewBadge(j), { message: "badge counts waiting reviews" }).toBeGreaterThan(0);
    await openReviewQueue(j);
    await (await findInQueue(page, title)).click();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(submittedBy(decisionSection(page), "Dev Staff")).toBeVisible();
    await expect(decisionSection(page).getByText(submitNote)).toBeVisible();
  });

  await j.step(4, `Request revision dengan catatan "${revisionNote}"`, async () => {
    badgeBeforeDecision = await reviewBadge(j);
    await main.getByRole("textbox", { name: "Notes for the PIC" }).fill(revisionNote);
    await expect(main.getByRole("textbox", { name: "Notes for the PIC" })).toHaveValue(revisionNote);
    await expect(main.getByRole("button", { name: "Request revision" })).toBeEnabled();
    await main.getByRole("button", { name: "Request revision" }).click();
    await expect(decisionAnnouncement(page, `Revision requested for “${title}”`)).toBeVisible();
  });

  await j.step(5, "Task hilang dari Review queue; badge berkurang satu", async () => {
    await openReviewQueue(j);
    await expectNotInQueue(page, title);
    await expect.poll(() => reviewBadge(j), { message: "badge drops the decided review" }).toBe(badgeBeforeDecision - 1);
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  });

  await j.login("staff");

  await j.step(6, "Staff: Tasks › Assigned to me, Due \"Due today\", cari judul: kartu di kolom In progress; Detail task berpenanda Revision requested", async () => {
    await expectTasksPage(page);
    await showAssignedToMe(page);
    await chooseDue(page, "Due today");
    await searchTasks(page, title);
    await expect(boardCard(page, title)).toHaveCount(1);
    await expect(laneCard(page, "In progress", title)).toHaveCount(1);
    await openTaskDetail(page, title);
  });

  await j.step(7, "Baca alasan revisi; riwayat review utuh", async () => {
    await expect(taskStatusControl(main)).toHaveAccessibleName("Status: In progress");
    const alert = main.getByRole("alert").filter({ hasText: "Revision requested" });
    await expect(alert).toContainText(revisionNote);
    const entry = reviewEntry(page, "Submission #1");
    await expect(entry).toContainText("Revision requested");
    await expect(entry).toContainText(submitNote);
    await expect(entry).toContainText(revisionNote);
    await expect(main.getByRole("button", { name: "Resubmit for review" })).toBeVisible();
  });
});
