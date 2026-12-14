// Tenant tone (K-UX3, admin) on /org/settings: summary with "Edit" (IA-24), then PATCH /tenant {tone}
// with If-Match from its version. After saving, /me is invalidated so the shell re-themes for everyone
// in this browser (other users on next /me).
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useState } from "react";

import { isPreconditionRequiredError } from "@/api/client";
import type { Tone } from "@/api/generated/model/tone";
import { reportError } from "@/app/error-reporter";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast-manager";
import {
  SettingsSection,
  SettingsSummary,
  SettingsSummarySkeleton,
} from "@/features/org/components/settings-section";
import { toneLabels, toneOptions } from "@/features/org/labels";
import { useUpdateTenantTone } from "@/features/org/mutations";
import { useTenant } from "@/features/org/queries";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { FormActions } from "@/shared/forms/form-actions";
import { DiscardChangesGuard, useDiscardOnCancel } from "@/shared/overlays/discard-guard";
import { cn } from "@/shared/lib/utils";

function ToneSwatch({ tone }: { tone: Tone }) {
  // The swatch adopts the preset's own tokens through data-tone (no raw colors here).
  return (
    <span
      data-tone={tone}
      aria-hidden="true"
      className="size-8 shrink-0 rounded-full bg-primary ring-1 ring-foreground/10 [background-image:var(--brand-gradient)]"
    />
  );
}

export function AppearanceSection() {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const tenantQuery = useTenant();
  const [editing, setEditing] = useState(false);
  const tone = tenantQuery.data?.tone;
  return (
    <SettingsSection
      id="org-appearance-heading"
      heading={t`Appearance`}
      editing={editing}
      onEdit={tone ? () => setEditing(true) : undefined}
      summary={
        tone ? (
          <SettingsSummary>
            <dt className="self-center text-muted-foreground">{t`Color theme`}</dt>
            <dd className="flex items-center gap-3 font-medium">
              <ToneSwatch tone={tone} />
              {i18n._(toneLabels[tone])}
            </dd>
          </SettingsSummary>
        ) : (
          <SettingsSummarySkeleton />
        )
      }
    >
      <AppearanceForm onDone={() => setEditing(false)} />
    </SettingsSection>
  );
}

function AppearanceForm({ onDone }: { onDone: () => void }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const tenantQuery = useTenant();
  const update = useUpdateTenantTone();
  // Local choice; undefined = follow the saved tone.
  const [choice, setChoice] = useState<Tone | undefined>(undefined);

  const saved = tenantQuery.data?.tone;
  const selected = choice ?? saved;
  const dirty = choice !== undefined && choice !== saved;
  const { onCancel, cancel } = useDiscardOnCancel(dirty, () => {
    update.reset();
    setChoice(undefined);
    onDone();
  });

  const save = () => {
    if (update.isPending || !tenantQuery.data) return;
    // Save is never disabled (IA-23); an unchanged tone just closes the form (no no-op PATCH).
    if (!dirty || !choice) {
      onDone();
      return;
    }
    update.save(tenantQuery.data, choice).then(
      (tenant) => {
        setChoice(undefined);
        const label = i18n._(toneLabels[tenant.tone]);
        toast.add({ type: "success", title: t`Color theme changed to ${label}` });
        onDone();
      },
      (error: unknown) => {
        if (isPreconditionRequiredError(error)) reportError(error);
      },
    );
  };

  if (tenantQuery.isPending)
    return (
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {toneOptions.map((tone) => (
          <SkeletonBlock key={tone} className="h-14 rounded-xl" />
        ))}
        <LoadingStatus />
      </div>
    );
  if (tenantQuery.error)
    return (
      <ErrorState
        title={t`Settings couldn’t be loaded`}
        error={tenantQuery.error}
        onRetry={() => void tenantQuery.refetch()}
      />
    );

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <FormErrorAlert
        error={update.error ?? undefined}
        title={t`Appearance couldn’t be saved`}
        onLoadLatest={() => {
          update.reset();
          void tenantQuery.refetch();
        }}
      />
      {/* A visible legend names the swatch group in edit mode, like the other sections (F-r8-026). */}
      <fieldset className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <legend className="mb-2 text-sm font-medium">{t`Color theme`}</legend>
        {toneOptions.map((tone) => (
          <label
            key={tone}
            className={cn(
              "flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border bg-card px-3 py-2 text-sm",
              "has-checked:border-primary has-checked:ring-2 has-checked:ring-primary/30",
              "has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring",
            )}
          >
            <input
              type="radio"
              name="tone"
              value={tone}
              checked={selected === tone}
              onChange={() => {
                update.reset();
                setChoice(tone);
              }}
              className="sr-only"
            />
            <ToneSwatch tone={tone} />
            <span className="font-medium">{i18n._(toneLabels[tone])}</span>
            {saved === tone ? (
              <span className="ms-auto text-xs text-muted-foreground">{t`Current`}</span>
            ) : null}
          </label>
        ))}
      </fieldset>
      <FormActions>
        <Button type="button" variant="outline" onClick={onCancel}>
          {t`Cancel`}
        </Button>
        <Button type="submit" aria-disabled={update.isPending || undefined}>
          {update.isPending ? t`Saving…` : t`Save color theme`}
        </Button>
      </FormActions>
      <DiscardChangesGuard dirty={dirty} allowSamePath cancel={cancel} />
    </form>
  );
}
