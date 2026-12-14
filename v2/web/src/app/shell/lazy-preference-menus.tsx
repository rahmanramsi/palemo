// Language and theme menus for pages outside the app shell (sign-in, onboarding). Kept apart from
// lazy-menus.tsx (in the initial bundle for the top bar's account menu) so their icons and labels
// load only with those pages. Same-size placeholder button until the menu chunk has loaded.
import { useLingui } from "@lingui/react";
import { useLingui as useLinguiMacro } from "@lingui/react/macro";
import { LanguagesIcon } from "lucide-react";
import { Suspense } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import { localeNames } from "@/app/i18n";
import { usePreferences } from "@/app/preferences";
import { themeIcons, themeLabels } from "@/app/shell/preference-labels";
import { Button } from "@/components/ui/button";

const LanguageMenuImpl = lazyWithRetry(() =>
  import("@/app/shell/preference-controls").then((m) => ({ default: m.LanguageMenu })),
);
const ThemeMenuImpl = lazyWithRetry(() =>
  import("@/app/shell/preference-controls").then((m) => ({ default: m.ThemeMenu })),
);

export function LanguageMenu() {
  const { t } = useLinguiMacro();
  const { locale } = usePreferences();
  const language = localeNames[locale];
  const placeholder = (
    <Button variant="ghost" size="icon" aria-label={t`Language: ${language}`}>
      <LanguagesIcon />
    </Button>
  );
  return (
    <Suspense fallback={placeholder}>
      <LanguageMenuImpl />
    </Suspense>
  );
}

export function ThemeMenu() {
  const { i18n } = useLingui();
  const { t } = useLinguiMacro();
  const { themeMode } = usePreferences();
  const Icon = themeIcons[themeMode];
  const current = i18n._(themeLabels[themeMode]);
  const placeholder = (
    <Button variant="ghost" size="icon" aria-label={t`Theme: ${current}`}>
      <Icon />
    </Button>
  );
  return (
    <Suspense fallback={placeholder}>
      <ThemeMenuImpl />
    </Suspense>
  );
}
