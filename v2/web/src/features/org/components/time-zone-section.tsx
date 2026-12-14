// Organization time zone (Tenant.timezone) on /org/settings (admin, `manage_tenant`): summary with
// "Edit" (IA-24), then GET /tenant + PATCH /tenant {timezone} with If-Match from its version, sending
// only this field. The zone drives "today", due filters, weeks and risk on the server, so saving asks
// first (IA-11) and every cached query is refetched afterwards.
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { Trans, useLingui } from "@lingui/react/macro";
import { Suspense, useId, useState } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import { isApiError, isPreconditionRequiredError } from "@/api/client";
import { reportError } from "@/app/error-reporter";
import { Button } from "@/components/ui/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { toast } from "@/components/ui/toast-manager";
import {
  SettingsSection,
  SettingsSummary,
  SettingsSummarySkeleton,
} from "@/features/org/components/settings-section";
import { useUpdateTenantTimeZone } from "@/features/org/mutations";
import { useTenant } from "@/features/org/queries";
import { timeZoneOptions, type TimeZoneOption } from "@/features/org/time-zones";
import { ErrorState } from "@/shared/async/error-state";
import { FieldErrorMessage } from "@/shared/forms/field-error-message";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { FormActions } from "@/shared/forms/form-actions";
import { RequiredMark, RequiredNote } from "@/shared/forms/required";
import { DiscardChangesGuard, useDiscardOnCancel } from "@/shared/overlays/discard-guard";
import { useIsMobile } from "@/shared/overlays/use-media-query";
import { useMountAfterFirstOpen } from "@/shared/overlays/use-overlay-param";
import { ComboboxDrawer } from "@/shared/pickers/combobox-drawer";
import { OptionLabel } from "@/shared/pickers/option-label";
import { namedFieldErrorText } from "@/shared/forms/form-field";

const ConfirmDialog = lazyWithRetry(() => import("@/shared/overlays/confirm-dialog"));

/** Local name as the value, IANA id as secondary text (W-1, W-22: no stacked middle dots). */
function useZoneLabel() {
  const { i18n } = useLinguiRuntime();
  return (zone: string) => {
    const hint = timeZoneOptions(zone).find((o) => o.id === zone)?.hint;
    if (!hint) return zone;
    return (
      <>
        {i18n._(hint)}
        <span className="block text-sm font-normal text-muted-foreground">{zone}</span>
      </>
    );
  };
}

export function TimeZoneSection() {
  const { t } = useLingui();
  const tenantQuery = useTenant();
  const zoneLabel = useZoneLabel();
  const [editing, setEditing] = useState(false);
  const zone = tenantQuery.data?.timezone;
  return (
    <SettingsSection
      id="org-timezone-heading"
      heading={t`Time zone`}
      editing={editing}
      onEdit={zone ? () => setEditing(true) : undefined}
      summary={
        zone ? (
          <SettingsSummary>
            <dt className="text-muted-foreground">{t`Organization time zone`}</dt>
            <dd className="font-medium [overflow-wrap:anywhere]">{zoneLabel(zone)}</dd>
          </SettingsSummary>
        ) : (
          <SettingsSummarySkeleton />
        )
      }
    >
      <TimeZoneForm onDone={() => setEditing(false)} />
    </SettingsSection>
  );
}

function TimeZoneForm({ onDone }: { onDone: () => void }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const id = useId();
  const tenantQuery = useTenant();
  const update = useUpdateTenantTimeZone();
  // Local choice; undefined = follow the saved zone (only a changed zone is ever sent).
  const [choice, setChoice] = useState<string | undefined>(undefined);
  const [confirming, setConfirming] = useState(false);
  const confirmMounted = useMountAfterFirstOpen(confirming);

  const saved = tenantQuery.data?.timezone;
  const selected = choice ?? saved;
  const dirty = choice !== undefined && choice !== saved;
  const { onCancel, cancel } = useDiscardOnCancel(dirty, () => {
    update.reset();
    setChoice(undefined);
    onDone();
  });
  const options = timeZoneOptions(saved);
  // Same order as the list and the summary: local name first, IANA id after (search matches both).
  const label = (o: TimeZoneOption) => (o.hint ? `${i18n._(o.hint)} (${o.id})` : o.id);
  // The readable name in confirmations and toasts ("WITA (UTC+8), Central Indonesia"), the IANA id
  // only when the zone has no local name (F-r7-024).
  const readableZone = (zone: string) => {
    const hint = timeZoneOptions(zone).find((o) => o.id === zone)?.hint;
    return hint ? i18n._(hint) : zone;
  };
  const choiceName = choice ? readableZone(choice) : "";
  const selectedOption = options.find((o) => o.id === selected) ?? null;
  const drawer = useIsMobile();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerSearch, setDrawerSearch] = useState("");
  const pick = (o: TimeZoneOption | null) => {
    if (!o) return;
    update.reset();
    setChoice(o.id);
  };
  const common = {
    itemToStringLabel: label,
    itemToStringValue: (o: TimeZoneOption) => o.id,
    isItemEqualToValue: (a: TimeZoneOption, b: TimeZoneOption) => a.id === b.id,
  };

  const fieldError = isApiError(update.error)
    ? update.error.errors.find((e) => e.field === "timezone")
    : undefined;
  const otherFieldErrors = isApiError(update.error)
    ? update.error.errors.filter((e) => e.field !== "timezone")
    : [];
  const errorId = fieldError ? `${id}-error` : undefined;
  const describedBy = [`${id}-description`, errorId].filter(Boolean).join(" ");
  // Local name first, IANA id muted on its own line; neither is truncated (F-6, F-r6-055).
  const list = (
    <>
      {/* Inline (Drawer) lists have no popup to mark them empty: hide the slot when it has no text. */}
      <ComboboxEmpty className={drawer ? "flex empty:hidden" : undefined}>
        {t`No matching time zone`}
      </ComboboxEmpty>
      <ComboboxList>
        {(o: TimeZoneOption) => (
          <ComboboxItem key={o.id} value={o}>
            <OptionLabel
              label={o.hint ? i18n._(o.hint) : o.id}
              detail={o.hint ? o.id : undefined}
            />
            {o.id === saved ? <span className="sr-only">{t`(current)`}</span> : null}
          </ComboboxItem>
        )}
      </ComboboxList>
    </>
  );

  // Save is never disabled (IA-23): an unchanged zone just closes the form; a change asks first.
  const submit = () => {
    if (update.isPending) return;
    if (!dirty) {
      onDone();
      return;
    }
    setConfirming(true);
  };
  const save = () => {
    if (!dirty || !choice || update.isPending || !tenantQuery.data) return;
    update.save(tenantQuery.data, choice).then(
      (tenant) => {
        setConfirming(false);
        setChoice(undefined);
        const zoneName = readableZone(tenant.timezone);
        toast.add({ type: "success", title: t`Time zone changed to ${zoneName}` });
        onDone();
      },
      (error: unknown) => {
        setConfirming(false);
        if (isPreconditionRequiredError(error)) reportError(error);
      },
    );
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
        title={t`Time zone couldn’t be saved`}
        unmappedFieldErrors={otherFieldErrors}
        onLoadLatest={() => {
          update.reset();
          void tenantQuery.refetch();
        }}
      />
      <Field data-invalid={fieldError ? true : undefined}>
        <FieldLabel htmlFor={id} className="gap-1">
          {t`Organization time zone`}
          <RequiredMark />
        </FieldLabel>
        <FieldDescription id={`${id}-description`}>
          <Trans>For example “Makassar” or “WITA”</Trans>
        </FieldDescription>
        {drawer ? (
          // Phones: the shared titled bottom Drawer, like every long combobox (F-14).
          <ComboboxDrawer<TimeZoneOption>
            id={id}
            name="timezone"
            value={selectedOption}
            display={selectedOption ? label(selectedOption) : ""}
            onValueChange={pick}
            search={drawerSearch}
            onSearchChange={setDrawerSearch}
            open={drawerOpen}
            onOpenChange={setDrawerOpen}
            items={options}
            {...common}
            clientFilter
            limit={100}
            list={list}
            searchPlaceholder={t`Search time zones`}
            fallbackTitle={t`Organization time zone`}
            triggerLabel={t`Show time zones`}
            disabled={false}
            placeholder=""
            maxLength={100}
            onBlur={undefined}
            aria-describedby={describedBy}
            aria-invalid={fieldError ? true : undefined}
            aria-required
          />
        ) : (
          <Combobox
            items={options}
            value={selectedOption}
            onValueChange={pick}
            {...common}
            limit={100}
          >
            <ComboboxInput
              id={id}
              name="timezone"
              required
              aria-invalid={fieldError ? true : undefined}
              aria-describedby={describedBy}
              autoComplete="off"
              triggerLabel={t`Show time zones`}
              className="w-full"
            />
            <ComboboxContent>{list}</ComboboxContent>
          </Combobox>
        )}
        {fieldError ? (
          <FieldErrorMessage id={errorId} messages={[namedFieldErrorText(i18n, fieldError)]} />
        ) : null}
      </Field>
      <FormActions>
        <Button type="button" variant="outline" onClick={onCancel}>
          {t`Cancel`}
        </Button>
        <Button type="submit" aria-disabled={update.isPending || undefined}>
          {update.isPending ? t`Saving…` : t`Save time zone`}
        </Button>
      </FormActions>
      <DiscardChangesGuard dirty={dirty} allowSamePath cancel={cancel} />
      {confirmMounted && choice ? (
        <Suspense fallback={null}>
          <ConfirmDialog
            open={confirming}
            onOpenChange={setConfirming}
            title={t`Change the time zone to ${choiceName}?`}
            // One sentence of consequence that says it can be undone (W-28, IA-11, F-r7-024).
            description={t`The current date, due dates, weekly views and risk follow the new zone for everyone until it’s changed back.`}
            // The form's own submit verb (W-15, F-r7-052: no "Change" button next to "Edit").
            confirmLabel={t`Save time zone`}
            pending={update.isPending}
            onConfirm={save}
          />
        </Suspense>
      ) : null}
    </form>
  );
}
