// Personal settings (IA-8, IA-34): only this user's profile link and browser preferences. The
// organization's settings live on /org/settings (admin). Language and theme are single selects
// that apply at once (IA-22) and are stored per browser (preferences.tsx).
import { msg } from "@lingui/core/macro";
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { ExternalLinkIcon } from "lucide-react";
import { useId } from "react";

import { isLocale, localeNames, locales } from "@/app/i18n";
import { usePreferences } from "@/app/preferences";
import { isThemeMode, themeModes } from "@/app/preferences-storage";
import { useSession } from "@/app/session";
import { themeLabels } from "@/app/shell/preference-labels";
import { useUserSummary } from "@/app/shell/user-summary";
import { buttonVariants } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/shared/components/page";
import {
  SettingsCard,
  SettingsPage as SettingsFrame,
  SettingsSections,
} from "@/shared/components/settings-frame";
import { SelectControl } from "@/shared/forms/select-field";
import { safeExternalUrl } from "@/shared/lib/safe-url";

const title = msg`My settings`;
const browserLocale = "browser";

function ProfileSection() {
  const { t } = useLingui();
  const user = useUserSummary();
  const { me } = useSession();
  // Only an Ecopa-authenticated session has an Ecopa profile to edit (F-r4-038): dev sign-ins and
  // accounts not linked to Ecopa don't get the link.
  const profileUrl =
    me?.identity_provider === "ecopa" ? safeExternalUrl(me.ecopa_profile_url) : undefined;
  const none = <span className="text-muted-foreground">{t`None`}</span>;
  return (
    <SettingsCard id="settings-profile-heading" heading={t`Profile`}>
      <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[10rem_minmax(0,1fr)]">
        <dt className="text-muted-foreground">{t`Name`}</dt>
        <dd className="font-medium [overflow-wrap:anywhere]">{user.name}</dd>
        <dt className="text-muted-foreground">{t`Email`}</dt>
        <dd className="[overflow-wrap:anywhere]">{user.email ?? none}</dd>
        <dt className="text-muted-foreground">{t`Role`}</dt>
        <dd>{user.roleText ?? none}</dd>
      </dl>
      {user.signedIn && profileUrl ? (
        <a
          href={profileUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonVariants({ variant: "outline", className: "w-fit" })}
        >
          <ExternalLinkIcon aria-hidden="true" data-icon="inline-start" />
          {t`Edit profile in Ecopa`}
          <span className="sr-only">{t`(opens in a new tab)`}</span>
        </a>
      ) : null}
    </SettingsCard>
  );
}

function PreferenceSelect<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="grid max-w-xs gap-2">
      <Label htmlFor={id}>{label}</Label>
      <SelectControl
        id={id}
        value={value}
        options={options}
        onValueChange={(next) => {
          if (next) onChange(next);
        }}
      />
    </div>
  );
}

export function SettingsPage() {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const { localePreference, setLocale, themeMode, setThemeMode } = usePreferences();
  return (
    <SettingsFrame>
      <PageHeader title={title} />
      <SettingsSections>
        <ProfileSection />
        <SettingsCard id="settings-preferences-heading" heading={t`Preferences`}>
          <PreferenceSelect
            label={t`Language`}
            // "browser" = no explicit choice (`/me.locale_preference` null): the server follows
            // Accept-Language.
            value={localePreference ?? browserLocale}
            options={[
              { value: browserLocale, label: t`Browser language` },
              ...locales.map((code) => ({ value: code, label: localeNames[code] })),
            ]}
            onChange={(value) => {
              if (value === browserLocale) setLocale(null);
              else if (isLocale(value)) setLocale(value);
            }}
          />
          <PreferenceSelect
            label={t`Theme`}
            value={themeMode}
            options={themeModes.map((mode) => ({ value: mode, label: i18n._(themeLabels[mode]) }))}
            onChange={(value) => {
              if (isThemeMode(value)) setThemeMode(value);
            }}
          />
        </SettingsCard>
      </SettingsSections>
    </SettingsFrame>
  );
}
