// Audit log retention (Tenant.audit_retention_days, 30–3650 days) on /org/settings (admin, shown with
// `manage_tenant`; the API decides): summary with "Edit" (IA-24), then PATCH /tenant
// {audit_retention_days} with If-Match from its version, sending only this field. A shorter period
// asks first because older entries are deleted (IA-11). 412 → FormErrorAlert "load latest".
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { Suspense, useId, useState } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import { isApiError, isPreconditionRequiredError } from "@/api/client";
import { reportError } from "@/app/error-reporter";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { toast } from "@/components/ui/toast-manager";
import {
  SettingsSection,
  SettingsSummary,
  SettingsSummarySkeleton,
} from "@/features/org/components/settings-section";
import { useUpdateTenantAuditRetention } from "@/features/org/mutations";
import { useTenant } from "@/features/org/queries";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { NumberInput } from "@/shared/forms/number-input";
import { FormActions } from "@/shared/forms/form-actions";
import { FieldErrorMessage } from "@/shared/forms/field-error-message";
import { RequiredMark, RequiredNote } from "@/shared/forms/required";
import { DiscardChangesGuard, useDiscardOnCancel } from "@/shared/overlays/discard-guard";
import { useFormat } from "@/shared/lib/format";
import { useMountAfterFirstOpen } from "@/shared/overlays/use-overlay-param";
import { namedFieldErrorText } from "@/shared/forms/form-field";

const MIN_DAYS = 30;
const MAX_DAYS = 3650;
const FIELD = "audit_retention_days";

/** Whole days in range, or null (the message explains the rule). */
function parseDays(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d{1,4}$/u.test(trimmed)) return null;
  const days = Number(trimmed);
  return days >= MIN_DAYS && days <= MAX_DAYS ? days : null;
}

const ConfirmDialog = lazyWithRetry(() => import("@/shared/overlays/confirm-dialog"));

export function AuditRetentionSection() {
  const { t } = useLingui();
  const tenantQuery = useTenant();
  const [editing, setEditing] = useState(false);
  const days = tenantQuery.data?.audit_retention_days;
  return (
    <SettingsSection
      id="org-audit-retention-heading"
      heading={t`Audit log retention`}
      editing={editing}
      onEdit={days === undefined ? undefined : () => setEditing(true)}
      summary={
        days === undefined ? (
          <SettingsSummarySkeleton />
        ) : (
          <SettingsSummary>
            <dt className="text-muted-foreground">{t`Retention period`}</dt>
            <dd className="font-numeric font-medium tabular-nums">
              <Plural value={days} one="# day" other="# days" />
            </dd>
          </SettingsSummary>
        )
      }
    >
      <AuditRetentionForm onDone={() => setEditing(false)} />
    </SettingsSection>
  );
}

function AuditRetentionForm({ onDone }: { onDone: () => void }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const format = useFormat();
  // Locale-grouped limits (W-11): "30 to 3,650 days" / "30 sampai 3.650 hari".
  const minDays = format.number(MIN_DAYS);
  const maxDays = format.number(MAX_DAYS);
  const id = useId();
  const tenantQuery = useTenant();
  const update = useUpdateTenantAuditRetention();
  // Local text; undefined = follow the saved value (only a changed value is ever sent).
  const [text, setText] = useState<string | undefined>(undefined);
  const [showInvalid, setShowInvalid] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const confirmMounted = useMountAfterFirstOpen(confirming);

  const saved = tenantQuery.data?.audit_retention_days;
  const value = text ?? (saved === undefined ? "" : String(saved));
  const days = parseDays(value);
  const dirty = text !== undefined && days !== saved;
  const { onCancel, cancel } = useDiscardOnCancel(dirty, () => {
    update.reset();
    setShowInvalid(false);
    setText(undefined);
    onDone();
  });

  const serverError = isApiError(update.error)
    ? update.error.errors.find((e) => e.field === FIELD)
    : undefined;
  const otherFieldErrors = isApiError(update.error)
    ? update.error.errors.filter((e) => e.field !== FIELD)
    : [];
  const message =
    showInvalid && days === null
      ? t`Enter a whole number of days from ${minDays} to ${maxDays}`
      : serverError
        ? namedFieldErrorText(i18n, serverError)
        : undefined;
  const errorId = message ? `${id}-error` : undefined;

  const save = () => {
    if (update.isPending || !tenantQuery.data || days === null) return;
    update.save(tenantQuery.data, days).then(
      (tenant) => {
        setConfirming(false);
        setText(undefined);
        const n = tenant.audit_retention_days;
        toast.add({ type: "success", title: t`Audit log retention set to ${n} days` });
        onDone();
      },
      (error: unknown) => {
        setConfirming(false);
        if (isPreconditionRequiredError(error)) reportError(error);
      },
    );
  };
  // Save is never disabled (IA-23): invalid input shows the error, an unchanged value closes the
  // form, a shorter period asks first (entries older than it are deleted for good).
  const submit = () => {
    if (update.isPending || !tenantQuery.data) return;
    if (days === null) {
      setShowInvalid(true);
      return;
    }
    if (!dirty) {
      onDone();
      return;
    }
    if (saved !== undefined && days < saved) setConfirming(true);
    else save();
  };

  if (tenantQuery.isPending)
    return (
      <div className="grid max-w-md gap-2">
        <SkeletonBlock className="h-4 w-24" />
        <SkeletonBlock className="h-9 rounded-lg pointer-coarse:h-11" />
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
      className="grid max-w-md gap-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <RequiredNote />
      <FormErrorAlert
        error={update.error ?? undefined}
        title={t`Retention period couldn’t be saved`}
        unmappedFieldErrors={otherFieldErrors}
        onLoadLatest={() => {
          update.reset();
          void tenantQuery.refetch();
        }}
      />
      <Field data-invalid={message ? true : undefined}>
        <FieldLabel htmlFor={id} className="gap-1">
          {t`Retention period`}
          <RequiredMark />
        </FieldLabel>
        <FieldDescription id={`${id}-description`}>
          <Trans>
            {minDays} to {maxDays} days
          </Trans>
        </FieldDescription>
        <NumberInput
          id={id}
          name={FIELD}
          required
          integer
          value={value}
          suffix={t`days`}
          aria-invalid={message ? true : undefined}
          aria-describedby={[`${id}-description`, errorId].filter(Boolean).join(" ")}
          onValueChange={(next) => {
            update.reset();
            setShowInvalid(false);
            setText(next);
          }}
          onBlur={() => setShowInvalid(true)}
        />
        {message ? <FieldErrorMessage id={errorId} messages={[message]} /> : null}
      </Field>
      <FormActions>
        <Button type="button" variant="outline" onClick={onCancel}>
          {t`Cancel`}
        </Button>
        <Button type="submit" aria-disabled={update.isPending || undefined}>
          {update.isPending ? t`Saving…` : t`Save retention period`}
        </Button>
      </FormActions>
      <DiscardChangesGuard dirty={dirty} allowSamePath cancel={cancel} />
      {confirmMounted && days !== null ? (
        <Suspense fallback={null}>
          <ConfirmDialog
            open={confirming}
            onOpenChange={setConfirming}
            title={t`Delete audit events older than ${days} days?`}
            description={t`This can’t be undone.`}
            confirmLabel={t`Delete older events`}
            destructive
            pending={update.isPending}
            onConfirm={save}
          />
        </Suspense>
      ) : null}
    </form>
  );
}
