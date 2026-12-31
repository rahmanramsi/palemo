import { goalRow, openDivisionTab, openMission, openMyDivision, toast } from "../lib/division";
import { expect, test } from "../lib/journey";
import { goalMap, mapNode, pressMapControl } from "../lib/new-work";

const MISSION = /^Mission 3 · Layanan andal/;
const OBJECTIVE = "Menjaga layanan operasional tepat waktu";
const KPI = "Tiket selesai tepat waktu";

test("J-V8 Membaca peta tujuan divisi dan menambah objective dari peta", async ({ j, page }) => {
  await j.login("supervisor");
  const main = page.getByRole("main");
  const year = String(new Date().getFullYear());
  const name = `${j.uid("objective peta")} ${j.project}`;

  await j.step(1, "My division › tab Map", async () => {
    await openMyDivision(j);
    await expect(main.getByRole("heading", { level: 1, name: "Operations" })).toBeVisible();
    await expect(main.getByRole("combobox", { name: "Year" })).toHaveText(new RegExp(`^${year}`));
    await openDivisionTab(page, "Map");
    await expect(page).toHaveURL(/[?&]view=map\b/);
    await expect(goalMap(page)).toBeVisible();
    await expect(mapNode(page, "Vision")).toBeVisible();
    await expect(mapNode(page, MISSION)).toHaveCount(1);
    await expect(mapNode(page, OBJECTIVE)).toHaveCount(1);
    await expect(mapNode(page, KPI)).toHaveCount(0);
    await expect(mapNode(page, OBJECTIVE).getByRole("progressbar", { name: `Achievement of ${OBJECTIVE}` })).toBeAttached();
    await expect(goalMap(page).getByRole("link", { name: "React Flow attribution" })).toBeVisible();
  });

  await j.step(2, "Buka dan lipat simpul objective, lalu lipat dan buka simpul misi", async () => {
    const objective = mapNode(page, OBJECTIVE);
    await expect(objective.getByRole("button", { name: `Expand ${OBJECTIVE}` })).toHaveAttribute("aria-expanded", "false");
    await pressMapControl(objective.getByRole("button", { name: `Expand ${OBJECTIVE}` }));
    await expect(mapNode(page, KPI)).toHaveCount(1);
    await pressMapControl(objective.getByRole("button", { name: `Collapse ${OBJECTIVE}` }));
    await expect(mapNode(page, KPI)).toHaveCount(0);
    await expect(objective.getByRole("button", { name: `Expand ${OBJECTIVE}` })).toHaveAttribute("aria-expanded", "false");
    await pressMapControl(objective.getByRole("button", { name: `Expand ${OBJECTIVE}` }));
    await expect(mapNode(page, KPI)).toHaveCount(1);
    const mission = mapNode(page, MISSION);
    await pressMapControl(mission.getByRole("button", { name: "Collapse Mission 3" }));
    await expect(mapNode(page, OBJECTIVE)).toHaveCount(0);
    await pressMapControl(mission.getByRole("button", { name: "Expand Mission 3" }));
    await expect(mapNode(page, OBJECTIVE)).toHaveCount(1);
    await expect(mapNode(page, KPI)).toHaveCount(1);
  });

  await j.step(3, "Simpul Mission 3 › Add objective: misi dan tahun sudah terisi, simpan", async () => {
    await pressMapControl(mapNode(page, MISSION).getByRole("button", { name: "Add objective" }));
    const dialog = page.getByRole("dialog", { name: "Add objective" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("combobox", { name: /^Mission/ })).toHaveValue(/^3 · Layanan andal/);
    await expect(dialog.getByRole("combobox", { name: /^Year/ })).toHaveText(new RegExp(`^${year}`));
    await dialog.getByRole("textbox", { name: /^Objective name/ }).fill(name);
    await dialog.getByRole("button", { name: "Add objective" }).click();
    await expect(dialog).toBeHidden();
    await expect(toast(page, "Objective added")).toBeVisible();
    await expect(page).toHaveURL(/[?&]view=map\b/);
    await expect(mapNode(page, name)).toHaveCount(1);
  });

  await j.step(4, "Tab Objectives: objective baru ada di daftar dan di Mission 3", async () => {
    await openDivisionTab(page, "Objectives");
    await expect(page).not.toHaveURL(/[?&]view=map\b/);
    await expect(goalRow(page, name)).toBeVisible();
    const mission = await openMission(page, "Layanan andal");
    await expect(mission.getByRole("link", { name, exact: true })).toBeVisible();
  });

  await j.step(5, "Muat ulang: objective tetap di daftar dan tampil di Map di bawah Mission 3", async () => {
    await j.reload();
    await expect(goalRow(page, name)).toBeVisible();
    await openDivisionTab(page, "Map");
    await expect(mapNode(page, name)).toHaveCount(1);
    await expect(mapNode(page, name).getByRole("button", { name, exact: true })).toBeAttached();
  });
});
