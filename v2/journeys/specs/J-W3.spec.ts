import type { Page } from "@playwright/test";
import { expect, test, openActivity, closeActivity } from "../lib/journey";
import { dropPeople, pickPeople } from "../lib/people";
import { switchDivision } from "../lib/division";
import { expectNotOpen, expectTasksPage, filterChip, searchTasks, showAssignedToMe } from "../lib/tasks";

const today = () => new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

async function filterProjects(page: Page, status: "Active" | "Cancelled" | "Completed", name: string) {
  const main = page.getByRole("main");
  const panel = page.getByRole("dialog", { name: "Filter projects" });
  await main.getByRole("button", { name: /^Filter(, \d+ active)?$/ }).click();
  await panel.getByRole("combobox", { name: "Status" }).click();
  await page.getByRole("option", { name: status, exact: true }).click();
  await expect(panel.getByRole("combobox", { name: "Status" })).toHaveText(new RegExp(status));
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(filterChip(page, `Status: ${status}`)).toBeVisible();
  await main.getByRole("searchbox", { name: "Search" }).fill(name);
}

test("J-W3 Membatalkan project dengan alasan dan semua pihak melihatnya", async ({ j, page }) => {
  const project = j.uid("project W3");
  const task = `${project} · survei`;
  const reason = "JRN dibatalkan: anggaran dialihkan";
  const main = page.getByRole("main");
  const banner = () => main.getByText(new RegExp(`^Cancelled ${today()}.* by Dev Supervisor · ${reason}$`));

  await j.login("supervisor");

  await j.step(1, "Projects › Create project JRN di Operations dengan anggota Dev Staff", async () => {
    await j.nav("Projects");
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
    const panel = page.getByRole("region", { name: "Members and reviewers" });
    await panel.getByRole("button", { name: "Manage members and reviewers" }).click();
    const people = page.getByRole("dialog", { name: "Members and reviewers", exact: true });
    await people.getByRole("combobox", { name: "Members" }).click();
    await page.getByRole("option", { name: /^Dev Staff\b/ }).click();
    const open = page.getByRole("combobox", { name: "Members", expanded: true });
    if (await open.count()) await open.last().press("Escape");
    await people.getByRole("button", { name: "Save members and reviewers" }).click();
    await expect(people).toBeHidden();
  });

  await j.step(2, "Create task di project untuk Dev Staff", async () => {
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

  await j.step(3, "More › Cancel project: isi alasan, konfirmasi", async () => {
    await main.getByRole("button", { name: "More", exact: true }).click();
    await page.getByRole("menuitem", { name: "Cancel project" }).click();
    const dialog = page.getByRole("alertdialog", { name: `Cancel project “${project}”?` });
    await dialog.getByRole("textbox", { name: /^Reason/ }).fill(reason);
    await dialog.getByRole("button", { name: "Cancel project" }).click();
    await expect(dialog).toBeHidden();
  });

  await j.step(4, "Muat ulang: banner pembatalan dengan tanggal, pelaku, dan alasan; Activity mencatat alasan", async () => {
    await j.reload();
    await expect(page.getByRole("heading", { level: 1, name: project })).toBeVisible();
    await expect(banner()).toBeVisible();
    const activity = await openActivity(page);
    await expect(activity.getByRole("listitem").filter({ hasText: reason }).first()).toBeVisible();
    await closeActivity(page);
  });

  await j.step(5, "Supervisor keluar", async () => {
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  });

  await j.login("staff", { as: "Anggota project (Staff)" });

  await j.step(6, "Staff: Tasks › Assigned to me, cari task project: tidak ada di kolom terbuka", async () => {
    await expectTasksPage(page);
    await showAssignedToMe(page);
    await searchTasks(page, task);
    await expectNotOpen(page, task);
  });

  await j.step(7, "Staff: Projects › Status Cancelled › buka project: banner pembatalan", async () => {
    await j.nav("Projects");
    await filterProjects(page, "Cancelled", project);
    await main.getByRole("link", { name: project, exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: project })).toBeVisible();
    await expect(banner()).toBeVisible();
  });

  await j.step(8, "Staff keluar", async () => {
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  });

  await j.login("manager");

  await j.step(9, "Manager: Projects, Switch division › Operations; Status Active tidak memuat project itu", async () => {
    await j.nav("Projects");
    await switchDivision(j, "Operations");
    await expect(page.getByRole("heading", { level: 1, name: "Projects" })).toBeVisible();
    await filterProjects(page, "Active", project);
    await expect(main.getByText("No results for these filters").first()).toBeVisible();
    await expect(main.getByRole("link", { name: project, exact: true })).toHaveCount(0);
  });

  await j.step(10, "Manager: Status Cancelled menampilkannya dengan status Cancelled", async () => {
    await filterProjects(page, "Cancelled", project);
    const row = main.getByRole("row").filter({ has: page.getByRole("link", { name: project, exact: true }) })
      .or(main.getByRole("listitem").filter({ has: page.getByRole("link", { name: project, exact: true }) }));
    await expect(row.first()).toContainText("Cancelled");
  });
});
