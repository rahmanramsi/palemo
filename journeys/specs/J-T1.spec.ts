import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../lib/journey";
import { dropPeople, pickPeople, picSummary } from "../lib/people";
import { decidedReviews, decisionAnnouncement, decisionSection, expectNotInQueue, findInQueue, openReviewQueue, showDecided } from "../lib/supervisor-reviews";
import { expectTasksPage, findMyTask, laneCard, openTaskDetail, openTasks } from "../lib/tasks";

const SECOND_PIC = "W2 Smoke Staff";
const SECOND_PIC_EMAIL = "w2staff-coordsmoke-1796962515@palemo.test";
const REVIEWER = "W2 Smoke Sup";
const REVIEWER_EMAIL = "w2sup-coordsmoke-1796962515@palemo.test";

test("J-T1 Menugaskan task ke dua PIC dengan reviewer khusus sampai disetujui", async ({ j, page }) => {
  const title = j.uid("dua PIC T1");
  const submitNote = "JRN siap direview oleh reviewer khusus";
  const main = page.getByRole("main");

  await j.login("supervisor");

  await j.step(1, `Tasks › Create task: PIC Dev Staff dan ${SECOND_PIC}, Requires review, Reviewer ${REVIEWER}`, async () => {
    await openTasks(j);
    await main.getByRole("button", { name: "Create task" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Create task" });
    await dialog.getByRole("textbox", { name: "Title" }).fill(title);
    await dialog.getByRole("checkbox", { name: "Requires review" }).check();
    await pickPeople(j, dialog, "PIC", ["Dev Staff", SECOND_PIC]);
    await dropPeople(dialog, ["Dev Supervisor"]);
    await expect(dialog.getByRole("button", { name: /^Remove / })).toHaveCount(2);
    await pickPeople(j, dialog, "Reviewer", [REVIEWER]);
    await expect(dialog.getByRole("button", { name: /^Remove / })).toHaveCount(3);
    await dialog.getByRole("button", { name: "Create task" }).click();
    await expect(dialog).toBeHidden();
    const heading = main.getByRole("heading", { level: 1, name: title });
    const created = page.getByRole("dialog", { name: `Task “${title}” created` });
    await expect(heading.or(created).first()).toBeVisible();
    if (!(await heading.isVisible())) await created.getByRole("button", { name: "Open task" }).click();
    await expect(heading).toBeVisible();
  });

  await j.step(2, "Muat ulang: dua PIC dan reviewer yang ditetapkan di task tersimpan", async () => {
    await j.reload();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(picSummary(main)).toHaveText(new RegExp(`^PIC: Dev Staff and ${SECOND_PIC}[^,]*$`));
    await expect(reviewerFact(main)).toHaveText(new RegExp(`^${REVIEWER}[^,]*$`));
    await main.getByRole("button", { name: "Reviewer source" }).click();
    await expect(page.getByText("Set on this task", { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
  });

  await j.step(3, "Supervisor keluar", async () => {
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  });

  await j.login("staff", { as: "PIC 1 (Dev Staff)" });

  await j.step(4, "Dev Staff: Tasks › Assigned to me menampilkan task itu di kolom To do", async () => {
    await findCard(page, title);
  });

  await j.step(5, "Dev Staff keluar", async () => {
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  });

  await j.login("staff", { as: `PIC 2 (${SECOND_PIC})`, email: SECOND_PIC_EMAIL });

  await j.step(6, `${SECOND_PIC}: task ada di Tasks › Assigned to me; Submit for review menampilkan reviewer ${REVIEWER}`, async () => {
    await findCard(page, title);
    await openTaskDetail(page, title);
    await main.getByRole("button", { name: "Submit for review" }).click();
    const confirm = page.getByRole("alertdialog", { name: `Submit “${title}” for review?` });
    await expect(confirm.getByText(/^Reviewer/).first().locator("xpath=..")).toHaveText(new RegExp(`^Reviewer ${REVIEWER}[^,]* · Set on this task$`));
    await confirm.getByRole("textbox", { name: "Note for the reviewer" }).fill(submitNote);
    await confirm.getByRole("button", { name: "Submit for review" }).click();
    await expect(confirm).toBeHidden();
    await expect(main.getByText("In review", { exact: true }).first()).toBeVisible();
  });

  await j.step(7, `${SECOND_PIC} keluar`, async () => {
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  });

  await j.login("supervisor", { as: `Reviewer task (${REVIEWER})`, email: REVIEWER_EMAIL });

  await j.step(8, `${REVIEWER}: Review queue berisi task itu; Approve task`, async () => {
    await openReviewQueue(j);
    await (await findInQueue(page, title)).click();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(decisionSection(page).getByText(submitNote)).toBeVisible();
    await main.getByRole("button", { name: "Approve task" }).click();
    await page.getByRole("alertdialog", { name: `Approve task “${title}”?` }).getByRole("button", { name: "Approve task" }).click();
    await expect(decisionAnnouncement(page, `Approved “${title}”`)).toBeVisible({ timeout: 30_000 });
  });

  await j.step(9, "Review queue: task tidak lagi menunggu; tab Decided › buka task: Done", async () => {
    await openReviewQueue(j);
    await expectNotInQueue(page, title);
    await openReviewQueue(j);
    await showDecided(page);
    await decidedReviews(page).getByRole("link", { name: title, exact: true }).first().click();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await j.reload();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(main.getByText("Done", { exact: true }).first()).toBeVisible();
    await expect(picSummary(main)).toHaveText(new RegExp(`^PIC: Dev Staff and ${SECOND_PIC}[^,]*$`));
  });
});

function reviewerFact(main: Locator): Locator {
  return main.getByRole("term").filter({ hasText: /^Reviewer$/ }).first().locator("xpath=following-sibling::*[1]");
}

async function findCard(page: Page, title: string): Promise<void> {
  await expectTasksPage(page);
  await findMyTask(page, title);
  await expect(laneCard(page, "To do", title)).toHaveCount(1);
}
