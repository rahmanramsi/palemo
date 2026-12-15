import { expect, test } from "../lib/journey";

test("J-A3 Menelusuri jejak perubahan di Log audit", { tag: "@mobile" }, async ({ j, page }) => {
  await j.login("admin");
  const filters = page.getByRole("search", { name: "Filter event audit" });
  const events = () => page.getByRole("table", { name: /^Event audit/ }).or(page.getByRole("list", { name: /^Event audit/ })).first();
  const detailBtn = () => page.getByRole("button", { name: /^Tampilkan perubahan/ });
  const items = () => events().getByRole("row").filter({ has: detailBtn() })
    .or(events().getByRole("listitem").filter({ has: detailBtn() }));
  let entityId = "";

  await j.step(1, "Buka Log audit", async () => {
    await j.nav("Log audit");
    await expect(page.getByRole("heading", { level: 1, name: "Log audit" })).toBeVisible();
    await expect(items().first()).toBeVisible();
  });

  await j.step(2, "Filter Tipe entitas Divisi dan Oleh Dev Admin (langsung tersaring)", async () => {
    const openFilters = page.getByRole("button", { name: "Filter", exact: true });
    if (j.isMobile && (await openFilters.isVisible())) await openFilters.click();
    await filters.getByRole("combobox", { name: "Tipe entitas" }).click();
    await page.getByRole("option", { name: "Divisi", exact: true }).click();
    const who = filters.getByRole("combobox", { name: "Oleh" });
    if (await who.isEditable()) {
      await who.fill("Dev Admin");
    } else {
      await who.click();
      await page.getByRole("dialog").last().getByRole("combobox").or(page.getByRole("dialog").last().getByRole("searchbox")).first().fill("Dev Admin");
    }
    await page.getByRole("option", { name: /^Dev Admin\b/ }).click();
    if (j.isMobile && (await page.getByRole("dialog", { name: /Filter/ }).isVisible())) await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: /^Terapkan/ })).toHaveCount(0);
    await j.settle();
    await expect(items().first()).toBeVisible();
    const n = await items().count();
    for (let i = 0; i < Math.min(n, 10); i++) {
      await expect(items().nth(i)).toContainText("Dev Admin");
      await expect(items().nth(i)).toContainText(/Divisi|divisi/);
      await expect(items().nth(i)).not.toContainText(/Item checklist|Dev Staff\b.*ditambahkan/);
    }
  });

  await j.step(3, "Buka detail event: pelaku, waktu, entitas, sebelum/sesudah", async () => {
    await items().first().getByRole("button", { name: /^Tampilkan perubahan/ }).click();
    const dlg = page.getByRole("dialog", { name: "Event audit", exact: true });
    await expect(dlg).toBeVisible();
    await expect(dlg.getByRole("time").first()).toBeVisible();
    await expect(dlg.getByRole("definition").filter({ hasText: "Dev Admin" }).first()).toBeVisible();
    await expect(dlg.getByRole("term").filter({ hasText: "Tipe entitas" })).toBeVisible();
    await expect(dlg.getByRole("definition").filter({ hasText: /^Divisi$/ })).toBeVisible();
    entityId = ((await dlg.getByRole("term").filter({ hasText: "ID entitas" }).locator("xpath=following-sibling::*[1]").getByRole("code").textContent()) ?? "").trim();
    expect(entityId).toMatch(/^[0-9a-f-]{36}$/);
    const changes = dlg.getByRole("region", { name: "Perubahan" });
    await expect(changes.getByText("Sebelum").first()).toBeVisible();
    await expect(changes.getByText("Sesudah").first()).toBeVisible();
    await expect(dlg).not.toContainText(/password|kata sandi|token|secret|rahasia|cookie/i);
    await dlg.getByRole("button", { name: "Tutup" }).last().click();
    await expect(dlg).toBeHidden();
  });

  await j.step(4, "Semua event entitas ini: hanya event entitas yang sama", async () => {
    await items().first().getByRole("button", { name: "Semua event entitas ini" }).click();
    await j.settle();
    const openFilters = page.getByRole("button", { name: "Filter", exact: true });
    if (j.isMobile && (await openFilters.isVisible())) await openFilters.click();
    await expect(filters.getByRole("textbox", { name: "ID entitas" })).toHaveValue(entityId);
    if (j.isMobile && (await page.getByRole("dialog", { name: /Filter/ }).isVisible())) await page.keyboard.press("Escape");
    const short = entityId.slice(-8);
    await expect(items().first()).toBeVisible();
    const n = await items().count();
    for (let i = 0; i < Math.min(n, 10); i++) await expect(items().nth(i)).toContainText(short);
  });
});
