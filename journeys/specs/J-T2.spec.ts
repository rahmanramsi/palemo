import { endOfYear } from "../lib/calendar";
import type { Locator, Page } from "@playwright/test";
import { setStatusInDetail } from "../lib/detail";
import { expect, test, type Journey } from "../lib/journey";
import { dropPeople, pickPeople } from "../lib/people";
import { dragCardToLane, openProjectTaskDetail, projectBoard, projectCard } from "../lib/supervisor-board";
import { expectNotInQueue, openReviewQueue } from "../lib/supervisor-reviews";
import { backToBoard, taskDetail } from "../lib/tasks";

test("J-T2 Memindahkan task project di Board sampai Done", { tag: "@mobile" }, async ({ j, page }) => {
  const project = j.uid("project T2");
  const title = `${project} · papan`;
  const main = page.getByRole("main");
  const panel = page.getByRole("region", { name: "Members and reviewers" });
  const people = page.getByRole("dialog", { name: "Members and reviewers", exact: true });

  await j.login("supervisor", { as: "Supervisor (persiapan)" });

  await j.step(1, "Projects › Create project JRN di Operations dengan PIC Dev Staff", async () => {
    await j.nav("Projects");
    await expect(page.getByRole("heading", { level: 1, name: "Projects" })).toBeVisible();
    await main.getByRole("link", { name: "Create project" }).first().click();
    await expect(page.getByRole("heading", { level: 1, name: "Create project" })).toBeVisible();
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
    await page.getByRole("textbox", { name: /^End date/ }).fill(endOfYear());
    await main.getByRole("button", { name: "Create project" }).click();
    await expect(page.getByRole("heading", { level: 1, name: project })).toBeVisible();
    await panel.getByRole("button", { name: "Manage members and reviewers" }).click();
    await expect(people).toBeVisible();
    await pickPeople(j, people, "PIC", ["Dev Staff"]);
    await people.getByRole("button", { name: "Save members and reviewers" }).click();
    await expect(people).toBeHidden();
  });

  await j.step(2, "Create task di project untuk Dev Staff, Requires review, lalu keluar", async () => {
    await main.getByRole("button", { name: "Create task" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Create task" });
    await dialog.getByRole("textbox", { name: "Title" }).fill(title);
    await dialog.getByRole("checkbox", { name: "Requires review" }).check();
    await pickPeople(j, dialog, "PIC", ["Dev Staff"]);
    await dropPeople(dialog, ["Dev Supervisor"]);
    await expect(dialog.getByRole("button", { name: /^Remove / })).toHaveCount(1);
    await dialog.getByRole("button", { name: "Create task" }).click();
    await expect(dialog).toBeHidden();
    await expect(main.getByRole("link", { name: title }).first()).toBeVisible();
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  });

  await j.login("staff", { as: "PIC task (Staff)" });

  await j.step(3, "Staff: Projects › buka project › tab Board: kartu ada di To do", async () => {
    await openProjectBoard(page, j.nav.bind(j), project);
    await expect(card(page, "To do", title)).toBeVisible();
  });

  await j.step(4, "Pindahkan ke In progress (seret di desktop, Status di Task detail di ponsel): kartu pindah ke In progress", async () => {
    await expect(page.getByRole("button", { name: `Move ${title} to…` })).toHaveCount(0);
    await moveCard(j, title, "In progress");
    await expect(page.getByRole("region", { name: "Notifications" }).getByText("Moved to In progress").first()).toBeVisible();
    await expect(card(page, "In progress", title)).toBeVisible();
    await expect(card(page, "To do", title)).toHaveCount(0);
  });

  await j.step(5, "Pindahkan ke In review: tanpa dialog, toast Submitted for review dengan aksi Add note, kartu pindah ke In review", async () => {
    await moveCard(j, title, "In review");
    await expect(page.getByRole("alertdialog", { name: `Submit “${title}” for review?` })).toHaveCount(0);
    const notifications = page.getByRole("region", { name: "Notifications" });
    await expect(notifications.getByText("Submitted for review").first()).toBeVisible();
    await expect(notifications.getByRole("button", { name: "Add note" }).first()).toBeVisible();
    await expect(card(page, "In review", title)).toBeVisible();
    await expect(card(page, "In progress", title)).toHaveCount(0);
  });

  await j.step(6, "Muat ulang: kartu tetap di In review; staff keluar", async () => {
    await j.reload();
    await expect(card(page, "In review", title)).toBeVisible();
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  });

  await j.login("supervisor", { as: "Reviewer (Supervisor)" });

  await j.step(7, "Reviewer: Board project › pindahkan ke Done: kartu pindah dan toast Approved tampil, tanpa dialog keputusan", async () => {
    await openProjectBoard(page, j.nav.bind(j), project);
    await expect(card(page, "In review", title)).toBeVisible();
    await moveCard(j, title, "Done");
    await expect(page.getByRole("alertdialog", { name: `Approve “${title}”?` })).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Notifications" }).getByText(`Approved “${title}”`).first()).toBeVisible();
    await expect(card(page, "Done", title)).toBeVisible();
  });

  await j.step(8, "Muat ulang: kartu ada di kolom Done", async () => {
    if (j.isMobile && (await taskDetail(page, title).isVisible())) await backToBoard(page, title);
    await j.reload();
    await expect(page.getByRole("heading", { level: 1, name: project })).toBeVisible();
    await expect(card(page, "Done", title)).toBeVisible();
    await expect(card(page, "In review", title)).toHaveCount(0);
    await card(page, "Done", title).scrollIntoViewIfNeeded();
  });

  await j.step(9, "Review queue reviewer: review task itu tidak lagi menunggu", async () => {
    await openReviewQueue(j);
    await expectNotInQueue(page, title);
  });
});

function card(page: Page, status: string, title: string): Locator {
  return projectCard(page, status, title);
}

async function moveCard(j: Journey, title: string, status: string) {
  if (!j.isMobile) return dragCardToLane(j.page, title, status);
  const detail = taskDetail(j.page, title);
  if (!(await detail.isVisible())) await openProjectTaskDetail(j.page, title);
  await setStatusInDetail(detail, status);
  await backToBoard(j.page, title);
}

async function openProjectBoard(page: Page, nav: (label: string) => Promise<void>, project: string) {
  const main = page.getByRole("main");
  await nav("Projects");
  await expect(page.getByRole("heading", { level: 1, name: "Projects" })).toBeVisible();
  await main.getByRole("searchbox", { name: "Search" }).fill(project);
  await main.getByRole("link", { name: project, exact: true }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: project })).toBeVisible();
  const board = main.getByRole("tablist", { name: "View" }).getByRole("tab", { name: "Board" });
  await board.click();
  await expect(board).toHaveAttribute("aria-selected", "true");
  await expect(projectBoard(page)).toBeVisible();
}
