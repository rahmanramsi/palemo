import { expect, test, type Page, type Route } from "@playwright/test";

const LIST_DELAY_MS = 2_500;
const STALE_AFTER_MS = 31_000;

async function signInAsAdmin(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Sign in as…" }).click();
  await page.getByRole("group", { name: "Palemo Dev" }).getByRole("menuitem", { name: /^Admin\b/ }).click();
  await expect(page.getByRole("main").getByRole("heading", { level: 1 }).first()).toBeVisible({ timeout: 30_000 });
}

async function openUsers(page: Page) {
  await page.getByRole("navigation").getByRole("link", { name: /^User\b/ }).first().click();
  await expect(page.getByRole("button", { name: "Aksi untuk Dev Admin" }).first()).toBeVisible({ timeout: 20_000 });
}

function delayUserLists(page: Page) {
  const seen: string[] = [];
  const handler = async (route: Route) => {
    const url = new URL(route.request().url());
    if (route.request().method() !== "GET" || url.pathname !== "/api/v1/users") return route.fallback();
    seen.push(url.search);
    await new Promise((r) => setTimeout(r, LIST_DELAY_MS));
    return route.fallback();
  };
  return { seen, install: () => page.route("**/api/v1/users?*", handler) };
}

function rowMenu(page: Page) {
  return page.getByRole("menu").filter({ has: page.getByRole("menuitem", { name: "Aktivitas" }) });
}

test("D-27 menu baris User tetap terbuka saat daftar difilter ulang", async ({ page }) => {
  await signInAsAdmin(page);
  await openUsers(page);
  const lists = delayUserLists(page);
  await lists.install();

  await page.getByPlaceholder("Nama atau email").fill("Dev Admin");
  await page.getByRole("button", { name: "Aksi untuk Dev Admin" }).first().click();
  await expect(rowMenu(page)).toBeVisible();

  await expect.poll(() => lists.seen.some((s) => s.includes("q=")), { timeout: 5_000 }).toBe(true);
  await expect(page).toHaveURL(/q=Dev/);
  await page.waitForResponse((r) => r.url().includes("/api/v1/users?") && r.url().includes("q="), { timeout: 10_000 });
  await page.waitForTimeout(300);
  await expect(rowMenu(page)).toBeVisible();

  await rowMenu(page).getByRole("menuitem", { name: "Aktivitas" }).click();
  await expect(page).toHaveURL(/\/audit\?.*user_id=/);
  await expect(page.getByRole("main").getByText("Dev Admin").first()).toBeVisible();
});

test("D-27 menu baris User tetap terbuka saat daftar dimuat ulang di latar", async ({ page }) => {
  await page.clock.install();
  await signInAsAdmin(page);
  await openUsers(page);
  const lists = delayUserLists(page);
  await lists.install();

  await page.getByRole("button", { name: "Aksi untuk Dev Admin" }).first().click();
  await expect(rowMenu(page)).toBeVisible();

  await page.clock.fastForward(STALE_AFTER_MS);
  const refetched = page.waitForResponse((r) => r.url().includes("/api/v1/users?"), { timeout: 15_000 });
  await page.evaluate(() => {
    window.dispatchEvent(new Event("offline"));
    window.dispatchEvent(new Event("online"));
  });
  await expect.poll(() => lists.seen.length, { timeout: 5_000 }).toBeGreaterThan(0);
  await expect(rowMenu(page)).toBeVisible();
  await refetched;
  await page.waitForTimeout(300);
  await expect(rowMenu(page)).toBeVisible();
  await expect(rowMenu(page).getByRole("menuitem", { name: "Aktivitas" })).toBeEnabled();
});
