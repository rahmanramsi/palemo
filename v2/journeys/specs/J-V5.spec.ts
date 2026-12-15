import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../lib/journey";
import { dropPeople, pickPeople } from "../lib/people";

const REVIEWER = "W2 Smoke Sup";
const REVIEWER_EMAIL = "w2sup-coordsmoke-1796962515@palemo.test";

test("J-V5 Menetapkan anggota dan reviewer project lalu review masuk ke reviewer yang ditunjuk", async ({ j, page }) => {
  const project = j.uid("project V5");
  const task = `${project} · laporan`;
  const submitNote = "JRN siap direview";
  const main = page.getByRole("main");
  const panel = page.getByRole("region", { name: "Members and reviewers" });
  const people = page.getByRole("dialog", { name: "Members and reviewers", exact: true });

  await j.login("supervisor");

  await j.step(1, "Projects › Create project: project JRN di Operations", async () => {
    await j.nav("Projects");
    await expect(page.getByRole("heading", { level: 1, name: "Projects" })).toBeVisible();
    await main.getByRole("link", { name: "Create project" }).click();
    const division = page.getByRole("combobox", { name: /^Division/ });
    await expect(division.or(main.getByText("Division", { exact: true })).first()).toBeVisible();
    if (await division.count()) {
      if ((await division.inputValue()) !== "Operations") {
        await page.getByRole("button", { name: "Show divisions" }).click();
        await page.getByRole("option", { name: "Operations", exact: true }).click();
      }
      await expect(division).toHaveValue("Operations");
    } else {
      await expect(main).toContainText(/Division\s*Operations/);
    }
    await page.getByRole("textbox", { name: /^Project name/ }).fill(project);
    await page.getByRole("textbox", { name: /^End date/ }).fill("12/31/2026");
    await main.getByRole("button", { name: "Create project" }).click();
    await expect(page.getByRole("heading", { level: 1, name: project })).toBeVisible();
  });

  await j.step(2, "Manage members and reviewers: Dev Staff (anggota), W2 Smoke Sup (reviewer), simpan", async () => {
    await panel.getByRole("button", { name: "Manage members and reviewers" }).click();
    await expect(people).toBeVisible();
    await people.getByRole("combobox", { name: "Members" }).click();
    await page.getByRole("option", { name: /^Dev Staff\b/ }).click();
    await closePicker(page, "Members");
    await expect(people.getByRole("button", { name: "Remove Dev Staff" })).toBeVisible();
    await people.getByRole("combobox", { name: "Reviewers" }).click();
    await page.getByRole("combobox", { name: "Reviewers", expanded: true }).last().fill(REVIEWER);
    await page.getByRole("option", { name: new RegExp(`^${REVIEWER}`) }).click();
    await closePicker(page, "Reviewers");
    await expect(people.getByRole("button", { name: new RegExp(`^Remove ${REVIEWER}`) })).toBeVisible();
    await people.getByRole("button", { name: "Save members and reviewers" }).click();
    await expect(people).toBeHidden();
  });

  await j.step(3, "Muat ulang: panel menampilkan anggota dan reviewer", async () => {
    await j.reload();
    await expect(page.getByRole("heading", { level: 1, name: project })).toBeVisible();
    const text = (await panel.innerText()).replace(/\s+/g, " ");
    expect(text).toMatch(new RegExp(`Members .*Dev Staff.* Reviewers .*${REVIEWER}`));
    await expect(panel.getByText("Division supervisors (default)")).toHaveCount(0);
  });

  await j.step(4, "Create task di project untuk Dev Staff", async () => {
    await main.getByRole("button", { name: "Create task" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Create task" });
    await dialog.getByRole("textbox", { name: "Title" }).fill(task);
    await pickPeople(j, dialog, "PIC", ["Dev Staff"]);
    await dropPeople(dialog, ["Dev Supervisor"]);
    await expect(dialog.getByRole("button", { name: /^Remove / })).toHaveCount(1);
    await dialog.getByRole("button", { name: "Create task" }).click();
    await expect(dialog).toBeHidden();
    await expect(main.getByRole("link", { name: task })).toBeVisible();
  });

  await j.step(5, "Supervisor keluar", async () => {
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  });

  await j.login("staff", { as: "Anggota project (Staff)" });

  await j.step(6, "Staff: My work › All open › buka task project, Submit for review", async () => {
    await main.getByRole("combobox", { name: "Due" }).click();
    await page.getByRole("option", { name: "All open" }).click();
    await main.getByRole("searchbox", { name: "Search" }).fill(task);
    const card = main.getByRole("region", { name: "Tasks", exact: true }).getByRole("article").filter({ hasText: task });
    await expect(card).toContainText(project);
    await card.getByRole("link", { name: task }).click();
    await expect(main.getByRole("heading", { level: 1, name: task })).toBeVisible();
    await main.getByRole("button", { name: "Submit for review" }).click();
    const confirm = page.getByRole("alertdialog", { name: `Submit “${task}” for review?` });
    await confirm.getByRole("textbox", { name: "Note for the reviewer" }).fill(submitNote);
    await confirm.getByRole("button", { name: "Submit for review" }).click();
    await expect(main.getByText("In review", { exact: true }).first()).toBeVisible();
  });

  await j.step(7, "Staff keluar", async () => {
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  });

  await j.login("supervisor", { as: `Reviewer project (${REVIEWER})`, email: REVIEWER_EMAIL });

  await j.step(8, "Reviewer yang ditunjuk: Review queue berisi task itu dengan \"Part of\" project", async () => {
    await j.nav("Review queue");
    await expect(page.getByRole("heading", { level: 1, name: "Review queue" })).toBeVisible();
    const link = queueLink(page, task);
    await clickNextThroughQueueUntilVisible(page, link);
    await expect(link).toBeVisible();
    const row = page.getByRole("table", { name: "Waiting reviews" }).getByRole("row").filter({ has: page.getByRole("link", { name: task, exact: true }) });
    await expect(row.getByRole("cell").first()).toContainText(project);
    await link.click();
    await expect(main.getByRole("heading", { level: 1, name: task })).toBeVisible();
    await expect(main.getByText(/^Part of/).first()).toBeVisible();
    await expect(main.getByRole("link", { name: project }).first()).toBeVisible();
    await expect(main.getByRole("region", { name: "Submitted work" }).getByText(submitNote)).toBeVisible();
    await expect(main.getByRole("button", { name: "Approve task" })).toBeVisible();
  });

  await j.step(9, "Reviewer yang ditunjuk keluar", async () => {
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  });

  await j.login("supervisor", { as: "Reviewer bawaan divisi (Supervisor)" });

  await j.step(10, "Dev Supervisor: task tidak ada di Review queue-nya", async () => {
    await j.nav("Review queue");
    await expect(page.getByRole("heading", { level: 1, name: "Review queue" })).toBeVisible();
    const link = queueLink(page, task);
    await clickNextThroughQueueUntilVisible(page, link);
    await expect(link).toHaveCount(0);
  });
});

async function closePicker(page: Page, name: string) {
  const open = page.getByRole("combobox", { name, expanded: true });
  if (await open.count()) await open.last().press("Escape");
  await expect(page.getByRole("combobox", { name, expanded: true })).toHaveCount(0);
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
