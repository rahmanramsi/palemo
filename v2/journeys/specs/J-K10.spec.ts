import { expect, test } from "../lib/journey";
import { cameraPhotoFile, chooseFiles, pdfFile } from "../lib/files";

test("J-K10 PIC melampirkan bukti hasil saat mengisi realisasi KPI", async ({ j, page }) => {
  await j.login("staff", { as: "PIC KPI (Staff)" });
  const kpi = "Inspeksi keselamatan dilakukan";
  const main = page.getByRole("main");
  const myKpis = main.getByRole("region", { name: /^KPIs \d{4}$/ });
  const dialog = page.getByRole("dialog", { name: "Record actual" });
  const evidence = dialog.locator('section[data-slot="checkin-evidence"]');
  const link = `https://example.test/${j.uid("laporan-k10").toLowerCase().replace(/[^a-z0-9-]+/g, "-")}`;
  const file = "Berita acara inspeksi.pdf";
  const photoName = "Foto inspeksi lapangan.jpg";
  let period = "";

  await j.step(1, `Dari beranda buka My KPIs › Record actual untuk "${kpi}"`, async () => {
    await j.nav("My KPIs");
    await expect(main.getByRole("heading", { level: 1, name: "My KPIs" })).toBeVisible();
    await myKpis.getByRole("button", { name: `Record actual for ${kpi}` }).click();
    await expect(dialog).toBeVisible();
    period = (await dialog.getByRole("combobox", { name: "Period" }).innerText()).trim();
    await dialog.getByRole("textbox", { name: "Value" }).fill("4");
    await expect(evidence.getByRole("heading", { name: "Evidence" }).or(evidence.getByText("Evidence", { exact: true })).first()).toBeVisible();
  });

  await j.step(2, "Evidence › Add link: isi tautan laporan", async () => {
    await evidence.getByRole("button", { name: "Add link" }).click();
    const form = evidence.locator('[data-slot="evidence-link-form"]');
    await form.getByRole("textbox", { name: "Link" }).fill(link);
    await form.getByRole("textbox", { name: "Label (optional)" }).fill("Laporan inspeksi");
    await form.getByRole("button", { name: "Add link" }).click();
    await expect(form).toBeHidden();
    await expect(evidence.getByText("Laporan inspeksi")).toBeVisible();
  });

  await j.step(3, `Evidence › Add file: pilih "${file}"`, async () => {
    await chooseFiles(page, evidence.getByRole("button", { name: "Add file" }), [pdfFile(file)]);
    await expect(evidence.getByText(file)).toBeVisible();
  });

  await j.step(4, "Evidence › Add file: foto kamera 4032×3024 sekitar 5 MB", async () => {
    const photo = cameraPhotoFile(photoName);
    expect(photo.buffer.length).toBeGreaterThan(4_500_000);
    await chooseFiles(page, evidence.getByRole("button", { name: "Add file" }), [photo]);
    await expect(evidence.getByText(photoName)).toBeVisible({ timeout: 60_000 });
  });

  await j.step(5, "Save actual", async () => {
    await dialog.getByRole("button", { name: "Save actual" }).click();
    await expect(dialog).toBeHidden({ timeout: 20_000 });
    await expect(page.getByRole("region", { name: "Notifications" }).getByText(new RegExp(`Actual for ${period} saved`)).first()).toBeVisible();
  });

  await j.step(6, "Buka KPI › riwayat periode › 3 evidence items: tautan, berkas, dan foto", async () => {
    await myKpis.getByRole("link", { name: kpi, exact: true }).click();
    await expect(main.getByRole("heading", { level: 1, name: kpi })).toBeVisible();
    const toggle = main.getByRole("button", { name: "3 evidence items" }).filter({ visible: true }).first();
    await toggle.scrollIntoViewIfNeeded();
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    const list = main.locator('ul[data-slot="period-evidence-list"]').filter({ visible: true }).first();
    await expect(list.getByRole("listitem")).toHaveCount(3);
    await expect(list.getByRole("link", { name: /Laporan inspeksi/ })).toHaveAttribute("href", link);
    await expect(list.getByRole("link", { name: `Download ${file}` })).toBeVisible();
    await expect(list.getByRole("link", { name: `Download ${photoName}` })).toBeVisible();
  });

  await j.step(7, "Muat ulang: bukti tetap ada", async () => {
    await j.reload();
    const toggle = main.getByRole("button", { name: "3 evidence items" }).filter({ visible: true }).first();
    await expect(toggle).toBeVisible();
  });
});
