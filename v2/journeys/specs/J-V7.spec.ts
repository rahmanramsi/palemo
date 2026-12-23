import { expect, test } from "../lib/journey";
import { decidedRows, decisionAnnouncement, decisionSection, expectNotInQueue, findInQueue, openReviewQueue, showDecided } from "../lib/supervisor-reviews";
import { boardCard, expectNotOpen, expectTasksPage, laneCard, openTaskDetail, searchTasks, showAssignedToMe, showRejected, taskSearch } from "../lib/tasks";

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

  await j.step(3, "Review queue: buka task itu, baca catatan pengajuan", async () => {
    await openReviewQueue(j);
    await (await findInQueue(page, title)).click();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(decisionSection(page).getByText(submitNote)).toBeVisible();
  });

  await j.step(4, "Isi alasan, \"Reject task\", konfirmasi", async () => {
    await decisionSection(page).getByRole("textbox", { name: "Notes for the PIC" }).fill(reason);
    await main.getByRole("button", { name: "Reject task" }).click();
    await page.getByRole("alertdialog", { name: `Reject task “${title}”?` }).getByRole("button", { name: "Reject task" }).click();
    await expect(decisionAnnouncement(page, `Rejected “${title}”`)).toBeVisible();
  });

  await j.step(5, "Antrean: review hilang; Decided menampilkan \"Rejected\"", async () => {
    await openReviewQueue(j);
    await expectNotInQueue(page, title);
    await openReviewQueue(j);
    await showDecided(page);
    await expect(decidedRows(page).filter({ hasText: title }).first()).toContainText("Rejected");
  });

  await j.step(6, "Supervisor keluar", async () => {
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  });

  await j.login("staff", { as: STAFF_LABEL, email: STAFF_EMAIL });

  await j.step(7, "Staff: Tasks › Assigned to me, cari judul: task tidak ada di kolom terbuka maupun Done", async () => {
    await expectTasksPage(page);
    await showAssignedToMe(page);
    await searchTasks(page, title);
    await expect(boardCard(page, title)).toHaveCount(0);
    await expectNotOpen(page, title);
    await expect(laneCard(page, "Done", title)).toHaveCount(0);
  });

  await j.step(8, "More › Show Rejected: kartu tepat sekali di kolom Rejected; buka task, status Rejected, banner, dan alasan", async () => {
    await showRejected(page);
    await expect(taskSearch(page)).toHaveValue(title);
    await expect(boardCard(page, title)).toHaveCount(1);
    await expect(laneCard(page, "Rejected", title)).toHaveCount(1);
    await openTaskDetail(page, title);
    await expect(main.getByText("Rejected", { exact: true }).first()).toBeVisible();
    await expect(main.getByText(new RegExp(`^Rejected ${today}.* by Dev Supervisor$`))).toBeVisible();
    const history = main.getByRole("region", { name: "Review history" });
    await expect(history.getByText(/Submission\s*Rejected/)).toBeVisible();
    await expect(history.getByText(reason)).toBeVisible();
    await expect(main.getByRole("button", { name: /Resubmit for review|Submit for review/ })).toHaveCount(0);
  });

  await j.step(9, "Muat ulang: status dan alasan tetap", async () => {
    await j.reload();
    await expect(main.getByText(new RegExp(`^Rejected ${today}.* by Dev Supervisor$`))).toBeVisible();
    await expect(main.getByRole("region", { name: "Review history" }).getByText(reason)).toBeVisible();
  });
});
