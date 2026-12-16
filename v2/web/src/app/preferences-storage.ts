export const themeModes = ["light", "dark", "system"] as const;
export type ThemeMode = (typeof themeModes)[number];

export const tones = [
  "forest",
  "ocean",
  "indigo",
  "terracotta",
  "slate",
  "gradient_aurora",
  "gradient_ocean",
  "gradient_sunset",
] as const;
export type Tone = (typeof tones)[number];
export const defaultTone: Tone = "forest";

export const storageKeys = {
  themeMode: "palemo-theme-mode",
  tone: "palemo-tone",
  locale: "palemo-locale",
  workspaceTabs: "palemo-workspace-tabs",
  bootNav: "palemo-boot-nav",
  bootSwitcher: "palemo-boot-switcher",
} as const;

export function readPreference(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writePreference(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {}
}

export function isThemeMode(value: unknown): value is ThemeMode {
  return typeof value === "string" && (themeModes as readonly string[]).includes(value);
}

export function isTone(value: unknown): value is Tone {
  return typeof value === "string" && (tones as readonly string[]).includes(value);
}

export function readThemeMode(): ThemeMode {
  const value = readPreference(storageKeys.themeMode);
  return isThemeMode(value) ? value : "system";
}

export function readTone(): Tone {
  const value = readPreference(storageKeys.tone);
  return isTone(value) ? value : defaultTone;
}

const darkQuery = () => window.matchMedia("(prefers-color-scheme: dark)");

export function systemPrefersDark(): boolean {
  return darkQuery().matches;
}

export function subscribeSystemDark(onChange: () => void): () => void {
  const query = darkQuery();
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

export function applyThemeMode(mode: ThemeMode): void {
  const root = document.documentElement;
  const dark = mode === "dark" || (mode === "system" && systemPrefersDark());
  root.classList.toggle("dark", dark);
  const color = getComputedStyle(root).getPropertyValue("--theme-color").trim();
  if (color) document.querySelector('meta[name="theme-color"]')?.setAttribute("content", color);
}

export function applyTone(tone: Tone): void {
  document.documentElement.dataset["tone"] = tone;
}

export function readWorkspaceTabs(): boolean {
  return readPreference(storageKeys.workspaceTabs) !== "off";
}

export function applyWorkspaceTabs(on: boolean): void {
  if (on) document.documentElement.dataset["workspaceTabs"] = "on";
  else delete document.documentElement.dataset["workspaceTabs"];
}
