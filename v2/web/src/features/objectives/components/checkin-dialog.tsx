// The ONE check-in dialog (contract-web.md §B2; responsive dialog, UX §8.2), used by Objective
// detail (`?kpi=<id>&checkin=new`), KPI detail (`?checkin=new|edit` + `period`) and My work
// (`?kpi=<id>&checkin=new`, "Fill all (n)": `?checkin=all`, owner C). Always lazy:
//   const CheckinDialog = lazyWithRetry(() => import("@/features/objectives/components/checkin-dialog"));
// The dialog loads GET /kpis/{kpiId} itself (periods, unit, permissions.can_checkin,
// due_period_start), writes through src/features/objectives/checkins.ts (POST upsert with
// Idempotency-Key; PATCH/DELETE with If-Match = the check-in version, 412 → "Load latest version"
// keeps the input) and invalidates with invalidateAfterCheckin(). Callers only control open/close
// and, in sequence mode, the next KPI.
import { useLingui } from "@lingui/react/macro";
import { useForm, useStore } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import { Trash2Icon } from "lucide-react";
import { useState } from "react";
import { z } from "zod";

import { isConflictError } from "@/api/client";
import { useGetKpi } from "@/api/generated/endpoints/kpis/kpis";
import type { Kpi } from "@/api/generated/model/kpi";
import type { KpiCheckin } from "@/api/generated/model/kpiCheckin";
import type { KpiPeriodValue } from "@/api/generated/model/kpiPeriodValue";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast-manager";
import {
  useDeleteCheckin,
  useUpdateCheckin,
  useUpsertCheckin,
} from "@/features/objectives/checkins";
import { KpiValue } from "@/features/objectives/components/kpi-cells";
import { usePeriodText } from "@/features/objectives/kpi-list-queries";
import { fetchLatestKpi } from "@/features/objectives/queries";
import { decimalText } from "@/features/objectives/schemas";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { ApiForm } from "@/shared/forms/api-form";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { FormField } from "@/shared/forms/form-field";
import { LengthCounter } from "@/shared/forms/length-counter";
import { decimalToText, NumberInput, parseDecimal } from "@/shared/forms/number-input";
import { SelectControl } from "@/shared/forms/select-field";
import { SubmitButton } from "@/shared/forms/submit-button";
import { apiFormOptions, useApiFormErrors } from "@/shared/forms/use-api-form-errors";
import { useFormat } from "@/shared/lib/format";
import { todayInZone } from "@/shared/lib/org-date";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";
import { OverlayBody, OverlayFooter } from "@/shared/overlays/overlay-layout";
import { ResponsiveDialog } from "@/shared/overlays/responsive-dialog";
import { useOpening } from "@/shared/overlays/use-opening";

/** Contract `KpiCheckinUpsert.note` maxLength. */
const NOTE_MAX = 1000;

export interface CheckinDialogProps {
  open: boolean;
  /** Close (Esc, X, Cancel, after save outside sequence mode). Callers remove the URL params. */
  onClose: (options?: { force?: boolean }) => void;
  /** The KPI; undefined while the caller is still resolving it (dialog shows its skeleton). */
  kpiId: string | undefined;
  /**
   * Period to add/edit (`KpiPeriod.start`, YYYY-MM-DD). Default: `due_period_start`, else
   * `current_period.start`, else the last period that is not in the future.
   */
  periodStart?: string | undefined;
  /** `edit`: the period's existing check-in (PATCH/DELETE with If-Match). Default `new` (upsert). */
  mode?: "new" | "edit";
  /** After a successful save or delete (`checkin` null after delete). */
  onSaved?: (result: { kpiId: string; checkin: KpiCheckin | null }) => void;
  /**
   * "Fill all (n)" (My work): shows "‹position› of ‹total›" and a Skip action; after save the
   * dialog stays open and the caller passes the next `kpiId`.
   */
  sequence?: { position: number; total: number; onSkip: () => void } | undefined;
}

type Close = CheckinDialogProps["onClose"];

/** Periods that have started (the API rejects future ones: 422 `period_start` `out_of_range`). */
function openPeriods(kpi: Kpi, today: string): KpiPeriodValue[] {
  return (kpi.periods ?? []).filter((p) => p.period.start <= today);
}

function initialPeriod(kpi: Kpi, periods: KpiPeriodValue[], wanted: string | undefined) {
  const has = (start: string | null | undefined) =>
    start ? periods.some((p) => p.period.start === start) : false;
  if (has(wanted)) return wanted as string;
  if (has(kpi.due_period_start)) return kpi.due_period_start as string;
  if (has(kpi.current_period?.start)) return kpi.current_period?.start as string;
  return periods.at(-1)?.period.start ?? "";
}

function CheckinForm({
  kpi,
  wantedPeriod,
  mode,
  onClose,
  onDirty,
  onSaved,
  sequence,
}: {
  kpi: Kpi;
  wantedPeriod: string | undefined;
  mode: "new" | "edit";
  onClose: Close;
  onDirty: (dirty: boolean) => void;
  onSaved: CheckinDialogProps["onSaved"];
  sequence: CheckinDialogProps["sequence"];
}) {
  const { t } = useLingui();
  const deleteTitle = (period: string) => t`Delete the check-in for ${period}?`;
  const format = useFormat();
  const { locale } = format;
  const periodText = usePeriodText();
  const queryClient = useQueryClient();
  const errors = useApiFormErrors();
  const target = { id: kpi.id, objective_id: kpi.objective_id, division_id: kpi.division_id };
  const upsert = useUpsertCheckin(target);
  const update = useUpdateCheckin(target);
  const del = useDeleteCheckin(target);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<unknown>(undefined);

  const periods = openPeriods(kpi, todayInZone(format.timeZone));
  const startPeriod = initialPeriod(kpi, periods, wantedPeriod);
  const periodOf = (start: string) => periods.find((p) => p.period.start === start);
  const startCheckin = periodOf(startPeriod)?.checkin ?? null;
  // Edit mode needs an existing check-in; when it is gone (deleted elsewhere) the save is a new one.
  const editing = mode === "edit" && startCheckin !== null;

  const form = useForm({
    ...apiFormOptions,
    defaultValues: {
      period_start: startPeriod,
      value: startCheckin ? decimalToText(locale, startCheckin.value) : "",
      note: startCheckin?.note ?? "",
    },
    validators: {
      onChange: z.object({
        period_start: z.string().min(1),
        value: decimalText(locale),
        note: z.string().max(NOTE_MAX),
      }),
    },
    onSubmitInvalid: errors.focusFirstInvalid,
    onSubmit: async ({ value }) => {
      errors.clear();
      const number = parseDecimal(locale, value.value) ?? 0;
      const note = value.note.trim() === "" ? null : value.note.trim();
      // Always the latest record's check-in (its version for If-Match after "Load latest").
      const existing = periodOf(value.period_start)?.checkin ?? null;
      try {
        const checkin =
          editing && existing
            ? await update(existing, { value: number, note })
            : await upsert({
                kpiId: kpi.id,
                period_start: value.period_start,
                value: number,
                note,
              });
        const label = periodText(checkin.period.label, true);
        toast.add({ type: "success", title: t`Check-in for ${label} saved` });
        onSaved?.({ kpiId: kpi.id, checkin });
        if (!sequence) onClose({ force: true });
      } catch (e) {
        errors.handleError(form, e);
      }
    },
    listeners: {
      ...apiFormOptions.listeners,
      onChange: (props) => {
        apiFormOptions.listeners.onChange(props);
        onDirty(props.formApi.state.isDirty);
      },
    },
  });

  const selected = useStore(form.store, (s) => s.values.period_start);
  const selectedCheckin = periodOf(selected)?.checkin ?? null;
  const loadLatest = () => {
    errors.clear();
    setDeleteError(undefined);
    void fetchLatestKpi(queryClient, kpi.id);
  };

  if (periods.length === 0) {
    return (
      <>
        <OverlayBody>
          <p className="text-sm text-muted-foreground">{t`No period has started yet.`}</p>
        </OverlayBody>
        <OverlayFooter>
          <Button type="button" variant="outline" onClick={() => onClose()}>
            {t`Close`}
          </Button>
        </OverlayFooter>
      </>
    );
  }

  const periodLabel = (p: KpiPeriodValue) => periodText(p.period.label, true);
  const unit = kpi.unit.trim();

  return (
    <ApiForm form={form} formRef={errors.formRef} className="contents">
      <OverlayBody>
        <FormErrorAlert
          error={errors.error}
          unmappedFieldErrors={errors.unmappedFieldErrors}
          onLoadLatest={loadLatest}
        />
        {editing ? (
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <dt className="text-muted-foreground">{t`Period`}</dt>
            <dd className="text-right">{periodLabel(periodOf(selected) ?? periods[0]!)}</dd>
          </dl>
        ) : (
          <form.Field
            name="period_start"
            listeners={{
              // Choosing a period that already has a value shows that value (saving replaces it),
              // unless a value was typed already.
              onChange: ({ value }) => {
                if (form.getFieldMeta("value")?.isDirty) return;
                const existing = periodOf(value)?.checkin ?? null;
                form.setFieldValue("value", existing ? decimalToText(locale, existing.value) : "", {
                  dontUpdateMeta: true,
                });
                form.setFieldValue("note", existing?.note ?? "", { dontUpdateMeta: true });
              },
            }}
          >
            {(field) => (
              <FormField
                choice
                required
                field={field}
                label={t`Period`}
                description={
                  selectedCheckin ? (
                    <span>
                      {t`Replaces`} <KpiValue kpi={kpi} value={selectedCheckin.value} />
                    </span>
                  ) : undefined
                }
              >
                {(control) => (
                  <SelectControl
                    {...control}
                    value={field.state.value}
                    options={periods.map((p) => ({ value: p.period.start, label: periodLabel(p) }))}
                    onValueChange={(next) => {
                      if (next) field.handleChange(next);
                    }}
                    onBlur={field.handleBlur}
                  />
                )}
              </FormField>
            )}
          </form.Field>
        )}
        <form.Field name="value">
          {(field) => (
            <FormField
              field={field}
              required
              label={t`Value`}
              description={unit === "%" ? t`In percent points` : undefined}
            >
              {(control) => (
                <NumberInput
                  {...control}
                  allowNegative
                  enterKeyHint="next"
                  suffix={unit || undefined}
                  value={field.state.value}
                  onValueChange={field.handleChange}
                  onBlur={field.handleBlur}
                />
              )}
            </FormField>
          )}
        </form.Field>
        <form.Field name="note">
          {(field) => (
            <FormField
              field={field}
              label={t`Note`}
              description={<LengthCounter field={field} max={NOTE_MAX} />}
            >
              {(control) => (
                <Textarea
                  {...control}
                  size="sm"
                  maxLength={NOTE_MAX}
                  placeholder={t`Obstacles or context`}
                  value={field.state.value}
                  onChange={(e) => field.handleChange(e.target.value)}
                  onBlur={field.handleBlur}
                />
              )}
            </FormField>
          )}
        </form.Field>
      </OverlayBody>
      <OverlayFooter>
        {editing && selectedCheckin ? (
          <Button
            type="button"
            variant="ghost"
            className="text-destructive sm:me-auto"
            onClick={() => {
              setDeleteError(undefined);
              setConfirmDelete(true);
            }}
          >
            <Trash2Icon aria-hidden="true" data-icon="inline-start" />
            {t`Delete check-in`}
          </Button>
        ) : null}
        {sequence ? (
          <Button type="button" variant="outline" onClick={sequence.onSkip}>
            {t`Skip`}
          </Button>
        ) : (
          <Button type="button" variant="outline" onClick={() => onClose()}>
            {t`Cancel`}
          </Button>
        )}
        <SubmitButton form={form} pendingLabel={t`Saving…`}>
          {t`Save check-in`}
        </SubmitButton>
      </OverlayFooter>
      {editing && selectedCheckin ? (
        <ConfirmDialog
          open={confirmDelete}
          onOpenChange={setConfirmDelete}
          destructive
          pending={del.isPending}
          title={deleteTitle(periodText(selectedCheckin.period.label, true))}
          description={t`The actual is recalculated. This can’t be undone.`}
          confirmLabel={t`Delete check-in`}
          onConfirm={() => {
            // The latest record's check-in carries the version for If-Match.
            const latest = periodOf(selected)?.checkin ?? selectedCheckin;
            del.remove(latest).then(
              () => {
                setConfirmDelete(false);
                toast.add({ type: "success", title: t`Check-in deleted` });
                onSaved?.({ kpiId: kpi.id, checkin: null });
                onClose({ force: true });
              },
              (e: unknown) => setDeleteError(e),
            );
          }}
        >
          {deleteError ? (
            <FormErrorAlert
              error={deleteError}
              {...(isConflictError(deleteError) ? { onLoadLatest: loadLatest } : {})}
            />
          ) : null}
        </ConfirmDialog>
      ) : null}
    </ApiForm>
  );
}

function DialogSkeleton() {
  return (
    <OverlayBody>
      <SkeletonBlock className="h-16 rounded-lg" />
      <SkeletonBlock className="h-16 rounded-lg" />
      <SkeletonBlock className="h-24 rounded-lg" />
      <LoadingStatus />
    </OverlayBody>
  );
}

export default function CheckinDialog({
  open,
  onClose,
  kpiId,
  periodStart,
  mode = "new",
  onSaved,
  sequence,
}: CheckinDialogProps) {
  const { t } = useLingui();
  const { dirty, setDirty, opening } = useOpening(open);
  // Keep the KPI while the dialog animates closed (the caller clears the URL param first).
  const [shownId, setShownId] = useState(kpiId);
  if (kpiId && kpiId !== shownId) setShownId(kpiId);
  const query = useGetKpi(shownId ?? "", { query: { enabled: Boolean(shownId) } });
  const kpi = query.data?.id === shownId ? query.data : undefined;
  const editing = mode === "edit";
  const position = sequence?.position ?? 0;
  const total = sequence?.total ?? 0;

  let body;
  if (!kpi) {
    body =
      query.isError && shownId ? (
        <OverlayBody>
          <ErrorState
            title={t`KPI couldn’t be loaded`}
            error={query.error}
            onRetry={() => void query.refetch()}
          />
        </OverlayBody>
      ) : (
        <DialogSkeleton />
      );
  } else if (kpi.permissions?.can_checkin !== true) {
    body = (
      <>
        <OverlayBody>
          <p className="text-sm text-muted-foreground">
            {kpi.actual_source_v2 === "checkins"
              ? t`View only`
              : t`This KPI’s actual doesn’t come from check-ins.`}
          </p>
        </OverlayBody>
        <OverlayFooter>
          {sequence ? (
            <Button type="button" variant="outline" onClick={sequence.onSkip}>
              {t`Skip`}
            </Button>
          ) : (
            <Button type="button" variant="outline" onClick={() => onClose()}>
              {t`Close`}
            </Button>
          )}
        </OverlayFooter>
      </>
    );
  } else {
    body = (
      <CheckinForm
        key={`${kpi.id}-${opening}-${periodStart ?? ""}-${mode}`}
        kpi={kpi}
        wantedPeriod={periodStart}
        mode={mode}
        onClose={onClose}
        onDirty={setDirty}
        onSaved={onSaved}
        sequence={sequence}
      />
    );
  }

  return (
    <ResponsiveDialog
      open={open}
      onClose={() => onClose()}
      title={editing ? t`Edit check-in` : t`Add check-in`}
      description={
        kpi || sequence ? (
          <span className="grid gap-0.5">
            {kpi ? <span className="[overflow-wrap:anywhere]">{kpi.name}</span> : null}
            {sequence ? (
              <span className="font-numeric tabular-nums">{t`${position} of ${total}`}</span>
            ) : null}
          </span>
        ) : undefined
      }
      dirty={dirty}
    >
      {body}
    </ResponsiveDialog>
  );
}
