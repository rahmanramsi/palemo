import { expect, test } from "../lib/journey";
import {
  assignedToMe,
  chooseDue,
  expectBoardLoaded,
  laneCard,
  laneCards,
  openTasks,
  searchTasks,
  taskDue,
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
    await expect(page.locator('a[aria-current="page"]').filter({ hasText: /^Tasks$/, visible: true }).first()).toBeVisible();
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

  await j.step(3, "Due \"Due today\": kartu tanpa tenggat hilang; Due \"No due date\": kartu tampil lagi", async () => {
    await chooseDue(page, "Due today");
    expect(param("due")).toBe("today");
    await expect(card()).toHaveCount(0);
    await chooseDue(page, "No due date");
    expect(param("due")).toBe("none");
    await expect(card()).toBeVisible();
    await expect(taskSearch(page)).toHaveValue(title);
  });

  await j.step(4, "Assigned to me: aktif, chip PIC: Me, kartu tetap tampil; tekan lagi: chip hilang", async () => {
    await assignedToMe(page).click();
    await expect(assignedToMe(page)).toHaveAttribute("aria-pressed", "true");
    await expect(page).toHaveURL(/[?&]pic=/);
    await expect(filters.getByRole("button", { name: "Remove filter PIC: Me" })).toBeVisible();
    await expect(filters.getByRole("button", { name: "Filter, 1 active" })).toBeVisible();
    await expectBoardLoaded(page);
    await expect(card()).toBeVisible();
    await assignedToMe(page).click();
    await expect(assignedToMe(page)).toHaveAttribute("aria-pressed", "false");
    await expect(page).not.toHaveURL(/[?&]pic=/);
    await expect(filters.getByRole("button", { name: /^Remove filter / })).toHaveCount(0);
    await expect(card()).toBeVisible();
  });

  await j.step(5, "Filter › Project: chip dan \"Filter, 1 active\", kartu task lepas hilang; Clear all mengembalikannya", async () => {
    await filters.getByRole("button", { name: "Filter", exact: true }).click();
    const panel = page.getByRole("dialog", { name: "Filter tasks" });
    await expect(panel).toBeVisible();
    await panel.getByRole("combobox", { name: "Project" }).click();
    const option = page.getByRole("option").filter({ hasNotText: "All projects" }).first();
    await expect(option).toBeVisible();
    await option.click();
    await page.keyboard.press("Escape");
    await expect(filters.getByRole("button", { name: /^Remove filter Project: / })).toBeVisible();
    await expect(filters.getByRole("button", { name: "Filter, 1 active" })).toBeVisible();
    await expect(page).toHaveURL(/[?&]project=/);
    expect(param("due")).toBe("none");
    await expectBoardLoaded(page);
    await expect(card()).toHaveCount(0);
    await filters.getByRole("button", { name: "Clear all" }).click();
    await expect(filters.getByRole("button", { name: /^Remove filter / })).toHaveCount(0);
    await expect(page).not.toHaveURL(/[?&]project=/);
    await expect(card()).toBeVisible();
  });

  await j.step(6, "Muat ulang: pencarian dan Due tetap, kartu masih tampil", async () => {
    await j.reload();
    await expect(taskSearch(page)).toHaveValue(title);
    await expect(taskDue(page)).toHaveText(/No due date/);
    expect(param("due")).toBe("none");
    await expect(card()).toBeVisible();
    await expect(laneCards(page, "To do")).toHaveCount(1);
  });
});
