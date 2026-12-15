import { i18n, type Messages } from "@lingui/core";

import { readPreference, storageKeys, writePreference } from "@/app/preferences-storage";

export const locales = ["en", "id"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "en";

export const localeNames: Record<Locale, string> = {
  en: "English",
  id: "Bahasa Indonesia",
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (locales as readonly string[]).includes(value);
}

const catalogLoaders: Record<Locale, () => Promise<{ messages: Messages }>> = {
  en: () => import("@/locales/en/messages.po"),
  id: () => import("@/locales/id/messages.po"),
};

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

export async function changeLocale(locale: Locale): Promise<void> {
  await activateLocale(locale);
  writePreference(storageKeys.locale, locale);
}

export { i18n };
