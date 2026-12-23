import { expect, test } from "../lib/journey";
import {
  chooseDue,
  chooseView,
  expectBoardLoaded,
  expectDue,
  expectView,
  filterButton,
  filterChip,
  filterChips,
  laneCard,
  laneCards,
  openFilterPanel,
  closeFilterPanel,
  openTasks,
  searchTasks,
  taskFilters,
  taskSearch,
} from "../lib/tasks";

test("J-S12 Menyaring papan Tasks dan filter tetap tersimpan di alamat halaman", async ({ j, page }) => {
  await j.login("staff");
  const title = `${j.uid("filter S12")} ${j.project}`;
  const main = page.getByRole("main");
  const filters = taskFilters(page);
  const dialog = page.getByRole("dialog", { name: "Create task" });
  const card = () => laneCard(page, "To do", title);
  const param = (key: string) => new URL(page.url()).searchParams.get(key);

  await j.step(1, "Beranda › Tasks › Create task tanpa tenggat", async () => {
    await openTasks(j);
    await expect(page.locator('a[aria-current]').filter({ hasText: /^Tasks$/, visible: true }).first()).toBeVisible();
    await main.getByRole("button", { name: "Create task" }).click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole("textbox", { name: "Title" }).fill(title);
    await dialog.getByRole("button", { name: "Create task" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("dialog", { name: `Task “${title}” created` })).toBeVisible();
    await expect(main.getByRole("heading", { level: 1, name: "Tasks" })).toBeVisible();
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
    await expect(filterChip(page, "Due: No due date")).toBeVisible();
    await expect(filterButton(page)).toHaveAccessibleName("Filter, 1 active");
    await expect(card()).toBeVisible();
    await expect(taskSearch(page)).toHaveValue(title);
  });

  await j.step(4, "View › Assigned to me: kartu tetap tampil, Filter tidak menghapus kondisi view; View › All tasks: view hilang dari alamat", async () => {
    await chooseView(page, "Assigned to me");
    expect(param("view")).toBe("assigned");
    expect(param("due")).toBe("none");
    await expect(taskSearch(page)).toHaveValue(title);
    await expect(card()).toBeVisible();
    const panel = await openFilterPanel(page);
    await expect(panel.getByRole("combobox", { name: "Due" })).toBeVisible();
    await closeFilterPanel(page);
    await expectView(page, "Assigned to me");
    expect(param("view")).toBe("assigned");
    await expect(filterChips(page)).toHaveCount(1);
    await expect(filterChip(page, "Due: No due date")).toBeVisible();
    await expect(card()).toBeVisible();
    await chooseView(page, "All tasks");
    expect(param("view")).toBeNull();
    expect(param("due")).toBe("none");
    await expect(card()).toBeVisible();
  });

  await j.step(5, "Filter › Project: chip dan \"Filter, 2 active\", kartu task lepas hilang; hapus chip Project mengembalikannya", async () => {
    const panel = await openFilterPanel(page);
    await panel.getByRole("combobox", { name: "Project" }).click();
    const option = page.getByRole("option").filter({ hasNotText: "All projects" }).first();
    await expect(option).toBeVisible();
    const projectName = (await option.innerText()).trim();
    await option.click();
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    const projectChip = filterChip(page, `Project: ${projectName}`);
    await expect(projectChip).toBeVisible();
    await expect(filterButton(page)).toHaveAccessibleName("Filter, 2 active");
    await expect(page).toHaveURL(/[?&]project=/);
    expect(param("due")).toBe("none");
    await expectBoardLoaded(page);
    await expect(card()).toHaveCount(0);
    await projectChip.click();
    await expect(projectChip).toHaveCount(0);
    await expect(filterChip(page, "Due: No due date")).toBeVisible();
    await expect(filterButton(page)).toHaveAccessibleName("Filter, 1 active");
    await expect(page).not.toHaveURL(/[?&]project=/);
    await expect(card()).toBeVisible();
  });

  await j.step(6, "Muat ulang: pencarian dan Due tetap, kartu masih tampil", async () => {
    await j.reload();
    await expect(taskSearch(page)).toHaveValue(title);
    expect(param("due")).toBe("none");
    await expect(filterChip(page, "Due: No due date")).toBeVisible();
    await expectDue(page, "No due date");
    await expect(card()).toBeVisible();
    await expect(laneCards(page, "To do")).toHaveCount(1);
  });

  await j.step(7, "Clear all: semua chip dan due hilang, pencarian tetap", async () => {
    await filters.getByRole("button", { name: "Clear all" }).click();
    await expect(filterChips(page)).toHaveCount(0);
    await expect(filterButton(page)).toHaveAccessibleName("Filter");
    expect(param("due")).toBeNull();
    await expect(taskSearch(page)).toHaveValue(title);
    await expectBoardLoaded(page);
    await expect(card()).toBeVisible();
  });
});
