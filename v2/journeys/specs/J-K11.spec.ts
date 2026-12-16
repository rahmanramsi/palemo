import type { Page } from "@playwright/test";
import { expect, test } from "../lib/journey";
import { pickPeople } from "../lib/people";

const kpiItem = (page: Page, name: string) => {
  const kpis = page.getByRole("region", { name: "KPIs" });
  return kpis.getByRole("row").or(kpis.getByRole("listitem")).filter({ hasText: name });
};

test("J-K11 Supervisor mewajibkan bukti hasil KPI lalu memberi feedback realisasi ke PIC", async ({ j, page }) => {
  const objective = j.uid("objective K11");
  const kpi = `${objective} · KPI`;
  const note = "Lampirkan berita acara inspeksi";
  const link = `https://example.test/${j.uid("bukti-k11").toLowerCase().replace(/[^a-z0-9-]+/g, "-")}`;
  const main = page.getByRole("main");
  const checkin = page.getByRole("dialog", { name: "Record actual" });
  const evidence = checkin.locator('section[data-slot="checkin-evidence"]');
  let period = "";

  await j.login("supervisor");

  await j.step(1, "Buat objective JRN di misi Layanan andal", async () => {
    await page.getByRole("button", { name: "Create objective", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Create objective" });
    await dialog.getByRole("textbox", { name: /Objective name/ }).fill(objective);
    await dialog.getByRole("combobox", { name: /^Mission/ }).click();
    await page.getByRole("option", { name: /Layanan andal/ }).click();
    await dialog.getByRole("button", { name: "Create objective" }).click();
    await expect(page.getByRole("heading", { level: 1, name: objective })).toBeVisible();
  });

  await j.step(2, "Add KPI: target 100, PIC Dev Staff, centang \"Evidence required\"", async () => {
    await page.getByRole("region", { name: "KPIs" }).getByRole("link", { name: "Add KPI" }).first().click();
    await expect(page.getByRole("heading", { level: 1, name: "Add KPI" })).toBeVisible();
    await page.getByRole("textbox", { name: /^KPI name/ }).fill(kpi);
    await page.getByRole("textbox", { name: "Starting value" }).fill("0");
    await page.getByRole("textbox", { name: "Target" }).fill("100");
    await pickPeople(j, main, "Person in charge", ["Dev Staff"]);
    await page.getByRole("checkbox", { name: "Evidence required" }).check();
    await main.getByRole("button", { name: "Add KPI", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: objective })).toBeVisible();
  });

  await j.step(3, "Record actual tanpa bukti: dialog menolak dengan \"Add at least one evidence item.\"", async () => {
    await page.getByRole("button", { name: `Record actual for ${kpi}` }).click();
    await expect(checkin).toBeVisible();
    period = (await checkin.getByRole("combobox", { name: "Period" }).innerText()).trim();
    await expect(evidence.getByRole("heading", { name: /^Evidence/ })).toContainText("required");
    await checkin.getByRole("textbox", { name: /^Value/ }).fill("40");
    await checkin.getByRole("button", { name: "Save actual" }).click();
    await expect(evidence.getByRole("alert")).toHaveText("Add at least one evidence item.");
    await expect(checkin).toBeVisible();
  });

  await j.step(4, "Evidence › Add link, lalu Save actual", async () => {
    await evidence.getByRole("button", { name: "Add link" }).click();
    const form = evidence.locator('[data-slot="evidence-link-form"]');
    await form.getByRole("textbox", { name: "Link" }).fill(link);
    await form.getByRole("button", { name: "Add link" }).click();
    await expect(form).toBeHidden();
    await checkin.getByRole("button", { name: "Save actual" }).click();
    await expect(checkin).toBeHidden({ timeout: 20_000 });
    await expect(page.getByRole("region", { name: "Notifications" }).getByText(new RegExp(`Actual for ${period} saved`)).first()).toBeVisible();
  });

  await j.step(5, `Buka KPI › periode ${period || "berjalan"} › Feedback: "Evidence missing" dengan catatan`, async () => {
    await kpiItem(page, kpi).getByRole("link", { name: kpi, exact: true }).click();
    await expect(main.getByRole("heading", { level: 1, name: kpi })).toBeVisible();
    const give = main.getByRole("button", { name: `Give feedback for ${period}` }).filter({ visible: true }).first();
    await give.scrollIntoViewIfNeeded();
    await give.click();
    const dialog = page.getByRole("dialog", { name: "Give feedback" });
    await expect(dialog.getByRole("radio", { name: "Evidence missing" })).toBeChecked();
    await dialog.getByRole("textbox", { name: /^Note/ }).fill(note);
    await dialog.getByRole("button", { name: "Send feedback" }).click();
    await expect(dialog).toBeHidden();
    await expect(main.getByRole("button", { name: "1 feedback note" }).filter({ visible: true }).first()).toBeVisible();
  });

  await j.step(6, "Supervisor keluar", async () => {
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  });

  await j.login("staff", { as: "PIC KPI (Staff)" });

  await j.step(7, "Staff: lonceng › Inbox › baris KPI feedback dari Dev Supervisor", async () => {
    await page.getByRole("link", { name: /^Inbox/ }).first().click();
    await expect(main.getByRole("heading", { level: 1, name: "Inbox" })).toBeVisible();
    const row = main.getByRole("link", { name: new RegExp(objective) });
    await expect(row).toContainText("KPI feedback");
    await expect(row).toContainText("Dev Supervisor");
    await row.click();
    await expect(main.getByRole("heading", { level: 1, name: kpi })).toBeVisible();
  });

  await j.step(8, "Detail KPI › 1 feedback note: \"Evidence missing\" dan catatannya", async () => {
    const toggle = main.getByRole("button", { name: "1 feedback note" }).filter({ visible: true }).first();
    await toggle.scrollIntoViewIfNeeded();
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    const list = main.locator('ul[data-slot="period-feedback-list"]').filter({ visible: true }).first();
    await expect(list).toContainText("Evidence missing");
    await expect(list).toContainText(note);
    await expect(list).toContainText("Dev Supervisor");
  });
});
