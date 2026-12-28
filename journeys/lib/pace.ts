import type { Keyboard, Locator, Page } from "@playwright/test";

export type PaceMode = "human" | "fast";

export const PACE_MODE: PaceMode = process.env.JOURNEY_PACE === "fast" ? "fast" : "human";
export const isHumanPace = PACE_MODE === "human";

const HUMAN = {
  glideMs: [380, 720] as const,
  glideFrameMs: 16,
  hoverBeforeClickMs: [260, 360] as const,
  afterPlainClickMs: [220, 420] as const,
  readNewViewMs: [1000, 1500] as const,
  glanceMenuMs: [420, 650] as const,
  shortTextKeyMs: [60, 140] as const,
  longTextKeyMs: [14, 34] as const,
  longTextThreshold: 80,
  stepLeadInMs: [1200, 1600] as const,
  smoothScrollSettleCapMs: 1500,
  navigationWatchMs: 180,
};

type Range = readonly [number, number];

function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export class Pacer {
  private readonly random: () => number;
  private readonly pointer = new WeakMap<Page, { x: number; y: number }>();

  constructor(seedText: string) {
    this.random = mulberry32(hashSeed(seedText));
  }

  between([lo, hi]: Range): number {
    return Math.round(lo + (hi - lo) * this.random());
  }

  async pause(page: Page, range: Range): Promise<void> {
    if (!isHumanPace) return;
    await page.waitForTimeout(this.between(range)).catch(() => undefined);
  }

  stepLeadIn(page: Page) {
    return this.pause(page, HUMAN.stepLeadInMs);
  }

  readNewView(page: Page) {
    return this.pause(page, HUMAN.readNewViewMs);
  }

  async approach(target: Locator, timeout: number): Promise<void> {
    if (!isHumanPace) return;
    const page = target.page();
    try {
      await target.waitFor({ state: "visible", timeout });
      await this.scrollSmoothlyIntoView(target);
      const box = await target.boundingBox({ timeout: 2_000 });
      if (!box) return;
      const to = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      await this.glide(page, to);
      await this.pause(page, HUMAN.hoverBeforeClickMs);
    } catch {
      return;
    }
  }

  private async glide(page: Page, to: { x: number; y: number }): Promise<void> {
    const from = this.pointer.get(page) ?? this.restingPoint(page);
    const distance = Math.hypot(to.x - from.x, to.y - from.y);
    const [lo, hi] = HUMAN.glideMs;
    const duration = Math.min(hi, lo + distance * 0.35) + this.between([0, 80]);
    const frames = Math.max(8, Math.round(duration / HUMAN.glideFrameMs));
    const bend = (this.random() - 0.5) * Math.min(120, distance * 0.25);
    const nx = distance ? -(to.y - from.y) / distance : 0;
    const ny = distance ? (to.x - from.x) / distance : 0;
    for (let i = 1; i <= frames; i++) {
      const t = easeInOutCubic(i / frames);
      const arc = Math.sin(Math.PI * t) * bend;
      const x = from.x + (to.x - from.x) * t + nx * arc;
      const y = from.y + (to.y - from.y) * t + ny * arc;
      await page.mouse.move(x, y);
      await page.waitForTimeout(duration / frames);
    }
    this.pointer.set(page, to);
  }

  private restingPoint(page: Page) {
    const vp = page.viewportSize() ?? { width: 1280, height: 800 };
    return { x: vp.width * 0.55, y: vp.height * 0.6 };
  }

  forgetPointer(page: Page) {
    this.pointer.delete(page);
  }

  private async scrollSmoothlyIntoView(target: Locator): Promise<void> {
    const outside = await target
      .evaluate((el) => {
        const r = el.getBoundingClientRect();
        const vh = window.innerHeight || document.documentElement.clientHeight;
        const vw = window.innerWidth || document.documentElement.clientWidth;
        const hidden = r.bottom > vh - 24 || r.top < 0 || r.right > vw || r.left < 0;
        if (hidden) el.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
        return hidden;
      })
      .catch(() => false);
    if (!outside) return;
    const page = target.page();
    const started = Date.now();
    let last = Number.NaN;
    while (Date.now() - started < HUMAN.smoothScrollSettleCapMs) {
      await page.waitForTimeout(90);
      const top = await target.evaluate((el) => el.getBoundingClientRect().top).catch(() => Number.NaN);
      if (top === last) break;
      last = top;
    }
  }

  async typeLikeAPerson(page: Page, text: string, typeOne: (ch: string) => Promise<void>): Promise<void> {
    const range = text.length > HUMAN.longTextThreshold ? HUMAN.longTextKeyMs : HUMAN.shortTextKeyMs;
    for (const ch of text) {
      await typeOne(ch);
      await page.waitForTimeout(this.between(range));
    }
  }

  async afterClick(page: Page, before: ViewFingerprint): Promise<void> {
    if (!isHumanPace) return;
    await page.waitForTimeout(HUMAN.navigationWatchMs).catch(() => undefined);
    const after = await fingerprint(page);
    if (after.url !== before.url || after.dialogs > before.dialogs) {
      await page.waitForLoadState("networkidle", { timeout: 6_000 }).catch(() => undefined);
      await this.readNewView(page);
    } else if (after.menus > before.menus) {
      await this.pause(page, HUMAN.glanceMenuMs);
    } else {
      await this.pause(page, HUMAN.afterPlainClickMs);
    }
  }
}

export type ViewFingerprint = { url: string; dialogs: number; menus: number };

export async function fingerprint(page: Page): Promise<ViewFingerprint> {
  if (page.isClosed()) return { url: "", dialogs: 0, menus: 0 };
  const counts = await page
    .evaluate(() => ({
      dialogs: document.querySelectorAll('[role="dialog"],[role="alertdialog"],dialog[open]').length,
      menus: document.querySelectorAll('[role="menu"],[role="listbox"],[role="grid"][data-calendar]').length,
    }))
    .catch(() => ({ dialogs: 0, menus: 0 }));
  return { url: page.url(), ...counts };
}

let activePacer: Pacer | null = null;

export function setActivePacer(p: Pacer | null) {
  activePacer = p;
}

type AnyFn = (...args: never[]) => Promise<unknown>;
type ActionOptions = { timeout?: number; force?: boolean; trial?: boolean } | undefined;

const ACTION_TIMEOUT_FOR_APPROACH_MS = 15_000;
const POINTER_ACTIONS = ["click", "dblclick", "tap", "check", "uncheck", "setChecked", "hover", "selectOption"] as const;
const OPTION_ARG_INDEX: Record<(typeof POINTER_ACTIONS)[number], number> = {
  click: 0,
  dblclick: 0,
  tap: 0,
  check: 0,
  uncheck: 0,
  setChecked: 1,
  hover: 0,
  selectOption: 1,
};

function withHumanPressDelay(args: unknown[], idx: number, pacer: Pacer): unknown[] {
  const copy = [...args];
  const opts = (copy[idx] ?? {}) as { delay?: number };
  if (opts.delay === undefined) copy[idx] = { ...opts, delay: pacer.between([70, 120]) };
  return copy;
}

let installed = false;

export function installHumanActions(page: Page): void {
  if (installed) return;
  installed = true;
  const locatorProto = Object.getPrototypeOf(page.locator("html")) as Record<string, AnyFn>;
  const keyboardProto = Object.getPrototypeOf(page.keyboard) as Record<string, AnyFn>;

  for (const name of POINTER_ACTIONS) {
    const original = locatorProto[name]!;
    locatorProto[name] = async function (this: Locator, ...args: unknown[]) {
      const pacer = activePacer;
      const opts = args[OPTION_ARG_INDEX[name]] as ActionOptions;
      if (!pacer || !isHumanPace || opts?.trial) return original.apply(this, args as never[]);
      const page = this.page();
      await pacer.approach(this, Math.min(opts?.timeout ?? ACTION_TIMEOUT_FOR_APPROACH_MS, ACTION_TIMEOUT_FOR_APPROACH_MS));
      const before = await fingerprint(page);
      const idx = OPTION_ARG_INDEX[name];
      const withPress = name === "click" ? withHumanPressDelay(args, idx, pacer) : args;
      const result = await original.apply(this, withPress as never[]);
      if (name !== "hover") await pacer.afterClick(page, before);
      return result;
    } as AnyFn;
  }

  const originalClick = locatorProto.click!;
  const originalFill = locatorProto.fill!;
  locatorProto.fill = async function (this: Locator, value: string, options?: { timeout?: number; force?: boolean }) {
    const pacer = activePacer;
    if (!pacer || !isHumanPace || value === "") return originalFill.call(this, value as never, options as never);
    const page = this.page();
    const typable = await this.evaluate((el) => {
      if (el instanceof HTMLTextAreaElement) return true;
      if (el instanceof HTMLInputElement)
        return ["text", "search", "email", "url", "tel", "password", "number", ""].includes(el.type);
      return (el as HTMLElement).isContentEditable;
    }, undefined, { timeout: options?.timeout ?? ACTION_TIMEOUT_FOR_APPROACH_MS }).catch(() => false);
    if (!typable) return originalFill.call(this, value as never, options as never);
    await pacer.approach(this, options?.timeout ?? ACTION_TIMEOUT_FOR_APPROACH_MS);
    await originalClick.call(this, options as never);
    await originalFill.call(this, "" as never, options as never);
    await pacer.typeLikeAPerson(page, value, (ch) => originalKeyboardType.call(page.keyboard, ch as never) as Promise<void>);
    const settled = await this.inputValue({ timeout: 2_000 }).catch(() => null);
    if (settled !== null && settled !== value) await originalFill.call(this, value as never, options as never);
    await pacer.pause(page, [200, 380]);
  } as AnyFn;

  const originalPressSequentially = locatorProto.pressSequentially!;
  locatorProto.pressSequentially = async function (this: Locator, text: string, options?: { delay?: number; timeout?: number }) {
    const pacer = activePacer;
    if (!pacer || !isHumanPace || options?.delay !== undefined) return originalPressSequentially.call(this, text as never, options as never);
    const page = this.page();
    await pacer.approach(this, options?.timeout ?? ACTION_TIMEOUT_FOR_APPROACH_MS);
    await originalClick.call(this, options as never);
    await pacer.typeLikeAPerson(page, text, (ch) => originalKeyboardType.call(page.keyboard, ch as never) as Promise<void>);
  } as AnyFn;

  const originalKeyboardType = keyboardProto.type!;
  keyboardProto.type = async function (this: Keyboard, text: string, options?: { delay?: number }) {
    const pacer = activePacer;
    const page = pageOfKeyboard.get(this);
    if (!pacer || !isHumanPace || !page || options?.delay !== undefined) return originalKeyboardType.call(this, text as never, options as never);
    await pacer.typeLikeAPerson(page, text, (ch) => originalKeyboardType.call(this, ch as never) as Promise<void>);
  } as AnyFn;
}

const pageOfKeyboard = new WeakMap<Keyboard, Page>();

export function bindKeyboard(page: Page) {
  pageOfKeyboard.set(page.keyboard, page);
}
