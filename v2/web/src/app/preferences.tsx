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
  applyWorkspaceTabs,
  readThemeMode,
  readTone,
  readWorkspaceTabs,
  storageKeys,
  subscribeSystemDark,
  writePreference,
  type ThemeMode,
  type Tone,
} from "@/app/preferences-storage";
import { meQueryOptions, useSession } from "@/app/session";
import { toast } from "@/components/ui/toast-manager";

interface Preferences {
  themeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => void;
  tone: Tone;
  locale: Locale;
  localePreference: Locale | null;
  setLocale: (locale: Locale | null) => void;
  workspaceTabs: boolean;
  setWorkspaceTabs: (on: boolean) => void;
}

const PreferencesContext = createContext<Preferences | null>(null);

const updateMeKey = ["updateMe", "preferences"] as const;

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const { i18n } = useLingui();
  const queryClient = useQueryClient();
  const { me } = useSession();
  const [signedOutThemeMode, setSignedOutThemeMode] = useState<ThemeMode>(readThemeMode);
  const themeMode = me?.theme ?? signedOutThemeMode;
  const [cachedTone] = useState<Tone>(readTone);
  const tone = me?.tone ?? cachedTone;
  const locale: Locale = isLocale(i18n.locale) ? i18n.locale : "en";
  const [cachedWorkspaceTabs] = useState<boolean>(readWorkspaceTabs);
  const workspaceTabs = me ? me.workspace_tabs : cachedWorkspaceTabs;
  const serverLocale = me?.locale;
  const serverTone = me?.tone;

  useEffect(() => {
    applyThemeMode(themeMode);
    writePreference(storageKeys.themeMode, themeMode);
    if (themeMode !== "system") return;
    return subscribeSystemDark(() => applyThemeMode("system"));
  }, [themeMode]);

  useEffect(() => {
    applyWorkspaceTabs(workspaceTabs);
    writePreference(storageKeys.workspaceTabs, workspaceTabs ? "on" : "off");
  }, [workspaceTabs]);

  useEffect(() => {
    if (!serverTone) return;
    applyTone(serverTone);
    writePreference(storageKeys.tone, serverTone);
  }, [serverTone]);

  useEffect(() => {
    if (serverLocale && serverLocale !== locale) void changeLocale(serverLocale);
  }, [serverLocale, locale]);

  const [serverLocaleShownOnce, setServerLocaleShownOnce] = useState(false);
  const serverLocaleActive = serverLocale !== undefined && serverLocale === locale;
  if (serverLocaleActive && !serverLocaleShownOnce) setServerLocaleShownOnce(true);
  const holdFirstPaintForServerLocale =
    !serverLocaleShownOnce && serverLocale !== undefined && !serverLocaleActive;

  const saveWithoutMutationObserver = (data: MeUpdate) =>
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
          const noLaterChangeInFlight = queryClient.isMutating({ mutationKey: updateMeKey }) <= 1;
          if (noLaterChangeInFlight) {
            queryClient.setQueryData(meQueryOptions.queryKey, next);
          }
        },
      })
      .execute(data)
      .catch(() => {});

  const value: Preferences = {
    themeMode,
    setThemeMode: (mode) => {
      if (me) saveWithoutMutationObserver({ theme: mode });
      else setSignedOutThemeMode(mode);
    },
    tone,
    locale,
    localePreference: me ? me.locale_preference : locale,
    setLocale: (next) => {
      if (me) saveWithoutMutationObserver({ locale: next });
      else if (next) void changeLocale(next);
    },
    workspaceTabs,
    setWorkspaceTabs: (on) => {
      if (me) saveWithoutMutationObserver({ workspace_tabs: on });
    },
  };

  return (
    <PreferencesContext value={value}>
      {holdFirstPaintForServerLocale ? null : children}
    </PreferencesContext>
  );
}

export function usePreferences(): Preferences {
  const value = use(PreferencesContext);
  if (!value) throw new Error("usePreferences must be used inside <PreferencesProvider>");
  return value;
}
