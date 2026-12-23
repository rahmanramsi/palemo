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
import { orderedPics } from "@/shared/display/pic-avatars";
import { PIC_MAX } from "@/shared/tasks/schema";

const directions = ["higher_is_better", "lower_is_better"] as const;
const sources = ["checkins", "manual", "tasks_done", "tasks_done_percent"] as const;
const frequencies = ["monthly", "quarterly", "yearly"] as const;
const aggregations = ["sum", "average", "latest"] as const;

const CROSS_FIELD_SOURCES = new Set([
  "baseline",
  "target",
  "unit",
  "tracking_only",
  "actual_source",
  "aggregation",
]);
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
    baseline: kpi ? decimalToText(locale, kpi.baseline_value) : "",
    target: kpi ? decimalToText(locale, kpi.target_value) : "",
    tracking_only: kpi?.tracking_only ?? false,
    evidence_required: kpi?.evidence_required ?? false,
    direction: kpi?.direction ?? "higher_is_better",
    frequency: kpi?.frequency ?? "monthly",
    aggregation: kpi?.aggregation ?? defaultAggregation(""),
    actual_source: kpi?.actual_source_v2 ?? "checkins",
    actual: kpi?.actual_source_v2 === "manual" ? decimalToText(locale, kpi.actual) : "",
    pic_ids: kpi ? orderedPics(kpi.pics) : [],
  };
  const aggregationChosen = useRef(kpi !== undefined);
  const [valuesWhenOpened] = useState(() => defaultValues);
  const form = useForm({
    ...apiFormOptions,
    listeners: {
      onChange: (props) => {
        apiFormOptions.listeners.onChange(props);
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
        evidence_required: v.evidence_required,
        direction: v.direction,
        actual_source: v.actual_source,
        ...(v.actual_source === "checkins"
          ? { frequency: v.frequency, aggregation: v.aggregation }
          : {}),
        pic_ids: v.pic_ids.map((p) => p.id),
        ...(v.actual_source === "manual" ? { actual: parseDecimal(locale, v.actual) } : {}),
      });
      let body: KpiCreate | KpiUpdate = toBody(value);
      if (kpi) {
        const start = toBody(valuesWhenOpened);
        const changes: KpiUpdate = { ...body };
        for (const key of Object.keys(changes) as (keyof KpiUpdate)[]) {
          const now = changes[key];
          const before = start[key];
          const same =
            Array.isArray(now) && Array.isArray(before)
              ? now.join() === before.join()
              : now === before;
          if (same) delete changes[key];
        }
        body = changes;
      }
      try {
        await onSave(body);
      } catch (e) {
        errors.handleError(form, e, { pic_id: "pic_ids" });
      }
    },
  });
  const dirty = useUnsavedChanges(form, errors);
  const source = useStore(form.store, (s) => s.values.actual_source);
  const noTarget = useStore(form.store, (s) => s.values.target.trim() === "");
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
      <div className="grid gap-5 sm:grid-cols-2">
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
                label={t`Frequency`}
                disabled={frequencyLocked}
                description={
                  frequencyLocked ? (
                    <span className="inline-flex items-center gap-1">
                      {t`Locked`}
                      <HelpPopover label={t`Frequency`}>
                        {t`This KPI has period actuals. Delete them on the KPI page to change the frequency.`}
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
                legend={t`Actual to date calculation`}
                help={
                  <OptionsHelp
                    label={t`Actual to date calculation`}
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
          <form.Field name="evidence_required">
            {(field) => (
              <div className="flex items-center gap-2">
                <Checkbox
                  id={`${field.name}-input`}
                  name={field.name}
                  checked={field.state.value}
                  onCheckedChange={(checked) => field.handleChange(checked)}
                />
                <Label htmlFor={`${field.name}-input`} className="font-normal">
                  {t`Evidence required`}
                </Label>
                <HelpPopover label={t`Evidence required`}>
                  {t`Every period actual needs at least one evidence item: a file, a link or a knowledge item.`}
                </HelpPopover>
              </div>
            )}
          </form.Field>
        </>
      ) : null}
      {source === "manual"
        ? number("actual", t`Actual`, false, t`Leave empty when there is no value yet`)
        : null}
      <form.Field name="pic_ids">
        {(field) => (
          <FormField
            choice
            field={field}
            label={t`Person in charge`}
            description={t`A division member who fills in the actuals`}
          >
            {(control) => (
              <PeoplePicker
                multiple
                control={control}
                value={field.state.value}
                onValueChange={(next) => field.handleChange(next.slice(0, PIC_MAX))}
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
