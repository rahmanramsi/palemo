// Integration status card (GET /platform/ecopa): non-secret settings and whether each secret is
// set (`has_*`). Secret values never reach the browser.
import { msg } from "@lingui/core/macro";
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { CheckIcon, MinusIcon, PowerIcon, PowerOffIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { EcopaIntegration } from "@/api/generated/model/ecopaIntegration";
import { LoadingStatus, SkeletonBlock, SkeletonText } from "@/shared/async/skeletons";
import {
  codeLabel,
  registrationLabels,
  registrationMessageLabels,
  registrationTones,
} from "@/features/ecopa/labels";
import { CopyButton } from "@/shared/display/copy-button";
import { StatusBadge } from "@/shared/display/status-badge";

// Columns = SettingsSummary's (14rem label column, gap-x-6), so the Status and API token cards put
// their values on one vertical line (IA-28, F-r7-028).
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid min-h-9 gap-1 py-2 sm:grid-cols-[14rem_minmax(0,1fr)] sm:items-center sm:gap-x-6">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-sm">{children}</dd>
    </div>
  );
}

function Value({ value, copyLabel }: { value: string | null; copyLabel?: string }) {
  const { t } = useLingui();
  if (value === null) return <span className="text-muted-foreground">{t`Not set`}</span>;
  return (
    <span className="flex min-w-0 items-center gap-1">
      <span className="[overflow-wrap:anywhere]">{value}</span>
      {copyLabel ? <CopyButton value={value} label={copyLabel} className="shrink-0" /> : null}
    </span>
  );
}

export function SecretFlag({ set }: { set: boolean }) {
  const { t } = useLingui();
  return set ? (
    <StatusBadge tone="on_track" icon={CheckIcon}>{t`Set`}</StatusBadge>
  ) : (
    <StatusBadge tone="neutral" icon={MinusIcon}>{t`Not set`}</StatusBadge>
  );
}

/** Same rows as IntegrationStatus (12), so nothing shifts when the data arrives. */
export function IntegrationStatusSkeleton() {
  return (
    <div>
      <div className="divide-y" aria-hidden="true">
        {Array.from({ length: 12 }, (_, i) => (
          <div
            key={i}
            className="grid min-h-9 gap-1 py-2 sm:grid-cols-[14rem_minmax(0,1fr)] sm:items-center sm:gap-x-6"
          >
            <SkeletonText width="8rem" className="text-sm" />
            <SkeletonBlock className="h-6 w-28" />
          </div>
        ))}
      </div>
      <LoadingStatus />
    </div>
  );
}

/**
 * The registration message as its stable code (`registration_message_code`), translated; the free
 * text `registration_message` is for operators and logs and is never shown. Unknown (newer) codes
 * get a generic label; null shows nothing.
 */
function RegistrationMessage({ code }: { code: string }) {
  const { i18n } = useLinguiRuntime();
  return <>{i18n._(codeLabel(registrationMessageLabels, code, msg`Registration updated`))}</>;
}

export function IntegrationStatus({ integration }: { integration: EcopaIntegration }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const on = integration.integration_status === "on";
  const reg = integration.registration_status;
  return (
    <dl className="divide-y">
      <Row label={t`Integration`}>
        {on ? (
          <StatusBadge tone="on_track" icon={PowerIcon}>{t`On`}</StatusBadge>
        ) : (
          <StatusBadge tone="neutral" icon={PowerOffIcon}>{t`Off`}</StatusBadge>
        )}
      </Row>
      <Row label={t`Registration`}>
        <span className="grid gap-1">
          <StatusBadge tone={registrationTones[reg]}>{i18n._(registrationLabels[reg])}</StatusBadge>
          {integration.registration_message_code ? (
            <span className="text-muted-foreground [overflow-wrap:anywhere]">
              <RegistrationMessage code={integration.registration_message_code} />
            </span>
          ) : null}
        </span>
      </Row>
      <Row label={t`App name`}>
        <Value value={integration.app_name} />
      </Row>
      <Row label={t`App slug`}>
        <Value value={integration.app_slug} />
      </Row>
      <Row label={t`Palemo address`}>
        <Value value={integration.base_url} />
      </Row>
      <Row label={t`Ecopa address`}>
        <Value value={integration.ecopa_url} />
      </Row>
      <Row label={t`Webhook URL`}>
        <Value value={integration.webhook_url} copyLabel={t`Copy webhook URL`} />
      </Row>
      <Row label={t`Redirect URI`}>
        <Value value={integration.redirect_uri} copyLabel={t`Copy redirect URI`} />
      </Row>
      <Row label={t`Integration key`}>
        <SecretFlag set={integration.has_key_integration} />
      </Row>
      <Row label={t`Registration verification secret`}>
        <SecretFlag set={integration.has_registration_verification_secret} />
      </Row>
      <Row label={t`Client ID`}>
        <SecretFlag set={integration.has_client_id} />
      </Row>
      <Row label={t`Client secret`}>
        <SecretFlag set={integration.has_client_secret} />
      </Row>
    </dl>
  );
}
