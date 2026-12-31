import { aboutDivision, chooseDivisionMenu, closeAboutDivision, expectObjectiveOpen, goalReader, goalRow, openMission, openMyDivision } from "../lib/division";
import { expect, test } from "../lib/journey";

test("J-K1 Mengubah visi, menambah misi, membuat objective tahun depan", async ({ j, page }) => {
  await j.login("supervisor");
  const mission = j.uid("misi");
  const objective = j.uid("objective");
  const stamp = mission.replace("JRN misi ", "");
  let vision = "";

  async function expectVisionAndMission() {
    await expect((await aboutDivision(page)).getByText(vision)).toBeVisible();
    await closeAboutDivision(page);
    const reader = await openMission(page, mission);
    await expect(reader.getByText(/^Mission \d+$/).first()).toBeVisible();
  }

  await j.step(1, "Menu divisi › \"Edit vision and missions\": ubah visi, Add mission JRN, simpan sekali", async () => {
    await openMyDivision(j);
    await expect(page.getByRole("heading", { level: 1, name: "Operations" })).toBeVisible();
    await chooseDivisionMenu(page, /^Edit vision and missions$/);
    const dialog = page.getByRole("dialog", { name: "Edit vision and missions" });
    const visionBox = dialog.getByRole("textbox", { name: "Vision", exact: true });
    const base = (await visionBox.inputValue()).replace(/ JRN.*$/, "");
    vision = `${base} JRN ${stamp}`;
    await visionBox.fill(vision);
    await dialog.getByRole("button", { name: "Add mission", exact: true }).click();
    const missionBox = dialog.getByRole("textbox", { name: /^Mission \d+$/ }).last();
    await expect(missionBox).toBeFocused();
    await expect(missionBox).toHaveValue("");
    await missionBox.fill(mission);
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expectVisionAndMission();
  });

  await j.step(2, "Ganti Year di bar atas ke 2027", async () => {
    await page.getByRole("combobox", { name: "Year" }).click();
    await page.getByRole("option", { name: "2027" }).click();
    await expect(page.getByRole("heading", { level: 2, name: "Objectives 2027" })).toBeVisible();
  });

  await j.step(3, "Misi baru › Add objective: Year dan Mission sudah terisi; objective tampil di daftar, lalu buka", async () => {
    const reader = await openMission(page, mission);
    await reader.getByRole("button", { name: /^Add objective to mission \d+$/ }).click();
    const dialog = page.getByRole("dialog", { name: "Add objective" });
    await expect(dialog.getByRole("combobox", { name: /^Year/ })).toHaveText(/2027/);
    await expect(dialog.getByRole("combobox", { name: /^Mission/ })).toHaveValue(new RegExp(mission));
    await dialog.getByRole("textbox", { name: /^Objective name/ }).fill(objective);
    await dialog.getByRole("button", { name: "Add objective" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("heading", { level: 2, name: "Objectives 2027" })).toBeVisible();
    await goalRow(page, objective).click();
    await expectObjectiveOpen(page, objective);
    await expect(goalReader(page).getByRole("link", { name: new RegExp(`^Mission \\d+ ${mission}$`) })).toBeVisible();
  });

  await j.step(4, "Muat ulang, lalu buka My division lagi: misi, visi, objective 2027 tetap", async () => {
    await j.reload();
    await expect(page.getByRole("heading", { level: 1, name: "Operations" })).toBeVisible();
    await expectObjectiveOpen(page, objective);
    await expect(page.getByRole("combobox", { name: "Year" })).toHaveText(/2027/);
    await openMyDivision(j);
    await expectVisionAndMission();
    if ((await page.getByRole("combobox", { name: "Year" }).textContent())?.trim() !== "2027") {
      await page.getByRole("combobox", { name: "Year" }).click();
      await page.getByRole("option", { name: "2027" }).click();
    }
    await expect(page.getByRole("heading", { level: 2, name: "Objectives 2027" })).toBeVisible();
    await expect(goalRow(page, objective)).toBeVisible();
  });
});
