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
import { PageFrame } from "@/shared/components/page-frame";
import {
  SettingsCard,
  SettingsRow,
  settingsRowClass,
  SettingsSections,
} from "@/shared/components/settings-frame";
import { SelectControl } from "@/shared/forms/select-field";
import { safeExternalUrl } from "@/shared/lib/safe-url";

const browserLocale = "browser";

function ProfileSection() {
  const { t } = useLingui();
  const user = useUserSummary();
  const { me } = useSession();
  const profileUrl =
    me?.identity_provider === "ecopa" ? safeExternalUrl(me.ecopa_profile_url) : undefined;
  const none = <span className="text-muted-foreground">{t`None`}</span>;
  return (
    <SettingsCard id="settings-profile-heading" heading={t`Profile`}>
      <dl className="text-sm">
        <SettingsRow label={t`Name`}>
          <span className="font-medium">{user.name}</span>
        </SettingsRow>
        <SettingsRow label={t`Email`}>{user.email ?? none}</SettingsRow>
        <SettingsRow label={t`Role`}>{user.roleText ?? none}</SettingsRow>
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
    <div className={settingsRowClass}>
      <Label htmlFor={id} className="shrink-0 font-normal text-muted-foreground">
        {label}
      </Label>
      <SelectControl
        id={id}
        value={value}
        options={options}
        className="w-52 max-w-full min-w-0"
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
    <PageFrame title={t`My settings`} width="form">
      <SettingsSections>
        <ProfileSection />
        <SettingsCard id="settings-preferences-heading" heading={t`Preferences`}>
          <div>
            <PreferenceSelect
              label={t`Language`}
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
              options={themeModes.map((mode) => ({
                value: mode,
                label: i18n._(themeLabels[mode]),
              }))}
              onChange={(value) => {
                if (isThemeMode(value)) setThemeMode(value);
              }}
            />
          </div>
        </SettingsCard>
      </SettingsSections>
    </PageFrame>
  );
}
