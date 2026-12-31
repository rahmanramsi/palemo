import { taskStatusControl } from "../lib/detail";
import { expect, test } from "../lib/journey";
import { decisionAnnouncement, decisionSection, expectNotInQueue, findInQueue, openReviewQueue, reviewEntry } from "../lib/supervisor-reviews";
import { expectNotOpen, expectTasksPage, findMyTask, laneCard, openTaskDetail } from "../lib/tasks";

test("J-S8 Menyelesaikan task sampai Done setelah revisi (lintas role)", async ({ j, page }) => {
  const title = `${j.uid("selesai")} ${j.project}`;
  const submitNote = "JRN hasil pertama";
  const revisionNote = "JRN lengkapi angka";
  const resubmitNote = "JRN angka sudah dilengkapi";
  const main = page.getByRole("main");
  const history = main.getByRole("region", { name: "Conversation" });

  async function signOut() {
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  }

  async function openFromReviewQueue() {
    await openReviewQueue(j);
    await (await findInQueue(page, title)).click();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
  }

  async function expectQueueWithoutTask() {
    await openReviewQueue(j);
    await expectNotInQueue(page, title);
  }

  await j.login("staff");

  await j.step(1, "Staff membuat task JRN yang wajib review dan mengajukannya, lalu keluar", async () => {
    await main.getByRole("button", { name: "Create task" }).click();
    const dialog = page.getByRole("dialog", { name: "Create task" });
    await dialog.getByRole("textbox", { name: "Title" }).fill(title);
    await dialog.getByRole("checkbox", { name: "Requires review" }).check();
    await dialog.getByRole("button", { name: "Choose date" }).click();
    await page.getByRole("button", { name: /^Today, / }).click();
    await dialog.getByRole("button", { name: "Create task" }).click();
    await page.getByRole("dialog", { name: `Task “${title}” created` }).getByRole("button", { name: "Open task" }).click();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await main.getByRole("button", { name: "Submit for review" }).click();
    const confirm = page.getByRole("alertdialog", { name: `Submit “${title}” for review?` });
    await confirm.getByRole("textbox", { name: "Note for the reviewer" }).fill(submitNote);
    await confirm.getByRole("button", { name: "Submit for review" }).click();
    await expect(taskStatusControl(main)).toHaveAccessibleName("Status: In review");
    await signOut();
  });

  await j.login("supervisor", { as: "Reviewer (Supervisor)" });

  await j.step(2, `Supervisor meminta revisi dengan catatan "${revisionNote}", lalu keluar`, async () => {
    await openFromReviewQueue();
    await main.getByRole("textbox", { name: "Notes for the PIC" }).fill(revisionNote);
    await expect(main.getByRole("button", { name: "Request revision" })).toBeEnabled();
    await main.getByRole("button", { name: "Request revision" }).click();
    await expect(decisionAnnouncement(page, `Revision requested for “${title}”`)).toBeVisible();
    await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeVisible();
    await signOut();
  });

  await j.login("staff");

  await j.step(3, "Staff: Tasks › Assigned to me, cari judul, buka kartu di kolom \"In progress\" (Detail task berpenanda Revision requested) lalu ajukan ulang", async () => {
    await expectTasksPage(page);
    await findMyTask(page, title);
    await expect(laneCard(page, "In progress", title)).toHaveCount(1);
    await openTaskDetail(page, title);
    await expect(main.getByRole("alert").filter({ hasText: "Revision requested" })).toContainText(revisionNote);
    await main.getByRole("button", { name: "Resubmit for review" }).click();
    const confirm = page.getByRole("alertdialog", { name: /for review\?$/ });
    await confirm.getByRole("textbox", { name: "Note for the reviewer" }).fill(resubmitNote);
    await confirm.getByRole("button", { name: /^(Resubmit|Submit) for review$/ }).click();
    await expect(taskStatusControl(main)).toHaveAccessibleName("Status: In review");
    const banner = main.getByRole("note").filter({ hasText: "Submission #2" });
    await expect(banner).toContainText("Dev Staff");
    await expect(history.getByText(resubmitNote)).toBeVisible();
    await signOut();
  });

  await j.login("supervisor", { as: "Reviewer (Supervisor)" });

  await j.step(4, "Supervisor menemukan pengajuan ke-2 di Review queue dan menyetujuinya", async () => {
    await openFromReviewQueue();
    await expect(decisionSection(page).getByText("Submission #2")).toBeVisible();
    await expect(decisionSection(page).getByText(resubmitNote)).toBeVisible();
    await main.getByRole("button", { name: "Approve task" }).click();
    await page.getByRole("alertdialog", { name: `Approve task “${title}”?` }).getByRole("button", { name: "Approve task" }).click();
    await expect(decisionAnnouncement(page, `Approved “${title}”`)).toBeVisible();
  });

  await j.step(5, "Task tidak lagi ada di Review queue, lalu keluar", async () => {
    await expectQueueWithoutTask();
    await signOut();
  });

  await j.login("staff");

  await j.step(6, "Tasks › Assigned to me, cari judul: kartu hanya di kolom Done, tidak di kolom terbuka", async () => {
    await expectTasksPage(page);
    await findMyTask(page, title);
    await expect(laneCard(page, "Done", title)).toHaveCount(1);
    await expectNotOpen(page, title);
  });

  await j.step(7, "Buka task dari kolom Done: status Done, riwayat dua pengajuan", async () => {
    await openTaskDetail(page, title);
    await expectDoneWithFullHistory();
  });

  await j.step(8, "Muat ulang: tetap Done", async () => {
    await j.reload();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expectDoneWithFullHistory();
  });

  async function expectDoneWithFullHistory() {
    await expect(taskStatusControl(main)).toHaveAccessibleName("Status: Done");
    await expect(main.getByRole("button", { name: "Resubmit for review" })).toHaveCount(0);
    await expect(main.getByRole("note").filter({ hasText: "Approved" })).toContainText("Dev Supervisor");
    await expect(reviewEntry(page, "Submission #1")).toContainText("Revision requested");
    await expect(reviewEntry(page, "Submission #1")).toContainText(revisionNote);
    await expect(reviewEntry(page, "Submission #2")).toContainText("Approved");
    await expect(reviewEntry(page, "Submission #2")).toContainText(resubmitNote);
  }
});
