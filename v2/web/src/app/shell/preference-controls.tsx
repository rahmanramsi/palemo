// Language and theme menus for the sign-in and onboarding screens (lazy chunk via lazy-menus.tsx).
// Signed-in users change both on /settings (IA-34).
import { useLingui } from "@lingui/react";
import { useLingui as useLinguiMacro } from "@lingui/react/macro";
import { LanguagesIcon } from "lucide-react";

import { isLocale, localeNames, locales } from "@/app/i18n";
import { usePreferences } from "@/app/preferences";
import { isThemeMode, themeModes } from "@/app/preferences-storage";
import { themeIcons, themeLabels } from "@/app/shell/preference-labels";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/** Language menu (sign-in screens). */
export function LanguageMenu() {
  const { t } = useLinguiMacro();
  const { locale, setLocale } = usePreferences();
  const language = localeNames[locale];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon" />}
        aria-label={t`Language: ${language}`}
      >
        <LanguagesIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto min-w-44">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t`Language`}</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={locale}
            onValueChange={(value) => {
              if (isLocale(value)) setLocale(value);
            }}
          >
            {locales.map((code) => (
              <DropdownMenuRadioItem key={code} value={code} lang={code}>
                {localeNames[code]}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Theme menu (sign-in screens). */
export function ThemeMenu() {
  const { i18n } = useLingui();
  const { t } = useLinguiMacro();
  const { themeMode, setThemeMode } = usePreferences();
  const Icon = themeIcons[themeMode];
  const current = i18n._(themeLabels[themeMode]);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon" />}
        aria-label={t`Theme: ${current}`}
      >
        <Icon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto min-w-40">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t`Theme`}</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={themeMode}
            onValueChange={(value) => {
              if (isThemeMode(value)) setThemeMode(value);
            }}
          >
            {themeModes.map((mode) => {
              const ItemIcon = themeIcons[mode];
              return (
                <DropdownMenuRadioItem key={mode} value={mode}>
                  <ItemIcon aria-hidden="true" />
                  {i18n._(themeLabels[mode])}
                </DropdownMenuRadioItem>
              );
            })}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
