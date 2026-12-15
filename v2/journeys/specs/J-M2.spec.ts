import { expect, test } from "../lib/journey";

const TEMPLATE = "E2E Template y17s";
const EXPECTED: [string, RegExp][] = [
  ["E2E Prepare", /Due Jan 6, 2027/],
  ["E2E Execute", /Due Jan 9, 2027/],
  ["E2E Report", /Due Jan 13, 2027/],
];

test("J-M2 Membuat project dari template dengan tanggal yang benar", async ({ j, page }) => {
  await j.login("manager");
  const main = page.getByRole("main");
  const name = j.uid("project");

  await j.step(1, `Projects › "Create project"`, async () => {
    await j.nav("Projects");
    await main.getByRole("link", { name: "Create project" }).click();
    await expect(main.getByRole("heading", { level: 1, name: "Create project" })).toBeVisible();
  });

  await j.step(2, `Pilih template, nama "${name}", divisi Operations, mulai 4 Jan 2027`, async () => {
    await main.getByRole("combobox", { name: "Template" }).click();
    await page.getByRole("option", { name: TEMPLATE, exact: true }).click();
    await main.getByRole("combobox", { name: /^Division/ }).click();
    await page.getByRole("option", { name: "Operations", exact: true }).click();
    await main.getByRole("textbox", { name: /^Project name/ }).fill(name);
    const start = main.getByRole("textbox", { name: /^Start date/ });
    await start.fill("01/04/2027");
    await start.press("Tab");
    await expect(start).toHaveValue("Jan 4, 2027");
    await expect(main.getByRole("textbox", { name: /^End date/ })).toHaveValue("Jan 13, 2027");
    const preview = main.getByRole("region", { name: /^Tasks/ });
    await expect(preview.getByRole("listitem").filter({ hasText: "E2E Prepare" })).toContainText("Jan 4 to 6, 2027");
  });

  await j.step(3, "Simpan (Create project)", async () => {
    await main.getByRole("button", { name: "Create project" }).click();
    await expect(main.getByRole("heading", { level: 1, name })).toBeVisible({ timeout: 20_000 });
  });

  const checkTasks = async () => {
    for (const [task, due] of EXPECTED) {
      const row = main.getByRole("row").filter({ hasText: task }).or(main.getByRole("listitem").filter({ hasText: task }));
      await expect(row.first()).toContainText(due);
    }
  };

  await j.step(4, "Lihat task project: tenggat = mulai + offset template", async () => {
    await checkTasks();
  });

  await j.step(5, "Muat ulang: task dan tanggal tetap", async () => {
    await j.reload();
    await expect(main.getByRole("heading", { level: 1, name })).toBeVisible();
    await checkTasks();
  });
});
