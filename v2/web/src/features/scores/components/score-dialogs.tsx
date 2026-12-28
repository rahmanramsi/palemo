import { useLingui } from "@lingui/react/macro";
import { useForm } from "@tanstack/react-form";
import { useRef, useState } from "react";
import { z } from "zod";

import { isApiError } from "@/api/client";
import type { PersonalScore } from "@/api/generated/model/personalScore";
import type { PersonalScorePreview } from "@/api/generated/model/personalScorePreview";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast-manager";
import { usePointsText } from "@/features/dashboard/components/score-bar";
import { usePersonalScoreActions } from "@/features/scores/queries";
import { ApiForm } from "@/shared/forms/api-form";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { FormField } from "@/shared/forms/form-field";
import { LengthCounter } from "@/shared/forms/length-counter";
import { decimalToText, NumberInput, parseDecimal } from "@/shared/forms/number-input";
import { SelectField } from "@/shared/forms/select-field";
import { apiFormOptions, useApiFormErrors } from "@/shared/forms/use-api-form-errors";
import { useFormat } from "@/shared/lib/format";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";

const TEXT_MAX = 1000;
const SCORE_MAX = 120;

type DialogProps = { score: PersonalScore; onClose: () => void };

const isCode = (error: unknown, code: string) => isApiError(error) && error.code === code;

export function parseScore(locale: string, text: string): number | null {
  const value = parseDecimal(locale, text);
  if (value === null || value < 0 || value > SCORE_MAX) return null;
  return Math.round(value * 10) / 10 === value ? value : null;
}

function Numbers({
  score,
  preview,
  before,
}: {
  score: PersonalScore;
  preview: PersonalScorePreview;
  before: PersonalScorePreview | null;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const pointsText = usePointsText();
  const percent = (value: number | null) => (value === null ? "–" : format.percentExact(value));
  const old = percent(before?.score ?? null);
  const rows = [
    { label: t`KPI achievement`, value: percent(preview.kpi_average) },
    { label: t`Project points`, value: pointsText(score.project_points) },
    {
      label: t`Calculated score`,
      value: percent(preview.score),
      note: before ? t`Was ${old}` : null,
    },
    ...(preview.unfilled_kpi_count > 0
      ? [
          {
            label: t`KPIs without an actual, counted as 0%`,
            value: format.number(preview.unfilled_kpi_count),
          },
        ]
      : []),
    ...(preview.zero_period_count > 0
      ? [
          {
            label: t`Periods not filled, counted as 0%`,
            value: format.number(preview.zero_period_count),
          },
        ]
      : []),
  ];
  return (
    <dl className="divide-y rounded-lg border text-sm">
      {rows.map((row) => (
        <div key={row.label} className="flex items-baseline justify-between gap-4 px-3 py-2">
          <dt className="text-muted-foreground">{row.label}</dt>
          <dd className="shrink-0 text-end font-numeric font-medium tabular-nums">
            {row.note ? (
              <span className="me-2 font-normal text-muted-foreground">{row.note}</span>
            ) : null}
            {row.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

const setSchema = z.object({ final_score: z.string(), reason: z.string().trim().max(TEXT_MAX) });

export function SetScoreDialog({ score, adjust, onClose }: DialogProps & { adjust: boolean }) {
  const { t } = useLingui();
  const format = useFormat();
  const actions = usePersonalScoreActions(score.person.id, score.year);
  const errors = useApiFormErrors();
  const scoreRef = useRef<HTMLInputElement>(null);
  const [seen, setSeen] = useState(score.if_set);
  const [before, setBefore] = useState<PersonalScorePreview | null>(null);
  const [sending, setSending] = useState(false);
  const name = score.person.name;
  const showLatest = async () => {
    const latest = await actions.loadLatest();
    setBefore(seen);
    setSeen(latest.if_set);
  };
  const form = useForm({
    ...apiFormOptions,
    defaultValues: { final_score: decimalToText(format.locale, seen?.score), reason: "" },
    validators: { onChange: setSchema },
    onSubmitInvalid: errors.focusFirstInvalid,
    onSubmit: async ({ value }) => {
      if (!seen) return;
      errors.clear();
      setSending(true);
      try {
        await actions.set({
          year: score.year,
          calculation: seen.calculation,
          ...(adjust
            ? {
                final_score: parseScore(format.locale, value.final_score) ?? 0,
                reason: value.reason.trim(),
              }
            : {}),
        });
      } catch (e) {
        errors.handleError(form, e);
        if (isCode(e, "personal_score_changed")) await showLatest().catch(() => undefined);
        return;
      } finally {
        setSending(false);
      }
      toast.add({ type: "success", title: t`Final score set` });
      onClose();
    },
  });
  return (
    <ConfirmDialog
      open
      onOpenChange={(next) => (next ? undefined : onClose())}
      title={adjust ? t`Adjust the score of ${name}` : t`Set the score of ${name}`}
      confirmLabel={t`Set score`}
      pending={sending}
      {...(adjust ? { initialFocus: scoreRef } : {})}
      onConfirm={() => void form.handleSubmit()}
    >
      <ApiForm form={form} formRef={errors.formRef} className="grid gap-4">
        <FormErrorAlert error={errors.error} unmappedFieldErrors={errors.unmappedFieldErrors} />
        {seen ? <Numbers score={score} preview={seen} before={before} /> : null}
        {adjust ? (
          <>
            <form.Field
              name="final_score"
              validators={{
                onChange: ({ value }) =>
                  parseScore(format.locale, value) === null
                    ? t`From 0 to 120, at most 1 decimal`
                    : undefined,
              }}
            >
              {(field) => (
                <FormField field={field} label={t`Final score`} required>
                  {(control) => (
                    <NumberInput
                      {...control}
                      ref={scoreRef}
                      suffix="%"
                      value={field.state.value}
                      onValueChange={field.handleChange}
                      onBlur={field.handleBlur}
                    />
                  )}
                </FormField>
              )}
            </form.Field>
            <form.Field
              name="reason"
              validators={{
                onChange: ({ value }) => (value.trim() === "" ? t`Required` : undefined),
              }}
            >
              {(field) => (
                <FormField
                  field={field}
                  label={t`Reason`}
                  required
                  description={<LengthCounter field={field} max={TEXT_MAX} />}
                >
                  {(control) => (
                    <Textarea
                      {...control}
                      size="md"
                      maxLength={TEXT_MAX}
                      value={field.state.value}
                      onChange={(e) => field.handleChange(e.target.value)}
                      onBlur={field.handleBlur}
                    />
                  )}
                </FormField>
              )}
            </form.Field>
          </>
        ) : null}
      </ApiForm>
    </ConfirmDialog>
  );
}

const unlockSchema = z.object({ reason: z.string().trim().min(1).max(TEXT_MAX) });

export function UnlockScoreDialog({ score, onClose }: DialogProps) {
  const { t } = useLingui();
  const actions = usePersonalScoreActions(score.person.id, score.year);
  const errors = useApiFormErrors();
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const [sending, setSending] = useState(false);
  const name = score.person.name;
  const form = useForm({
    ...apiFormOptions,
    defaultValues: { reason: "" },
    validators: { onChange: unlockSchema },
    onSubmitInvalid: errors.focusFirstInvalid,
    onSubmit: async ({ value }) => {
      errors.clear();
      setSending(true);
      try {
        await actions.unlock({ year: score.year, reason: value.reason.trim() });
      } catch (e) {
        errors.handleError(form, e);
        return;
      } finally {
        setSending(false);
      }
      toast.add({ type: "success", title: t`Final score unlocked` });
      onClose();
    },
  });
  return (
    <ConfirmDialog
      open
      onOpenChange={(next) => (next ? undefined : onClose())}
      title={t`Unlock the score of ${name}`}
      confirmLabel={t`Unlock score`}
      pending={sending}
      initialFocus={reasonRef}
      onConfirm={() => void form.handleSubmit()}
    >
      <ApiForm form={form} formRef={errors.formRef} className="grid gap-3">
        <FormErrorAlert error={errors.error} unmappedFieldErrors={errors.unmappedFieldErrors} />
        <form.Field name="reason">
          {(field) => (
            <FormField
              field={field}
              label={t`Reason`}
              required
              description={<LengthCounter field={field} max={TEXT_MAX} />}
            >
              {(control) => (
                <Textarea
                  {...control}
                  ref={reasonRef}
                  size="md"
                  maxLength={TEXT_MAX}
                  value={field.state.value}
                  onChange={(e) => field.handleChange(e.target.value)}
                  onBlur={field.handleBlur}
                />
              )}
            </FormField>
          )}
        </form.Field>
      </ApiForm>
    </ConfirmDialog>
  );
}

const checkSchema = z.object({ note: z.string().trim().max(TEXT_MAX) });

export function CheckScoreDialog({ score, onClose }: DialogProps) {
  const { t } = useLingui();
  const actions = usePersonalScoreActions(score.person.id, score.year);
  const errors = useApiFormErrors();
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const [sending, setSending] = useState(false);
  const divisions = score.permissions.check_divisions;
  const [divisionId, setDivisionId] = useState(divisions[0]?.id ?? "");
  const noteOf = (id: string) => score.checks.find((c) => c.division.id === id)?.note ?? "";
  const name = score.person.name;
  const form = useForm({
    ...apiFormOptions,
    defaultValues: { note: noteOf(divisionId) },
    validators: { onChange: checkSchema },
    onSubmitInvalid: errors.focusFirstInvalid,
    onSubmit: async ({ value }) => {
      errors.clear();
      setSending(true);
      const note = value.note.trim();
      try {
        await actions.check({
          year: score.year,
          division_id: divisionId,
          ...(note ? { note } : {}),
        });
      } catch (e) {
        errors.handleError(form, e);
        return;
      } finally {
        setSending(false);
      }
      toast.add({ type: "success", title: t`Marked as checked` });
      onClose();
    },
  });
  return (
    <ConfirmDialog
      open
      onOpenChange={(next) => (next ? undefined : onClose())}
      title={t`Mark ${name} as checked`}
      confirmLabel={t`Mark as checked`}
      pending={sending}
      initialFocus={noteRef}
      onConfirm={() => void form.handleSubmit()}
    >
      <ApiForm form={form} formRef={errors.formRef} className="grid gap-3">
        <FormErrorAlert error={errors.error} unmappedFieldErrors={errors.unmappedFieldErrors} />
        {divisions.length > 1 ? (
          <SelectField
            label={t`Division`}
            value={divisionId}
            options={divisions.map((d) => ({ value: d.id, label: d.name }))}
            onChange={(next) => {
              if (!next) return;
              setDivisionId(next);
              form.setFieldValue("note", noteOf(next));
            }}
          />
        ) : null}
        <form.Field name="note">
          {(field) => (
            <FormField
              field={field}
              label={t`Note`}
              description={<LengthCounter field={field} max={TEXT_MAX} />}
            >
              {(control) => (
                <Textarea
                  {...control}
                  ref={noteRef}
                  size="md"
                  maxLength={TEXT_MAX}
                  value={field.state.value}
                  onChange={(e) => field.handleChange(e.target.value)}
                  onBlur={field.handleBlur}
                />
              )}
            </FormField>
          )}
        </form.Field>
      </ApiForm>
    </ConfirmDialog>
  );
}
