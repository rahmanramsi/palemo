import { aboutDivision, missionSection, openMyDivision } from "../lib/division";
import { expect, test } from "../lib/journey";

test("J-K1 Mengubah visi, menambah misi, membuat objective tahun depan", async ({ j, page }) => {
  await j.login("supervisor");
  const mission = j.uid("misi");
  const objective = j.uid("objective");
  const stamp = mission.replace("JRN misi ", "");
  let vision = "";

  async function expectVisionAndMission() {
    await expect((await aboutDivision(page)).getByText(vision)).toBeVisible();
    const heading = missionSection(page, mission).getByRole("heading", { level: 3 });
    await heading.scrollIntoViewIfNeeded();
    await expect(heading).toHaveText(new RegExp(`^Mission\\s*\\d+\\s*${mission}$`));
    await expect(heading).toBeInViewport({ ratio: 1 });
  }

  await j.step(1, "\"Edit vision and missions\": ubah visi, Add mission JRN, simpan sekali", async () => {
    await openMyDivision(j);
    await expect(page.getByRole("heading", { level: 1, name: "Operations" })).toBeVisible();
    await page.getByRole("main").getByRole("button", { name: "Edit vision and missions" }).click();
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

  await j.step(3, "Add objective di misi baru: Year dan Mission sudah terisi; objective tampil di daftar, lalu buka", async () => {
    const section = missionSection(page, mission);
    await section.getByRole("button", { name: /^Add objective to mission \d+$/ }).click();
    const dialog = page.getByRole("dialog", { name: "Add objective" });
    await expect(dialog.getByRole("combobox", { name: /^Year/ })).toHaveText(/2027/);
    await expect(dialog.getByRole("combobox", { name: /^Mission/ })).toHaveValue(new RegExp(mission));
    await dialog.getByRole("textbox", { name: /^Objective name/ }).fill(objective);
    await dialog.getByRole("button", { name: "Add objective" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("heading", { level: 2, name: "Objectives 2027" })).toBeVisible();
    const link = section.getByRole("link", { name: objective, exact: true });
    await expect(link).toBeFocused();
    await link.click();
    await expect(page.getByRole("heading", { level: 1, name: objective })).toBeVisible();
    await expect(page.getByText(new RegExp(`^\\d+ · ${mission}$`))).toBeVisible();
  });

  await j.step(4, "Muat ulang, lalu kembali ke Operations: misi, visi, objective 2027 tetap", async () => {
    await j.reload();
    await expect(page.getByRole("heading", { level: 1, name: objective })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Operations", exact: true })).toBeVisible();
    await expect(page.getByRole("main").getByText("2027", { exact: true }).first()).toBeVisible();
    await page.getByRole("navigation", { name: /breadcrumb/i }).getByRole("link", { name: "Operations" }).click();
    await expectVisionAndMission();
    if ((await page.getByRole("combobox", { name: "Year" }).textContent())?.trim() !== "2027") {
      await page.getByRole("combobox", { name: "Year" }).click();
      await page.getByRole("option", { name: "2027" }).click();
    }
    await expect(page.getByRole("heading", { level: 2, name: "Objectives 2027" })).toBeVisible();
    await expect(missionSection(page, mission).getByRole("link", { name: objective, exact: true })).toBeVisible();
  });
});
