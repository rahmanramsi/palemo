// UI preferences cached in localStorage for the first paint (K-UX5). Only non-sensitive values;
// unknown values are ignored. Keys and allowlists are mirrored in public/theme-init.js.

export const themeModes = ["light", "dark", "system"] as const;
export type ThemeMode = (typeof themeModes)[number];

// Tone presets (K-UX3). The tone is a tenant setting; the cache only avoids a flash on load.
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
  /** Role and nav item counts of the last session, for the boot skeleton (theme-init.js). */
  bootNav: "palemo-boot-nav",
  /** "1" when the last /division visit showed the division switcher (boot skeleton). */
  bootSwitcher: "palemo-boot-switcher",
} as const;

export function readPreference(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null; // storage disabled (private mode, policy)
  }
}

export function writePreference(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Preference is still applied for this page; it just won't survive a reload.
  }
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

/** Applies the resolved mode to <html> and the browser chrome colour (theme-color). */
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
