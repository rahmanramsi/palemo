import { msg } from "@lingui/core/macro";
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";

import type { EcopaIntegration } from "@/api/generated/model/ecopaIntegration";
import { LoadingStatus, SkeletonText } from "@/shared/async/skeletons";
import {
  codeLabel,
  registrationLabels,
  registrationMessageLabels,
  registrationTones,
} from "@/features/ecopa/labels";
import { CopyButton } from "@/shared/display/copy-button";
import { StatusBadge } from "@/shared/display/status-badge";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid min-h-11 gap-x-4 py-2 sm:grid-cols-[min(15rem,40%)_minmax(0,1fr)] sm:items-center">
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
  return (
    <span className={set ? undefined : "text-muted-foreground"}>{set ? t`Set` : t`Not set`}</span>
  );
}

export function IntegrationStatusSkeleton() {
  return (
    <div>
      <div className="divide-y" aria-hidden="true">
        {Array.from({ length: 12 }, (_, i) => (
          <div
            key={i}
            className="grid min-h-11 gap-x-4 py-2 sm:grid-cols-[min(15rem,40%)_minmax(0,1fr)] sm:items-center"
          >
            <SkeletonText width="8rem" className="text-sm" />
            <SkeletonText width="7rem" className="text-sm" />
          </div>
        ))}
      </div>
      <LoadingStatus />
    </div>
  );
}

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
      <Row label={t`Integration`}>{on ? t`On` : t`Off`}</Row>
      <Row label={t`Registration`}>
        <span className="grid gap-1">
          {reg === "active" ? (
            <span>{i18n._(registrationLabels[reg])}</span>
          ) : (
            <StatusBadge tone={registrationTones[reg]}>
              {i18n._(registrationLabels[reg])}
            </StatusBadge>
          )}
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
