import { endOfYear } from "../lib/calendar";
import { expect, test } from "../lib/journey";
import { dragCardToLane, projectBoard, projectCard, projectLaneHeading } from "../lib/supervisor-board";

test("J-T3 Menambah kolom kustom di Board project lalu memindahkan kartu ke kolom itu", async ({ j, page }) => {
  const project = j.uid("project T3");
  const title = `${project} · kolom`;
  const column = "JRN Uji";
  const main = page.getByRole("main");
  const notifications = page.getByRole("region", { name: "Notifications" });
  const editor = page.getByRole("dialog", { name: "Edit columns" });

  await j.login("supervisor");

  await j.step(1, "Projects › Create project JRN di Operations", async () => {
    await j.nav("Projects");
    await expect(page.getByRole("heading", { level: 1, name: "Projects" })).toBeVisible();
    await main.getByRole("link", { name: "Create project" }).first().click();
    await expect(page.getByRole("heading", { level: 1, name: "Create project" })).toBeVisible();
    const division = page.getByRole("combobox", { name: /^Division/ });
    await expect(division.or(main.getByText("Division", { exact: true })).first()).toBeVisible();
    if (await division.count()) {
      if ((await division.inputValue()) !== "Operations") {
        await page.getByRole("button", { name: "Show divisions" }).click();
        await page.getByRole("option", { name: "Operations", exact: true }).click();
      }
      await expect(division).toHaveValue("Operations");
    }
    await page.getByRole("textbox", { name: /^Project name/ }).fill(project);
    await page.getByRole("textbox", { name: /^End date/ }).fill(endOfYear());
    await main.getByRole("button", { name: "Create project" }).click();
    await expect(page.getByRole("heading", { level: 1, name: project })).toBeVisible();
  });

  await j.step(2, "Create task di project, lalu tab Board", async () => {
    await main.getByRole("button", { name: "Create task" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Create task" });
    await dialog.getByRole("textbox", { name: "Title" }).fill(title);
    await dialog.getByRole("button", { name: "Create task" }).click();
    await expect(dialog).toBeHidden();
    await main.getByRole("tablist", { name: "View" }).getByRole("tab", { name: "Board" }).click();
    await expect(projectBoard(page)).toBeVisible();
    await expect(projectCard(page, "To do", title)).toBeVisible();
  });

  await j.step(3, "Board options › Edit columns › Add column JRN Uji (In progress) › Save", async () => {
    await main.getByRole("button", { name: "Board options", exact: true }).click();
    await page.getByRole("menuitem", { name: "Edit columns", exact: true }).click();
    await expect(editor).toBeVisible();
    await editor.getByRole("button", { name: "Add column" }).click();
    await editor.getByRole("textbox", { name: "Column name" }).last().fill(column);
    await expect(editor.getByRole("combobox", { name: `Category of ${column}` })).toContainText("In progress");
    await editor.getByRole("button", { name: "Save", exact: true }).click();
    await expect(notifications.getByText("Columns saved").first()).toBeVisible();
    await expect(editor).toBeHidden();
    await expect(projectLaneHeading(page, column)).toBeVisible();
  });

  await j.step(4, "Seret kartu ke kolom JRN Uji: kartu pindah ke kolom baru", async () => {
    await expect(page.getByRole("button", { name: `Move ${title} to…` })).toHaveCount(0);
    await dragCardToLane(page, title, column);
    await expect(notifications.getByText(`Moved to ${column}`).first()).toBeVisible();
    await expect(projectCard(page, column, title)).toBeVisible();
    await expect(projectCard(page, "To do", title)).toHaveCount(0);
  });

  await j.step(5, "Muat ulang: kolom dan posisi kartu tetap", async () => {
    await j.reload();
    await expect(projectBoard(page)).toBeVisible();
    await expect(projectLaneHeading(page, column)).toBeVisible();
    await expect(projectCard(page, column, title)).toBeVisible();
  });
});
