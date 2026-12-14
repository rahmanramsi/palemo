import { useLingui } from "@lingui/react";
import { useQueryClient } from "@tanstack/react-query";
import { createContext, use, useEffect, useState, type ReactNode } from "react";

import { updateMe } from "@/api/me-session";
import type { Me } from "@/api/generated/model/me";
import type { MeUpdate } from "@/api/generated/model/meUpdate";
import { problemMessage } from "@/api/problem-messages";
import { changeLocale, isLocale, type Locale } from "@/app/i18n";
import {
  applyThemeMode,
  applyTone,
  readThemeMode,
  readTone,
  storageKeys,
  subscribeSystemDark,
  writePreference,
  type ThemeMode,
  type Tone,
} from "@/app/preferences-storage";
import { meQueryOptions, useSession } from "@/app/session";
import { toast } from "@/components/ui/toast-manager";

interface Preferences {
  /** Per-user (`/me.theme`), changed with PATCH /me. Local cache only when signed out. */
  themeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => void;
  /** Tenant tone (`/me.tone`), read-only here: admins change it in Organization (PATCH /tenant). */
  tone: Tone;
  /** Per-user (`/me.locale`), changed with PATCH /me. Local cache only when signed out. */
  locale: Locale;
  /** `/me.locale_preference`: the explicit choice, or null = follow the browser language. */
  localePreference: Locale | null;
  /** null clears the explicit choice (the server resolves Accept-Language). */
  setLocale: (locale: Locale | null) => void;
}

const PreferencesContext = createContext<Preferences | null>(null);

const updateMeKey = ["updateMe", "preferences"] as const;

/**
 * Applies locale, theme and tone. `/me` is the source of truth (coordinator decision W2): once it
 * loads it overwrites the localStorage cache that public/theme-init.js uses for the first paint.
 * Changes apply immediately (optimistic `/me` cache update) and are saved with PATCH /me.
 */
export function PreferencesProvider({ children }: { children: ReactNode }) {
  const { i18n } = useLingui();
  const queryClient = useQueryClient();
  const { me } = useSession();
  // Used only while signed out (login page) or in the dev preview; theme-init.js applied it already.
  const [localMode, setLocalMode] = useState<ThemeMode>(readThemeMode);
  const themeMode = me?.theme ?? localMode;
  const [cachedTone] = useState<Tone>(readTone);
  const tone = me?.tone ?? cachedTone;
  const locale: Locale = isLocale(i18n.locale) ? i18n.locale : "en";
  const serverLocale = me?.locale;
  const serverTone = me?.tone;

  // Theme: apply, cache for the next first paint, and follow the OS while in "system" mode.
  useEffect(() => {
    applyThemeMode(themeMode);
    writePreference(storageKeys.themeMode, themeMode);
    if (themeMode !== "system") return;
    return subscribeSystemDark(() => applyThemeMode("system"));
  }, [themeMode]);

  // Tenant tone from /me.
  useEffect(() => {
    if (!serverTone) return;
    applyTone(serverTone);
    writePreference(storageKeys.tone, serverTone);
  }, [serverTone]);

  // Server locale wins over the cached/browser locale used before /me loaded.
  useEffect(() => {
    if (serverLocale && serverLocale !== locale) void changeLocale(serverLocale);
  }, [serverLocale, locale]);

  // Built on the mutation cache directly (not useMutation): same defaults (retry, 401 handling in
  // query-client.ts) and key, without MutationObserver in the entry chunk (size budget).
  const save = (data: MeUpdate) =>
    void queryClient
      .getMutationCache()
      .build(queryClient, {
        mutationKey: updateMeKey,
        mutationFn: (variables: MeUpdate) => updateMe(variables),
        onMutate: async (variables: MeUpdate) => {
          await queryClient.cancelQueries({ queryKey: meQueryOptions.queryKey });
          const previous = queryClient.getQueryData<Me>(meQueryOptions.queryKey);
          if (previous) {
            const { locale: nextLocale, ...rest } = variables;
            queryClient.setQueryData<Me>(meQueryOptions.queryKey, {
              ...previous,
              ...rest,
              // locale null = follow the browser: the resolved locale arrives with the response.
              ...(nextLocale === undefined
                ? {}
                : { locale: nextLocale ?? previous.locale, locale_preference: nextLocale }),
            });
          }
          return { previous };
        },
        onError: (error, _variables, context) => {
          if (context?.previous)
            queryClient.setQueryData(meQueryOptions.queryKey, context.previous);
          toast.add({ type: "error", title: i18n._(problemMessage(error)) });
        },
        onSuccess: (next: Me) => {
          // A later change still in flight keeps its optimistic value.
          if (queryClient.isMutating({ mutationKey: updateMeKey }) <= 1) {
            queryClient.setQueryData(meQueryOptions.queryKey, next);
          }
        },
      })
      .execute(data)
      .catch(() => {
        // Handled in onError (rollback + toast).
      });

  const value: Preferences = {
    themeMode,
    setThemeMode: (mode) => {
      if (me) save({ theme: mode });
      else setLocalMode(mode);
    },
    tone,
    locale,
    localePreference: me ? me.locale_preference : locale,
    setLocale: (next) => {
      if (me) save({ locale: next });
      else if (next) void changeLocale(next);
    },
  };

  return <PreferencesContext value={value}>{children}</PreferencesContext>;
}

export function usePreferences(): Preferences {
  const value = use(PreferencesContext);
  if (!value) throw new Error("usePreferences must be used inside <PreferencesProvider>");
  return value;
}
