import { i18n, type Messages } from "@lingui/core";

import { readPreference, storageKeys, writePreference } from "@/app/preferences-storage";

export const locales = ["en", "id"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "en";

/** Endonyms: shown untranslated so people can find their own language. */
export const localeNames: Record<Locale, string> = {
  en: "English",
  id: "Bahasa Indonesia",
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (locales as readonly string[]).includes(value);
}

// Catalogs are .po files compiled on import by @lingui/vite-plugin; each locale is its own chunk.
const catalogLoaders: Record<Locale, () => Promise<{ messages: Messages }>> = {
  en: () => import("@/locales/en/messages.po"),
  id: () => import("@/locales/id/messages.po"),
};

/**
 * Initial locale before `/me` is known (W10: server preference → Accept-Language → English).
 * The cached last server value stands in until `/me` loads (PreferencesProvider then applies
 * `/me.locale`); the browser language list stands in for Accept-Language.
 */
export function detectInitialLocale(): Locale {
  const cached = readPreference(storageKeys.locale);
  if (isLocale(cached)) return cached;
  for (const tag of navigator.languages) {
    const base = tag.toLowerCase().split("-")[0];
    if (isLocale(base)) return base;
  }
  return defaultLocale;
}

export async function activateLocale(locale: Locale): Promise<void> {
  const { messages } = await catalogLoaders[locale]();
  i18n.loadAndActivate({ locale, messages });
  document.documentElement.lang = locale;
}

/**
 * Activate a locale and cache it for the next first paint. Persisting it on the server
 * (PATCH /me) is done by PreferencesProvider; `/me.locale` is the source of truth.
 */
export async function changeLocale(locale: Locale): Promise<void> {
  await activateLocale(locale);
  writePreference(storageKeys.locale, locale);
}

export { i18n };
