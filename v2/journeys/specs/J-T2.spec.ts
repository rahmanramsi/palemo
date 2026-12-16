import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../lib/journey";
import { dropPeople, pickPeople } from "../lib/people";

const BOARD = "Tasks of this project";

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
    await main.getByRole("link", { name: "Create project" }).click();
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
    await page.getByRole("textbox", { name: /^End date/ }).fill("12/31/2026");
    await main.getByRole("button", { name: "Create project" }).click();
    await expect(page.getByRole("heading", { level: 1, name: project })).toBeVisible();
    await panel.getByRole("button", { name: "Manage members and reviewers" }).click();
    await expect(people).toBeVisible();
    await pickPeople(j, people, "PIC", ["Dev Staff"]);
    await people.getByRole("button", { name: "Save members and reviewers" }).click();
    await expect(people).toBeHidden();
  });

  await j.step(2, "Create task di project untuk Dev Staff, lalu keluar", async () => {
    await main.getByRole("button", { name: "Create task" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Create task" });
    await dialog.getByRole("textbox", { name: "Title" }).fill(title);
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

  await j.step(3, "Staff: Projects › buka project › View Board: kartu ada di To do", async () => {
    await openProjectBoard(page, j.nav.bind(j), project);
    await expect(card(page, "To do", title)).toBeVisible();
  });

  await j.step(4, "Move to… In progress: kartu pindah ke In progress", async () => {
    await moveTo(page, title, "In progress");
    await expect(page.getByRole("region", { name: "Notifications" }).getByText("Moved to In progress").first()).toBeVisible();
    await expect(card(page, "In progress", title)).toBeVisible();
    await expect(card(page, "To do", title)).toHaveCount(0);
  });

  await j.step(5, "Move to… In review: tanpa dialog, toast Submitted for review dengan aksi Add note, kartu pindah ke In review", async () => {
    await moveTo(page, title, "In review");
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

  await j.step(7, "Reviewer: Board project › Move to… Done › Approve task", async () => {
    await openProjectBoard(page, j.nav.bind(j), project);
    await expect(card(page, "In review", title)).toBeVisible();
    await moveTo(page, title, "Done");
    const confirm = page.getByRole("alertdialog", { name: `Approve “${title}”?` }).or(page.getByRole("dialog", { name: `Approve “${title}”?` }));
    await expect(confirm).toBeVisible();
    await confirm.getByRole("button", { name: "Approve task" }).click();
    await expect(confirm).toBeHidden();
    await expect(page.getByRole("region", { name: "Notifications" }).getByText(`Approved “${title}”`).first()).toBeVisible();
  });

  await j.step(8, "Muat ulang: kartu ada di kolom Done", async () => {
    await j.reload();
    await expect(page.getByRole("heading", { level: 1, name: project })).toBeVisible();
    await expect(card(page, "Done", title)).toBeVisible();
    await expect(card(page, "In review", title)).toHaveCount(0);
    await card(page, "Done", title).scrollIntoViewIfNeeded();
  });
});

function column(page: Page, status: string): Locator {
  return page.getByRole("list", { name: BOARD }).getByRole("list", { name: new RegExp(`^${status}( \\d+\\+?)?$`) });
}

function card(page: Page, status: string, title: string): Locator {
  return column(page, status).getByRole("article").filter({ has: page.getByRole("link", { name: title, exact: true }) });
}

async function moveTo(page: Page, title: string, status: string) {
  await page.getByRole("button", { name: `Move ${title} to…` }).click();
  await page.getByRole("menuitem", { name: status, exact: true }).click();
}

async function openProjectBoard(page: Page, nav: (label: string) => Promise<void>, project: string) {
  const main = page.getByRole("main");
  await nav("Projects");
  await expect(page.getByRole("heading", { level: 1, name: "Projects" })).toBeVisible();
  await main.getByRole("searchbox", { name: "Search" }).fill(project);
  await main.getByRole("link", { name: project, exact: true }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: project })).toBeVisible();
  await main.getByRole("group", { name: "View" }).getByRole("link", { name: "Board" }).click();
  await expect(main.getByRole("group", { name: "View" }).getByRole("link", { name: "Board" })).toHaveAttribute("aria-current", /^(true|page)$/);
  await expect(page.getByRole("list", { name: BOARD })).toBeVisible();
}
