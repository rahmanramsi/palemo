import { currentYear } from "../lib/calendar";
import { definitionOf } from "../lib/facts";
import { expect, test } from "../lib/journey";
import { startInDivision } from "../lib/division";

test("J-M2 Membuat project dengan tanggal yang benar", async ({ j, page }) => {
  await j.login("manager");
  await startInDivision(j, "Operations");
  const main = page.getByRole("main");
  const name = j.uid("project");
  const year = currentYear() + 1;

  await j.step(1, `Projects › "Create project"`, async () => {
    await j.nav("Projects");
    await main.getByRole("link", { name: "Create project" }).first().click();
    await expect(main.getByRole("heading", { level: 1, name: "Create project" })).toBeVisible();
  });

  await j.step(2, `Nama "${name}", divisi Operations, 4 sampai 13 Jan ${year}`, async () => {
    await main.getByRole("combobox", { name: /^Division/ }).click();
    await page.getByRole("option", { name: "Operations", exact: true }).click();
    await main.getByRole("textbox", { name: /^Project name/ }).fill(name);
    const start = main.getByRole("textbox", { name: /^Start date/ });
    await start.fill(`01/04/${year}`);
    await start.press("Tab");
    await expect(start).toHaveValue(`Jan 4, ${year}`);
    const end = main.getByRole("textbox", { name: /^End date/ });
    await end.fill(`01/13/${year}`);
    await end.press("Tab");
    await expect(end).toHaveValue(`Jan 13, ${year}`);
  });

  await j.step(3, "Simpan (Create project): Detail project menampilkan tanggal yang diisi", async () => {
    await main.getByRole("button", { name: "Create project" }).click();
    await expect(main.getByRole("heading", { level: 1, name })).toBeVisible({ timeout: 20_000 });
    await expect(definitionOf(main, "Dates")).toHaveText(`Jan 4 to 13, ${year}`);
  });

  await j.step(4, "Muat ulang: tanggal tetap", async () => {
    await j.reload();
    await expect(main.getByRole("heading", { level: 1, name })).toBeVisible();
    await expect(definitionOf(main, "Dates")).toHaveText(`Jan 4 to 13, ${year}`);
  });
});
