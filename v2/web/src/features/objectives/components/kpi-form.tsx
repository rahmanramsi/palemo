// KPI form (UX §8.2: own route). Numbers are typed as locale text (`id` "1.234,5") and parsed on
// submit; field names match the request body so 422 errors map 1:1 (e.g. `baseline`
// `kpi_sum_baseline_not_zero`). Package 5 (PLAN §4 "KPI baru"): definition, optional starting value
// and target, "Monitoring only" (`tracking_only`), actual source incl. check-ins, check-in frequency
// and aggregation (default by unit, R10: "%" → Average, else Total, until the user picks one).
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useForm, useStore } from "@tanstack/react-form";
import { useRef, useState } from "react";

import type { Kpi } from "@/api/generated/model/kpi";
import type { KpiCreate } from "@/api/generated/model/kpiCreate";
import type { KpiUpdate } from "@/api/generated/model/kpiUpdate";
import { CancelLink } from "@/shared/forms/form-actions";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ChoiceGroup } from "@/features/objectives/components/choice-group";
import { HelpPopover } from "@/shared/display/help-popover";
import {
  actualSourceV2Descriptions,
  actualSourceV2Labels,
  aggregationDescriptions,
  aggregationLabels,
  directionDescriptions,
  directionLabels,
  frequencyLabels,
} from "@/features/objectives/labels";
import {
  defaultAggregation,
  DEFINITION_MAX,
  kpiFormSchema,
  NAME_MAX,
  UNIT_MAX,
  type KpiFormValues,
} from "@/features/objectives/schemas";
import { LengthCounter } from "@/shared/forms/length-counter";
import { SelectControl } from "@/shared/forms/select-field";
import { ApiForm } from "@/shared/forms/api-form";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { FormField } from "@/shared/forms/form-field";
import { decimalToText, NumberInput, parseDecimal } from "@/shared/forms/number-input";
import { RequiredNote } from "@/shared/forms/required";
import { SubmitButton } from "@/shared/forms/submit-button";
import {
  apiFormOptions,
  useApiFormErrors,
  useUnsavedChanges,
} from "@/shared/forms/use-api-form-errors";
import { formColumnClass } from "@/shared/forms/form-page";
import { useFormat } from "@/shared/lib/format";
import { DiscardChangesGuard } from "@/shared/overlays/discard-guard";
import { PeoplePicker } from "@/shared/pickers/people-picker";

const directions = ["higher_is_better", "lower_is_better"] as const;
// Check-ins first: the default for a new KPI (research kpi-okr-apps §2.5, Asana/Weekdone).
const sources = ["checkins", "manual", "tasks_done", "tasks_done_percent"] as const;
const frequencies = ["monthly", "quarterly", "yearly"] as const;
const aggregations = ["sum", "average", "latest"] as const;

/** Fields whose change can resolve a server error reported on another field. */
const CROSS_FIELD_SOURCES = new Set([
  "baseline",
  "target",
  "unit",
  "tracking_only",
  "actual_source",
  "aggregation",
]);
/** Fields the API reports cross-field errors on (starting value, target). */
const CROSS_FIELD_TARGETS = ["baseline", "target"] as const;

export function KpiForm({
  kpi,
  objectiveId,
  divisionId,
  submitLabel,
  onSave,
  onLoadLatest,
}: {
  kpi?: Kpi | undefined;
  objectiveId: string;
  divisionId: string;
  submitLabel: string;
  /** Sends the request; throws ApiError on failure. */
  /** Create (no `kpi`): the full KpiCreate body. Edit: only the fields changed since the form opened. */
  onSave: (body: KpiCreate | KpiUpdate) => Promise<unknown>;
  onLoadLatest?: (() => void) | undefined;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const { locale } = useFormat();
  const errors = useApiFormErrors();
  const defaultValues: KpiFormValues = {
    name: kpi?.name ?? "",
    definition: kpi?.definition ?? "",
    unit: kpi?.unit ?? "",
    // `target_value`/`baseline_value` (null = none); the legacy `target`/`baseline` read 0.
    baseline: kpi ? decimalToText(locale, kpi.baseline_value) : "",
    target: kpi ? decimalToText(locale, kpi.target_value) : "",
    tracking_only: kpi?.tracking_only ?? false,
    direction: kpi?.direction ?? "higher_is_better",
    frequency: kpi?.frequency ?? "monthly",
    aggregation: kpi?.aggregation ?? defaultAggregation(""),
    actual_source: kpi?.actual_source_v2 ?? "checkins",
    actual: kpi?.actual_source_v2 === "manual" ? decimalToText(locale, kpi.actual) : "",
    pic_id: kpi?.pic ?? null,
  };
  // R10: until the user picks an aggregation, it follows the unit. An existing KPI keeps its own.
  const aggregationChosen = useRef(kpi !== undefined);
  // Values when the form opened. After a 412 and "Load latest version" the edit sends only the
  // fields that differ from these, so untouched (stale) fields don't overwrite someone else's
  // change. (form.options.defaultValues follow the refetched record, so they can't be used.)
  const [baseline] = useState(() => defaultValues);
  const form = useForm({
    ...apiFormOptions,
    listeners: {
      onChange: (props) => {
        apiFormOptions.listeners.onChange(props);
        // Cross-field 422s (e.g. `kpi_sum_baseline_not_zero` on the starting value) depend on
        // these fields too: a change to any of them clears the dependent fields' server error.
        if (!CROSS_FIELD_SOURCES.has(props.fieldApi.name)) return;
        for (const name of CROSS_FIELD_TARGETS) {
          if (name === props.fieldApi.name) continue;
          if (props.formApi.getFieldMeta(name)?.errorMap.onServer === undefined) continue;
          props.formApi.setFieldMeta(name, (prev) => ({
            ...prev,
            errorMap: { ...prev.errorMap, onServer: undefined },
          }));
        }
      },
    },
    defaultValues,
    validators: { onChange: kpiFormSchema(locale) },
    onSubmitInvalid: errors.focusFirstInvalid,
    onSubmit: async ({ value }) => {
      errors.clear();
      const toBody = (v: KpiFormValues): KpiCreate => ({
        name: v.name.trim(),
        unit: v.unit.trim(),
        definition: v.definition.trim() === "" ? null : v.definition.trim(),
        baseline: parseDecimal(locale, v.baseline),
        target: parseDecimal(locale, v.target),
        tracking_only: v.tracking_only,
        direction: v.direction,
        actual_source: v.actual_source,
        // Frequency and aggregation matter for check-in KPIs only; others keep what they have.
        ...(v.actual_source === "checkins"
          ? { frequency: v.frequency, aggregation: v.aggregation }
          : {}),
        pic_id: v.pic_id?.id ?? null,
        ...(v.actual_source === "manual" ? { actual: parseDecimal(locale, v.actual) } : {}),
      });
      let body: KpiCreate | KpiUpdate = toBody(value);
      if (kpi) {
        const start = toBody(baseline);
        const changes: KpiUpdate = { ...body };
        for (const key of Object.keys(changes) as (keyof KpiUpdate)[]) {
          if (changes[key] === start[key]) delete changes[key];
        }
        body = changes;
      }
      try {
        await onSave(body);
      } catch (e) {
        errors.handleError(form, e);
      }
    },
  });
  const dirty = useUnsavedChanges(form, errors);
  const source = useStore(form.store, (s) => s.values.actual_source);
  const noTarget = useStore(form.store, (s) => s.values.target.trim() === "");
  // Frequency is locked once the KPI has check-ins (409 `kpi_has_checkins`).
  const frequencyLocked = kpi?.last_checkin_at != null;

  const text = (
    name: "name" | "unit",
    label: string,
    required: boolean,
    description: string | undefined,
    max: number,
  ) => (
    <form.Field name={name}>
      {(field) => (
        <FormField field={field} label={label} required={required} description={description}>
          {(control) => (
            <Input
              {...control}
              autoComplete="off"
              maxLength={max}
              value={field.state.value}
              onChange={(e) => field.handleChange(e.target.value)}
              onBlur={field.handleBlur}
            />
          )}
        </FormField>
      )}
    </form.Field>
  );
  const number = (
    name: "baseline" | "target" | "actual",
    label: string,
    required: boolean,
    description: string | undefined,
  ) => (
    <form.Field name={name}>
      {(field) => (
        <FormField field={field} label={label} required={required} description={description}>
          {(control) => (
            <NumberInput
              {...control}
              allowNegative
              value={field.state.value}
              onValueChange={field.handleChange}
              onBlur={field.handleBlur}
            />
          )}
        </FormField>
      )}
    </form.Field>
  );

  return (
    <ApiForm form={form} formRef={errors.formRef} className={formColumnClass}>
      <RequiredNote />
      <FormErrorAlert
        error={errors.error}
        unmappedFieldErrors={errors.unmappedFieldErrors}
        {...(onLoadLatest
          ? {
              onLoadLatest: () => {
                errors.clear();
                onLoadLatest();
              },
            }
          : {})}
      />
      {text("name", t`KPI name`, true, undefined, NAME_MAX)}
      <form.Field name="definition">
        {(field) => (
          <FormField
            field={field}
            label={t`Definition`}
            description={<LengthCounter field={field} max={DEFINITION_MAX} />}
          >
            {(control) => (
              <Textarea
                {...control}
                size="md"
                maxLength={DEFINITION_MAX}
                placeholder={t`How the value is calculated`}
                value={field.state.value}
                onChange={(e) => field.handleChange(e.target.value)}
                onBlur={field.handleBlur}
              />
            )}
          </FormField>
        )}
      </form.Field>
      <form.Field
        name="unit"
        listeners={{
          onChange: ({ value }) => {
            if (!aggregationChosen.current)
              form.setFieldValue("aggregation", defaultAggregation(value));
          },
        }}
      >
        {(field) => (
          <FormField
            field={field}
            label={t`Unit`}
            description={t`For example “%”, “pcs” or “IDR million”`}
          >
            {(control) => (
              <Input
                {...control}
                autoComplete="off"
                maxLength={UNIT_MAX}
                value={field.state.value}
                onChange={(e) => field.handleChange(e.target.value)}
                onBlur={field.handleBlur}
              />
            )}
          </FormField>
        )}
      </form.Field>
      <div className="grid gap-6 sm:grid-cols-2">
        {number("baseline", t`Starting value`, false, t`At the start of the year`)}
        {number("target", t`Target`, false, noTarget ? t`None: monitoring only` : undefined)}
      </div>
      <form.Field name="tracking_only">
        {(field) => (
          <div className="flex items-center gap-2">
            <Checkbox
              id={`${field.name}-input`}
              name={field.name}
              checked={field.state.value}
              onCheckedChange={(checked) => field.handleChange(checked)}
            />
            <Label htmlFor={`${field.name}-input`} className="font-normal">
              {t`Monitoring only`}
            </Label>
            <HelpPopover label={t`Monitoring only`}>
              {t`Not scored: no weight and not part of the objective achievement. A KPI without a target is always monitoring only.`}
            </HelpPopover>
          </div>
        )}
      </form.Field>
      <form.Field name="direction">
        {(field) => (
          <ChoiceGroup
            legend={t`Direction`}
            help={
              <OptionsHelp
                label={t`Direction`}
                items={directions.map((d) => ({
                  term: i18n._(directionLabels[d]),
                  text: i18n._(directionDescriptions[d]),
                }))}
              />
            }
            name="direction"
            required
            value={field.state.value}
            onChange={field.handleChange}
            options={directions.map((d) => ({ value: d, label: i18n._(directionLabels[d]) }))}
          />
        )}
      </form.Field>
      <form.Field name="actual_source">
        {(field) => (
          <ChoiceGroup
            legend={t`Actual source`}
            help={
              <OptionsHelp
                label={t`Actual source`}
                items={sources.map((s) => ({
                  term: i18n._(actualSourceV2Labels[s]),
                  text: i18n._(actualSourceV2Descriptions[s]),
                }))}
              />
            }
            name="actual_source"
            required
            value={field.state.value}
            onChange={field.handleChange}
            options={sources.map((s) => ({ value: s, label: i18n._(actualSourceV2Labels[s]) }))}
          />
        )}
      </form.Field>
      {source === "checkins" ? (
        <>
          <form.Field name="frequency">
            {(field) => (
              <FormField
                choice
                required
                field={field}
                label={t`Check-in frequency`}
                disabled={frequencyLocked}
                description={
                  frequencyLocked ? (
                    <span className="inline-flex items-center gap-1">
                      {t`Locked`}
                      <HelpPopover label={t`Check-in frequency`}>
                        {t`This KPI has check-ins. Delete them on the KPI page to change the frequency.`}
                      </HelpPopover>
                    </span>
                  ) : undefined
                }
              >
                {(control) => (
                  <SelectControl
                    {...control}
                    className="sm:max-w-xs"
                    disabled={frequencyLocked}
                    value={field.state.value}
                    options={frequencies.map((f) => ({
                      value: f,
                      label: i18n._(frequencyLabels[f]),
                    }))}
                    onValueChange={(next) => {
                      if (next) field.handleChange(next);
                    }}
                    onBlur={field.handleBlur}
                  />
                )}
              </FormField>
            )}
          </form.Field>
          <form.Field name="aggregation">
            {(field) => (
              <ChoiceGroup
                legend={t`Actual from check-ins`}
                help={
                  <OptionsHelp
                    label={t`Actual from check-ins`}
                    items={aggregations.map((a) => ({
                      term: i18n._(aggregationLabels[a]),
                      text: i18n._(aggregationDescriptions[a]),
                    }))}
                  />
                }
                name="aggregation"
                required
                value={field.state.value}
                onChange={(next) => {
                  aggregationChosen.current = true;
                  field.handleChange(next);
                }}
                options={aggregations.map((a) => ({
                  value: a,
                  label: i18n._(aggregationLabels[a]),
                }))}
              />
            )}
          </form.Field>
        </>
      ) : null}
      {source === "manual"
        ? number("actual", t`Actual`, false, t`Leave empty when there is no value yet`)
        : null}
      <form.Field name="pic_id">
        {(field) => (
          <FormField
            choice
            field={field}
            label={t`Person in charge`}
            description={t`A division member who adds check-ins or updates the actual`}
          >
            {(control) => (
              <PeoplePicker
                control={control}
                value={field.state.value}
                onValueChange={field.handleChange}
                onBlur={field.handleBlur}
                filters={{ division_id: divisionId }}
              />
            )}
          </FormField>
        )}
      </form.Field>
      <div className="flex flex-col-reverse gap-2 sm:flex-row">
        <CancelLink to="/objectives/$objectiveId" params={{ objectiveId }}>
          {t`Cancel`}
        </CancelLink>
        <SubmitButton form={form} pendingLabel={t`Saving…`}>
          {submitLabel}
        </SubmitButton>
      </div>
      <DiscardChangesGuard dirty={dirty} />
    </ApiForm>
  );
}

/** The options of a choice group with what each means, in the "?" after its legend (W-5). */
function OptionsHelp({ label, items }: { label: string; items: { term: string; text: string }[] }) {
  return (
    <HelpPopover label={label}>
      <dl className="grid gap-1.5">
        {items.map((item) => (
          <div key={item.term}>
            <dt className="font-medium text-foreground">{item.term}</dt>
            <dd>{item.text}</dd>
          </div>
        ))}
      </dl>
    </HelpPopover>
  );
}
