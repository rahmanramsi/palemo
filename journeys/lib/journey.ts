import { test as base, expect, type BrowserContext, type Locator, type Page, type TestInfo } from "@playwright/test";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { summarizeError } from "./errors";
import { overlayInit } from "./overlay";
import { bindKeyboard, installHumanActions, isHumanPace, Pacer, setActivePacer } from "./pace";
import { DIRS, FFMPEG } from "./paths";
import { measureScreenBudget, recordScreenBudget } from "./screen-budget";
import { isPool, poolBaseURL } from "./pool";

const ENCODER_THREADS_PER_POOL_WORKER = process.env.FFMPEG_THREADS ?? (isPool ? "2" : "");

export { expect, summarizeError };

export type Role = "staff" | "supervisor" | "manager" | "admin" | "platform";
export const ROLE_LABEL: Record<Role, string> = {
  staff: "Staff",
  supervisor: "Supervisor",
  manager: "Manager",
  admin: "Admin",
  platform: "Platform owner",
};

export type StepRecord = {
  n: number | string;
  text: string;
  startMs: number;
  endMs: number | null;
  status: "running" | "passed" | "failed";
  screenshot: string | null;
};

export type JourneyRecord = {
  id: string;
  title: string;
  name: string;
  file: string;
  project: string;
  width: number;
  height: number;
  role: string;
  account: Role | null;
  status: "passed" | "failed" | "skipped";
  message: string | null;
  failingStep: { n: number | string; text: string; atMs: number } | null;
  steps: StepRecord[];
  mp4: string | null;
  screenshots: string[];
  trace: string | null;
  startedAt: string;
  durationMs: number;
};

export interface Journey {
  readonly id: string;
  readonly project: string;
  readonly isMobile: boolean;
  readonly page: Page;
  login(role: Role, opts?: { as?: string; email?: string }): Promise<void>;
  step<T>(n: number, text: string, fn: () => Promise<T>): Promise<T>;
  nav(label: string | RegExp): Promise<void>;
  account(item: string | RegExp): Promise<void>;
  reload(): Promise<void>;
  settle(ms?: number): Promise<void>;
  uid(label?: string): string;
}

const STEP_CAPTION_MIN_ON_SCREEN_MS = Number(process.env.STEP_MIN_MS ?? (isHumanPace ? 2500 : 0));
const NETWORK_IDLE_WAIT_CAP_MS = 8_000;
const MAX_SIGN_IN_ATTEMPTS_UNDER_LOAD = 2;

const RUN_STAMP = (() => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
})();

export function slugify(s: string, max = 48): string {
  return (
    s
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, max)
      .replace(/-+$/g, "") || "x"
  );
}

export async function expectDrawerInPlace(drawer: Locator): Promise<void> {
  await expect.poll(async () => (await drawer.boundingBox())?.x, "navigasi ponsel selesai bergeser").toBe(0);
}

const PHONE_BELOW_WIDTH = 768;

export function isPhone(page: Page): boolean {
  return (page.viewportSize()?.width ?? PHONE_BELOW_WIDTH) < PHONE_BELOW_WIDTH;
}

const NAV_SHEET_BELOW_WIDTH = 1024;
const ACCOUNT_BUTTON = /(account menu for|menu akun) /;

export function hasNavSheet(page: Page): boolean {
  return (page.viewportSize()?.width ?? PHONE_BELOW_WIDTH) < NAV_SHEET_BELOW_WIDTH;
}

const SIDEBAR = /^(Sidebar|Bilah samping)$/;
const SUBMENU_TOGGLE = /^(Expand|Buka) (Tasks|Tugas|Projects|Proyek)$/;
const CONSOLE_PANEL = /^(Admin console|Konsol admin)$/;
const CONSOLE_ENTRY = /^(Admin console|Konsol admin|Ecopa integration|Integrasi Ecopa)$/;
const OPEN_PALEMO = /^(Open Palemo|Buka Palemo)$/;
export const SHELL_PANEL = /^(Work|Kerja|Strategy|Strategi|Knowledge|Pengetahuan|Admin console|Konsol admin)$/;

const SPACES = [
  {
    panel: /^(Work|Kerja)$/,
    link: /^(Work|Kerja)(,|$)/,
    labels: [
      ...["Tasks", "All tasks", "Assigned to me", "Followed", "Review queue", "Projects", "Create project"],
      ...["Tugas", "Semua tugas", "Ditugaskan ke saya", "Diikuti", "Antrean review", "Proyek", "Buat proyek"],
    ],
  },
  {
    panel: /^(Strategy|Strategi)$/,
    link: /^(Strategy|Strategi)(,|$)/,
    labels: ["Goals", "Performance", "Workload", "Members", "Tujuan", "Kinerja", "Beban kerja", "Anggota"],
  },
  { panel: /^(Knowledge|Pengetahuan)$/, link: /^(Knowledge|Pengetahuan)(,|$)/, labels: ["All documents", "Semua dokumen"] },
];
const CONSOLE_LABELS = ["Users", "Divisions", "Audit log", "Settings", "Ecopa", "Pengguna", "Divisi", "Log audit", "Pengaturan"];
const GOAL_TAB_LABELS = ["Map", "Division goals", "My KPIs", "Peta", "Tujuan divisi", "KPI saya"];
const KNOWLEDGE_LABELS = ["Knowledge", "Pengetahuan"];

const matchesAny = (name: RegExp, labels: readonly string[]) => labels.some((label) => name.test(label));

export function navDrawer(page: Page): Locator {
  return page.getByRole("dialog", { name: SIDEBAR });
}

export async function openNavDrawer(page: Page): Promise<Locator> {
  const drawer = navDrawer(page);
  if (await drawer.isVisible().catch(() => false)) return drawer;
  await page.getByRole("main").getByRole("button", { name: /^(Open navigation|Buka navigasi)(,|$)/ }).first().click();
  await expect(drawer).toBeVisible();
  await expectDrawerInPlace(drawer);
  return drawer;
}

export async function shellRootOf(page: Page): Promise<Locator> {
  return hasNavSheet(page) ? openNavDrawer(page) : page.getByRole("complementary", { name: SIDEBAR });
}

export function shellPanel(root: Locator, name: RegExp = SHELL_PANEL): Locator {
  return root.getByRole("navigation", { name });
}

async function panelAfter(page: Page, name: RegExp, open: (root: Locator) => Promise<void>): Promise<Locator> {
  const root = await shellRootOf(page);
  await expect(shellPanel(root)).toBeVisible();
  if (!(await shellPanel(root, name).isVisible())) await open(root);
  await expect(async () => {
    await expect(shellPanel(await shellRootOf(page), name)).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  return shellPanel(await shellRootOf(page), name);
}

async function openConsole(page: Page): Promise<Locator> {
  return panelAfter(page, CONSOLE_PANEL, async (root) => {
    await root.getByRole("button", { name: ACCOUNT_BUTTON }).click();
    await page.getByRole("menuitem", { name: CONSOLE_ENTRY }).click();
    if (hasNavSheet(page)) await expect(navDrawer(page)).toBeHidden();
  });
}

export async function openSpacePanel(page: Page, name: "Work" | "Strategy" | "Knowledge"): Promise<Locator> {
  return openSpace(page, SPACES.find(({ panel }) => panel.test(name))!);
}

async function openSpace(page: Page, space: (typeof SPACES)[number]): Promise<Locator> {
  const root = await shellRootOf(page);
  await expect(shellPanel(root)).toBeVisible();
  if (await shellPanel(root, CONSOLE_PANEL).isVisible()) {
    await shellPanel(root, CONSOLE_PANEL).getByRole("link", { name: OPEN_PALEMO }).click();
    if (hasNavSheet(page)) await expect(navDrawer(page)).toBeHidden();
    else await expect(shellPanel(root, CONSOLE_PANEL)).toBeHidden();
  }
  return panelAfter(page, space.panel, (shell) =>
    shell.getByRole("navigation", { name: /^(Spaces|Ruang)$/ }).getByRole("link", { name: space.link }).click(),
  );
}

export async function closeNavDrawer(page: Page): Promise<void> {
  if (!hasNavSheet(page)) return;
  const drawer = navDrawer(page);
  await expect(async () => {
    if (await drawer.isVisible().catch(() => false)) await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden({ timeout: 1_000 });
  }).toPass({ timeout: 10_000 });
}

async function clickIn(panel: Locator, name: RegExp): Promise<void> {
  const listed = panel.getByRole("link", { name });
  const closed = panel.getByRole("button", { name: SUBMENU_TOGGLE });
  while (!(await listed.count()) && (await closed.count())) await closed.first().click();
  await listed.first().click();
}

export async function clickShellLink(page: Page, name: RegExp): Promise<void> {
  if (matchesAny(name, GOAL_TAB_LABELS)) {
    await clickShellLink(page, /^(Goals|Tujuan)(,|$)/);
    await closeNavDrawer(page);
    await page.getByRole("main").getByRole("tablist", { name: /^(Goals|Tujuan)$/ }).getByRole("tab", { name }).click();
    return;
  }
  const wanted = matchesAny(name, KNOWLEDGE_LABELS) ? /^(All documents|Semua dokumen)$/ : name;
  const space = SPACES.find(({ labels }) => matchesAny(wanted, labels));
  if (space) return clickIn(await openSpace(page, space), wanted);
  if (matchesAny(wanted, CONSOLE_LABELS)) return clickIn(await openConsole(page), wanted);
  throw new Error(`No menu item matches ${String(name)}`);
}

function parseTitle(testInfo: TestInfo): { id: string; rest: string } {
  const m = testInfo.title.match(/^(J-[A-Z]+\d+[a-z]?)\b\s*[—–:-]?\s*(.*)$/);
  if (m) return { id: m[1]!, rest: m[2]!.trim() };
  return { id: path.basename(testInfo.file).replace(/\.spec\.ts$/, ""), rest: testInfo.title };
}

const anchored = (label: string | RegExp) =>
  typeof label === "string" ? new RegExp(`(^|\\s)${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\s|,|$)`) : label;

export const test = base.extend<{ j: Journey }>({
  baseURL: async ({ baseURL }, use, testInfo) => {
    await use(isPool ? poolBaseURL(testInfo.parallelIndex) : baseURL);
  },

  context: async ({ browser, viewport, isMobile, hasTouch, deviceScaleFactor, locale, timezoneId, baseURL }, use) => {
    const size = viewport ?? { width: 1280, height: 800 };
    fs.mkdirSync(DIRS.raw, { recursive: true });
    const ctx = await browser.newContext({
      viewport: size,
      isMobile,
      hasTouch,
      deviceScaleFactor,
      locale,
      timezoneId,
      baseURL,
      recordVideo: { dir: DIRS.raw, size },
    });
    await use(ctx);
    await ctx.close().catch(() => undefined);
  },

  j: async ({ context, page, isMobile, viewport }, use, testInfo) => {
    const { id, rest } = parseTitle(testInfo);
    const project = testInfo.project.name;
    const size = viewport ?? { width: 1280, height: 800 };
    const shotDir = path.join(DIRS.shots, `${id}-${project}`);
    fs.rmSync(shotDir, { recursive: true, force: true });
    fs.mkdirSync(shotDir, { recursive: true });
    for (const d of [DIRS.videos, DIRS.records]) fs.mkdirSync(d, { recursive: true });

    const videoStartMs = Date.now();
    const now = () => Date.now() - videoStartMs;
    const state = { caption: "", mobile: isMobile };
    const steps: StepRecord[] = [];
    const screenshots: string[] = [];
    let roleLabel = "";
    let account: Role | null = null;
    let failing: JourneyRecord["failingStep"] = null;

    await registerOverlayForEveryDocumentBeforeFirstNavigation(context, page, state);
    const pacer = new Pacer(`${id}|${project}`);
    installHumanActions(page);
    bindKeyboard(page);
    setActivePacer(pacer);

    const setCaption = async (text: string) => {
      state.caption = text;
      await page
        .evaluate((t) => (window as unknown as { __jrn?: { setCaption(t: string): void } }).__jrn?.setCaption(t), text)
        .catch(() => undefined);
    };

    const shot = async (n: number | string, text: string, failed: boolean) => {
      const nn = typeof n === "number" ? String(n).padStart(2, "0") : n;
      const file = path.join(shotDir, `${nn}-${slugify(text, 40)}${failed ? "-GAGAL" : ""}.png`);
      try {
        await page.waitForTimeout(250);
        await page.screenshot({ path: file, timeout: 10_000 });
        screenshots.push(file);
        return file;
      } catch {
        return null;
      }
    };

    const runStep = async <T>(n: number | string, label: string, text: string, fn: () => Promise<T>): Promise<T> => {
      const s: StepRecord = { n, text, startMs: now(), endMs: null, status: "running", screenshot: null };
      steps.push(s);
      return test.step(`${label}: ${text}`, async () => {
        await setCaption(`${id} · ${roleLabel || "?"} — ${label}: ${text}`);
        await pacer.stepLeadIn(page);
        try {
          const r = await fn();
          s.status = "passed";
          return r;
        } catch (e) {
          s.status = "failed";
          failing ??= { n, text, atMs: now() };
          throw e;
        } finally {
          const captionReadTimeLeft = STEP_CAPTION_MIN_ON_SCREEN_MS - (now() - s.startMs);
          if (s.status === "passed" && captionReadTimeLeft > 0) await page.waitForTimeout(captionReadTimeLeft).catch(() => undefined);
          s.endMs = now();
          s.screenshot = await shot(n, text, s.status === "failed");
          recordScreenBudget(id, project, n, await measureScreenBudget(page));
        }
      });
    };

    const settle = async (ms = 400) => {
      await page.waitForLoadState("networkidle", { timeout: NETWORK_IDLE_WAIT_CAP_MS }).catch(() => undefined);
      await page.waitForTimeout(ms);
    };

    const j: Journey = {
      id,
      project,
      isMobile,
      page,
      async login(role, opts) {
        account ??= role;
        roleLabel = opts?.as ?? ROLE_LABEL[role];
        const who = opts?.email ? `"Other email" ${opts.email}` : `"Sign in as…" → ${ROLE_LABEL[role]}`;
        await runStep("00", "masuk", `Buka beranda, ${who}`, async () => {
          const btn = page.getByRole("button", { name: "Sign in as…" });
          const alreadyOnSignInPageAfterSignOut = await btn.isVisible().catch(() => false);
          if (!alreadyOnSignInPageAfterSignOut) await page.goto("/");
          for (let attempt = 1; ; attempt++) {
            await expect(btn).toBeVisible({ timeout: 30_000 });
            await settle(300);
            if (opts?.email) await signInWithEmail(page, opts.email);
            else {
              await btn.click();
              await page
                .getByRole("group", { name: "Palemo Dev" })
                .getByRole("menuitem", { name: new RegExp(`^${ROLE_LABEL[role]}\\b`) })
                .click();
            }
            try {
              await expect(page.getByRole("heading", { name: /^(Sign in|Masuk)$/ })).toBeHidden({ timeout: 45_000 });
              break;
            } catch (e) {
              if (attempt >= MAX_SIGN_IN_ATTEMPTS_UNDER_LOAD) throw e;
              await page.goto("/");
              await settle(1_000);
              if (await page.getByRole("heading", { name: /^(Sign in|Masuk)$/ }).isHidden()) break;
            }
          }
          await expect(page.getByRole("main").getByRole("heading", { level: 1 }).first()).toBeVisible({ timeout: 20_000 });
          await settle(800);
          await pacer.readNewView(page);
        });
      },
      step: (n, text, fn) => runStep(n, `langkah ${n}`, text, fn),
      async nav(label) {
        await clickShellLink(page, anchored(label));
        await settle();
        await closeNavDrawer(page);
      },
      async account(item) {
        const opt = typeof item === "string" ? { name: item, exact: true } : { name: item };
        const root = await shellRootOf(page);
        await root.getByRole("button", { name: ACCOUNT_BUTTON }).click();
        await page.getByRole("menuitem", opt).click();
        await settle();
      },
      async reload() {
        await page.reload();
        await settle(600);
        await pacer.readNewView(page);
      },
      settle,
      uid: (label = "") => `JRN ${label ? label + " " : ""}${RUN_STAMP}`.replace(/\s+/g, " "),
    };

    try {
      await use(j);
    } finally {
      setActivePacer(null);
    }

    const status: JourneyRecord["status"] =
      testInfo.status === "skipped" ? "skipped" : testInfo.status === testInfo.expectedStatus ? "passed" : "failed";
    const err = testInfo.errors[0];
    const firstLine = err ? summarizeError(err.message ?? String(err.value ?? "")) : "";
    let message: string | null = null;
    if (status === "failed") {
      if (testInfo.status === "timedOut") message = `Timeout ${testInfo.timeout} ms`;
      else message = firstLine.trim() || "failed";
      if (!failing) {
        const last = steps[steps.length - 1];
        failing = { n: last ? last.n : "-", text: last ? `setelah: ${last.text}` : "sebelum langkah pertama", atMs: now() };
      }
    }
    if (status !== "skipped" && !page.isClosed()) {
      const reason = failing ? `langkah ${failing.n}: ${failing.text} — ${message}` : "";
      const bannerText = status === "passed" ? "BERHASIL ✓" : `GAGAL ✗\n${reason.slice(0, 220)}`;
      await page
        .evaluate(
          ([t, ok]) => (window as unknown as { __jrn?: { banner(t: string, ok: boolean): void } }).__jrn?.banner(t, ok),
          [bannerText, status === "passed"] as const,
        )
        .catch(() => undefined);
      await page.waitForTimeout(2_200).catch(() => undefined);
      await shot(99, status === "passed" ? "akhir-berhasil" : "akhir-gagal", false);
    }

    const video = page.video();
    await context.close().catch(() => undefined);
    let mp4: string | null = null;
    if (video && status !== "skipped") {
      try {
        const webm = await video.path();
        mp4 = path.join(DIRS.videos, `${id}-${slugify(rest)}-${size.width}.mp4`);
        execFileSync(
          FFMPEG,
          ["-y", "-loglevel", "error", "-i", webm, ...(ENCODER_THREADS_PER_POOL_WORKER ? ["-threads", ENCODER_THREADS_PER_POOL_WORKER] : []), "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
            "-pix_fmt", "yuv420p", "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2", "-movflags", "+faststart", "-an", mp4],
          { stdio: "pipe", timeout: 180_000 },
        );
        fs.rmSync(webm, { force: true });
      } catch (e) {
        console.warn(`[journey] MP4 conversion failed for ${id}: ${(e as Error).message}`);
        mp4 = null;
      }
    }

    const record: JourneyRecord = {
      id,
      title: rest,
      name: `${id} ${rest} (${project})`,
      file: testInfo.file,
      project,
      width: size.width,
      height: size.height,
      role: roleLabel,
      account,
      status,
      message,
      failingStep: status === "failed" ? failing : null,
      steps,
      mp4,
      screenshots,
      trace: null,
      startedAt: new Date(videoStartMs).toISOString(),
      durationMs: now(),
    };
    fs.writeFileSync(path.join(DIRS.records, `${id}-${project}.json`), JSON.stringify(record, null, 2));
  },
});

async function registerOverlayForEveryDocumentBeforeFirstNavigation(context: BrowserContext, page: Page, state: { caption: string; mobile: boolean }) {
  await context.exposeBinding("__jrnState", () => ({ ...state }));
  await context.addInitScript(overlayInit);
  void page;
}

async function signInWithEmail(page: Page, email: string) {
  const field = page.getByRole("textbox", { name: /^Email/ });
  if (!(await field.isVisible().catch(() => false))) await page.getByRole("button", { name: "Other email" }).click();
  await field.fill(email);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

export function either(a: Locator, b: Locator): Locator {
  return a.or(b).first();
}

export async function openActivity(page: Page, scope: Locator = page.getByRole("main")): Promise<Locator> {
  const button = scope.getByRole("button", { name: /^(Activity|Aktivitas)$/ }).first();
  const more = scope.getByRole("button", { name: /^(More|Lainnya)$/ }).first();
  await expect(button.or(more).first()).toBeVisible();
  if (await button.isVisible()) await button.click();
  else {
    await more.click();
    await page.getByRole("menuitem", { name: /^(Activity|Open activity|Aktivitas|Buka aktivitas)$/ }).click();
  }
  const sheet = page.getByRole("dialog", { name: /^(Activity|Aktivitas)$/ });
  await expect(sheet).toBeVisible();
  return sheet;
}

export async function closeActivity(page: Page): Promise<void> {
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: /^(Activity|Aktivitas)$/ })).toBeHidden();
}
