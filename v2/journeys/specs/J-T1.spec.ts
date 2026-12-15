import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../lib/journey";
import { dropPeople, pickPeople, picSummary } from "../lib/people";

const SECOND_PIC = "W2 Smoke Staff";
const SECOND_PIC_EMAIL = "w2staff-coordsmoke-1796962515@palemo.test";
const REVIEWER = "W2 Smoke Sup";
const REVIEWER_EMAIL = "w2sup-coordsmoke-1796962515@palemo.test";

test("J-T1 Menugaskan task ke dua PIC dengan reviewer khusus sampai disetujui", async ({ j, page }) => {
  const title = j.uid("dua PIC T1");
  const submitNote = "JRN siap direview oleh reviewer khusus";
  const main = page.getByRole("main");

  await j.login("supervisor");

  await j.step(1, `My work › Create task: PIC Dev Staff dan ${SECOND_PIC}, Reviewer ${REVIEWER}`, async () => {
    await j.nav("My work");
    await main.getByRole("button", { name: "Create task" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Create task" });
    await dialog.getByRole("textbox", { name: "Title" }).fill(title);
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
    await expect(picSummary(main)).toHaveText(new RegExp(`^PIC: Dev Staff, ${SECOND_PIC}[^,]*$`));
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

  await j.step(4, "Dev Staff: My work › All open menampilkan task itu", async () => {
    await findCard(page, title);
  });

  await j.step(5, "Dev Staff keluar", async () => {
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  });

  await j.login("staff", { as: `PIC 2 (${SECOND_PIC})`, email: SECOND_PIC_EMAIL });

  await j.step(6, `${SECOND_PIC}: task ada di My work; Submit for review menampilkan reviewer ${REVIEWER}`, async () => {
    await findCard(page, title);
    await cards(page, title).getByRole("link", { name: title }).click();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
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
    await j.nav("Review queue");
    await expect(page.getByRole("heading", { level: 1, name: "Review queue" })).toBeVisible();
    const link = queueLink(page, title);
    await clickNextThroughQueueUntilVisible(page, link);
    await expect(link).toBeVisible();
    await link.click();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(main.getByRole("region", { name: "Submitted work" }).getByText(submitNote)).toBeVisible();
    await main.getByRole("button", { name: "Approve task" }).click();
    await page.getByRole("alertdialog", { name: `Approve task “${title}”?` }).getByRole("button", { name: "Approve task" }).click();
    await expect(page.getByRole("status").filter({ hasText: `Approved “${title}”` }).first()).toBeVisible();
  });

  await j.step(9, "Review queue: task tidak lagi menunggu; Show › Decided › buka task: Done", async () => {
    await j.nav("Review queue");
    await expect(page.getByRole("heading", { level: 1, name: "Review queue" })).toBeVisible();
    const link = queueLink(page, title);
    await clickNextThroughQueueUntilVisible(page, link);
    await expect(link).toHaveCount(0);
    await main.getByRole("combobox", { name: "Show" }).click();
    await page.getByRole("option", { name: "Decided" }).click();
    await main.getByRole("link", { name: title, exact: true }).first().click();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await main.getByRole("link", { name: "Task page" }).click();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await j.reload();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(main.getByText("Done", { exact: true }).first()).toBeVisible();
    await expect(picSummary(main)).toHaveText(new RegExp(`^PIC: Dev Staff, ${SECOND_PIC}[^,]*$`));
  });
});

function reviewerFact(main: Locator): Locator {
  return main.getByRole("term").filter({ hasText: /^Reviewer$/ }).first().locator("xpath=following-sibling::*[1]");
}

function cards(page: Page, title: string): Locator {
  return page.getByRole("main").getByRole("region", { name: "Tasks", exact: true }).getByRole("article").filter({ hasText: title });
}

async function findCard(page: Page, title: string): Promise<void> {
  const main = page.getByRole("main");
  await main.getByRole("combobox", { name: "Due" }).click();
  await page.getByRole("option", { name: "All open" }).click();
  await main.getByRole("searchbox", { name: "Search" }).fill(title);
  await expect(cards(page, title)).toHaveCount(1);
  await expect(cards(page, title)).not.toContainText(/In progress|In review|Done/);
}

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
      .or(page.getByText(/^Nothing to review$/))
      .first(),
  ).toBeVisible();
  for (let i = 0; i < 20; i++) {
    if (await target.isVisible()) return;
    if (!(await next.isVisible()) || (await next.isDisabled())) return;
    await next.click();
    await page.waitForTimeout(800);
  }
}
