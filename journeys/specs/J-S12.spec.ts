import type { Locator } from "@playwright/test";
import { endOfYear } from "../lib/calendar";
import { expect, test } from "../lib/journey";
import { expectActiveNav } from "../lib/shell";
import {
  chooseDue,
  chooseView,
  clearFilters,
  closeFilterPanel,
  expectBoardLoaded,
  filterPanel,
  expectDue,
  expectTasksPage,
  filterButton,
  laneCard,
  laneCards,
  openFilterPanel,
  openTasks,
  searchTasks,
  taskSearch,
} from "../lib/tasks";

test("J-S12 Menyaring papan Tasks dan filter tetap tersimpan di alamat halaman", async ({ j, page }) => {
  await j.login("staff");
  const title = `${j.uid("filter S12")} ${j.project}`;
  const project = j.uid("project S12");
  const main = page.getByRole("main");
  const dialog = page.getByRole("dialog", { name: "Create task" });
  const card = () => laneCard(page, "To do", title);
  const chooseProject = async (pick: (options: Locator) => Locator) => {
    await page.getByRole("dialog", { name: "Filter tasks" }).getByRole("combobox", { name: "Project" }).click();
    const option = pick(page.getByRole("option"));
    await expect(option).toBeVisible();
    await option.click();
    await closeFilterPanel(page);
  };
  const param = (key: string) => new URL(page.url()).searchParams.get(key);

  await j.step(1, "Projects › Create project di bilah samping; Tasks › Create task tanpa tenggat", async () => {
    await j.nav("Create project");
    await main.getByRole("textbox", { name: /^Project name/ }).fill(project);
    await main.getByRole("textbox", { name: /^End date/ }).fill(endOfYear());
    await main.getByRole("button", { name: "Create project" }).click();
    await expect(main.getByRole("heading", { level: 1, name: project })).toBeVisible();
    await openTasks(j);
    await expectActiveNav(j, "Tasks");
    await main.getByRole("button", { name: "Create task" }).click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole("textbox", { name: "Title" }).fill(title);
    await dialog.getByRole("button", { name: "Create task" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("dialog", { name: `Task “${title}” created` })).toBeVisible();
    await expectTasksPage(page);
  });

  await j.step(2, "Search judul: hanya kartu itu di kolom To do, alamat berisi q", async () => {
    await searchTasks(page, title);
    await expect(card()).toBeVisible();
    await expect(laneCards(page, "To do")).toHaveCount(1);
  });

  await j.step(3, "Filter › Due \"Due today\": kartu tanpa tenggat hilang; Due \"No due date\": kartu tampil lagi", async () => {
    await chooseDue(page, "Due today");
    expect(param("due")).toBe("today");
    await expect(card()).toHaveCount(0);
    await chooseDue(page, "No due date");
    expect(param("due")).toBe("none");
    await expect(filterButton(page)).toHaveAccessibleName("Filter, 1 active");
    await expect(card()).toBeVisible();
    await expect(taskSearch(page)).toHaveValue(title);
  });

  await j.step(4, "Tasks › Assigned to me di bilah samping: alamat berisi view; Tasks › All tasks: view hilang; pencarian dan Due tetap", async () => {
    await chooseView(page, "Assigned to me");
    expect(param("view")).toBe("assigned");
    await expect(taskSearch(page)).toHaveValue(title);
    await expect(card()).toBeVisible();
    await chooseView(page, "All tasks");
    expect(param("view")).toBeNull();
    await expect(taskSearch(page)).toHaveValue(title);
    expect(param("due")).toBe("none");
    await expect(card()).toBeVisible();
  });

  await j.step(5, "Filter › Project: \"Filter, 2 active\", kartu task lepas hilang; Clear selection mengembalikannya", async () => {
    await openFilterPanel(page);
    await chooseProject((options) => options.first());
    await expect(filterButton(page)).toHaveAccessibleName("Filter, 2 active");
    await expect(page).toHaveURL(/[?&]project=/);
    expect(param("due")).toBe("none");
    await expectBoardLoaded(page);
    await expect(card()).toHaveCount(0);
    await openFilterPanel(page);
    await filterPanel(page).getByRole("button", { name: "Clear selection", exact: true }).click();
    await expect(filterPanel(page).getByRole("combobox", { name: "Project" })).toHaveAttribute("placeholder", "All projects");
    await expect(filterPanel(page).getByRole("combobox", { name: "Project" })).toHaveValue("");
    await closeFilterPanel(page);
    await expect(filterButton(page)).toHaveAccessibleName("Filter, 1 active");
    await expect(page).not.toHaveURL(/[?&]project=/);
    await expect(card()).toBeVisible();
  });

  await j.step(6, "Muat ulang: pencarian dan Due tetap, kartu masih tampil", async () => {
    await j.reload();
    await expect(taskSearch(page)).toHaveValue(title);
    expect(param("due")).toBe("none");
    await expectDue(page, "No due date");
    await expect(card()).toBeVisible();
    await expect(laneCards(page, "To do")).toHaveCount(1);
  });

  await j.step(7, "Filter › Clear filters: due hilang, pencarian tetap", async () => {
    await clearFilters(page);
    await expect(filterButton(page)).toHaveAccessibleName("Filter");
    expect(param("due")).toBeNull();
    await expect(taskSearch(page)).toHaveValue(title);
    await expectBoardLoaded(page);
    await expect(card()).toBeVisible();
  });
});
