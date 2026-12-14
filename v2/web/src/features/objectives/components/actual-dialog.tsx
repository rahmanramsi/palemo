// Lazy chunk: "Update actual" (`?actual=<kpi id>`, J-V0b, UX §7.5) for a manual KPI. PATCH
// /kpis/{id} {actual} with If-Match (editors and the KPI's PIC; automatic sources are read-only).
import { useLingui } from "@lingui/react/macro";
import { useForm } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";

import type { Kpi } from "@/api/generated/model/kpi";
import { Button } from "@/components/ui/button";
import { KpiBaselineValue, KpiTargetValue } from "@/features/objectives/components/kpi-cells";
import { useOpening } from "@/shared/overlays/use-opening";
import { useUpdateKpi } from "@/features/objectives/mutations";
import { fetchLatestKpi } from "@/features/objectives/queries";
import { decimalText } from "@/features/objectives/schemas";
import { ApiForm } from "@/shared/forms/api-form";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { FormField } from "@/shared/forms/form-field";
import { decimalToText, NumberInput, parseDecimal } from "@/shared/forms/number-input";
import { SubmitButton } from "@/shared/forms/submit-button";
import { apiFormOptions, useApiFormErrors } from "@/shared/forms/use-api-form-errors";
import { useFormat } from "@/shared/lib/format";
import { OverlayBody, OverlayFooter } from "@/shared/overlays/overlay-layout";
import { ResponsiveDialog } from "@/shared/overlays/responsive-dialog";

type Close = (options?: { force?: boolean }) => void;

function ActualForm({
  initial,
  onClose,
  onDirty,
}: {
  initial: Kpi;
  onClose: Close;
  onDirty: (d: boolean) => void;
}) {
  const { t } = useLingui();
  const { locale } = useFormat();
  const queryClient = useQueryClient();
  const errors = useApiFormErrors();
  const update = useUpdateKpi();
  // Latest record for If-Match: replaced after "Load latest version" (412), input is kept.
  const [kpi, setKpi] = useState(initial);
  const form = useForm({
    ...apiFormOptions,
    defaultValues: { actual: decimalToText(locale, kpi.actual) },
    validators: { onChange: z.object({ actual: decimalText(locale, { optional: true }) }) },
    onSubmitInvalid: errors.focusFirstInvalid,
    onSubmit: async ({ value }) => {
      errors.clear();
      try {
        await update(kpi, { actual: parseDecimal(locale, value.actual) });
        // No toast: the new actual shows in the KPI row as soon as the dialog closes (W-27).
        onClose({ force: true });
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

  return (
    <ApiForm form={form} formRef={errors.formRef} className="contents">
      <OverlayBody>
        <FormErrorAlert
          error={errors.error}
          unmappedFieldErrors={errors.unmappedFieldErrors}
          onLoadLatest={() => {
            errors.clear();
            void fetchLatestKpi(queryClient, kpi.id).then(setKpi);
          }}
        />
        <dl className="grid grid-cols-2 gap-2 text-sm">
          <dt className="text-muted-foreground">{t`Starting value`}</dt>
          <dd className="text-right">
            <KpiBaselineValue kpi={kpi} />
          </dd>
          <dt className="text-muted-foreground">{t`Target`}</dt>
          <dd className="text-right">
            <KpiTargetValue kpi={kpi} />
          </dd>
        </dl>
        <form.Field name="actual">
          {(field) => (
            <FormField
              field={field}
              label={t`Actual`}
              description={t`Leave empty when there is no value yet`}
            >
              {(control) => (
                <NumberInput
                  {...control}
                  allowNegative
                  enterKeyHint="done"
                  suffix={kpi.unit || undefined}
                  value={field.state.value}
                  onValueChange={field.handleChange}
                  onBlur={field.handleBlur}
                />
              )}
            </FormField>
          )}
        </form.Field>
      </OverlayBody>
      <OverlayFooter>
        <Button type="button" variant="outline" onClick={() => onClose()}>
          {t`Cancel`}
        </Button>
        <SubmitButton form={form} pendingLabel={t`Saving…`}>
          {t`Save actual`}
        </SubmitButton>
      </OverlayFooter>
    </ApiForm>
  );
}

export default function ActualDialog({
  open,
  onClose,
  kpi,
}: {
  open: boolean;
  onClose: Close;
  kpi: Kpi | undefined;
}) {
  const { t } = useLingui();
  const { dirty, setDirty, opening } = useOpening(open);
  return (
    <ResponsiveDialog
      open={open}
      onClose={onClose}
      title={t`Update actual`}
      description={kpi?.name}
      dirty={dirty}
    >
      {kpi ? (
        <ActualForm
          key={`${kpi.id}-${opening}`}
          initial={kpi}
          onClose={onClose}
          onDirty={setDirty}
        />
      ) : null}
    </ResponsiveDialog>
  );
}
