import { plural } from "@lingui/core/macro";
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useForm, useStore } from "@tanstack/react-form";
import {
  ChevronDownIcon,
  ChevronUpIcon,
  MessageSquarePlusIcon,
  MessageSquareWarningIcon,
} from "lucide-react";
import { useId, useState } from "react";
import { z } from "zod";

import type { KpiCheckin } from "@/api/generated/model/kpiCheckin";
import type { KpiFeedbackKind } from "@/api/generated/model/kpiFeedbackKind";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast-manager";
import { ChoiceGroup } from "@/features/objectives/components/choice-group";
import {
  FEEDBACK_NOTE_MAX,
  feedbackKindLabels,
  useCheckinFeedback,
  useGiveFeedback,
} from "@/features/objectives/feedback";
import { ErrorState } from "@/shared/async/error-state";
import { SkeletonBlock } from "@/shared/async/skeletons";
import { RelativeTime } from "@/shared/display/relative-time";
import { ApiForm } from "@/shared/forms/api-form";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { FormField } from "@/shared/forms/form-field";
import { LengthCounter } from "@/shared/forms/length-counter";
import { SubmitButton } from "@/shared/forms/submit-button";
import { apiFormOptions, useApiFormErrors } from "@/shared/forms/use-api-form-errors";
import { OverlayBody, OverlayFooter } from "@/shared/overlays/overlay-layout";
import { ResponsiveDialog } from "@/shared/overlays/responsive-dialog";
import { useOpening } from "@/shared/overlays/use-opening";

const kinds = ["evidence_missing", "note"] as const;

function FeedbackList({ id, kpiId, checkinId }: { id: string; kpiId: string; checkinId: string }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const query = useCheckinFeedback(kpiId, checkinId);
  if (query.error) {
    return (
      <ErrorState
        title={t`Feedback couldn’t be loaded`}
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  }
  if (!query.data) return <SkeletonBlock className="h-10 w-full rounded-lg" />;
  return (
    <ul id={id} className="grid min-w-0 divide-y text-start" data-slot="period-feedback-list">
      {query.data.items.map((item) => (
        <li key={item.id} className="grid gap-0.5 py-2 text-sm">
          <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
            <span className="font-medium">{i18n._(feedbackKindLabels[item.kind])}</span>
            <span className="min-w-0 truncate text-xs text-muted-foreground">
              {item.created_by?.name ?? t`Former user`}
            </span>
            <RelativeTime timestamp={item.created_at} className="text-xs text-muted-foreground" />
          </span>
          {item.note ? (
            <span className="[overflow-wrap:anywhere] whitespace-pre-line text-muted-foreground">
              {item.note}
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export function PeriodFeedback({ kpiId, checkin }: { kpiId: string; checkin: KpiCheckin }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const count = checkin.feedback_count;
  if (count <= 0) return null;
  const label = plural(count, { one: "# feedback note", other: "# feedback notes" });
  const Chevron = open ? ChevronUpIcon : ChevronDownIcon;
  return (
    <div className="grid min-w-0 justify-items-start gap-1">
      <Button
        type="button"
        variant="ghost"
        size="xs"
        className="-ms-2 font-normal text-status-at-risk pointer-coarse:h-11"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={label}
        onClick={() => setOpen((v) => !v)}
        data-period-feedback={count}
      >
        <MessageSquareWarningIcon aria-hidden="true" data-icon="inline-start" />
        <span className="font-numeric tabular-nums">{count}</span>
        <Chevron aria-hidden="true" data-icon="inline-end" />
      </Button>
      {open ? <FeedbackList id={id} kpiId={kpiId} checkinId={checkin.id} /> : null}
    </div>
  );
}

type Close = (options?: { force?: boolean }) => void;

function FeedbackForm({
  kpiId,
  checkin,
  onClose,
  onDirty,
}: {
  kpiId: string;
  checkin: KpiCheckin;
  onClose: Close;
  onDirty: (dirty: boolean) => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const errors = useApiFormErrors();
  const give = useGiveFeedback(kpiId, checkin.id);
  const form = useForm({
    ...apiFormOptions,
    defaultValues: { kind: "evidence_missing" as KpiFeedbackKind, note: "" },
    validators: {
      onChange: z
        .object({ kind: z.enum(kinds), note: z.string().max(FEEDBACK_NOTE_MAX) })
        .superRefine((v, ctx) => {
          if (v.kind === "note" && v.note.trim() === "")
            ctx.addIssue({ code: "custom", path: ["note"], input: v.note });
        }),
    },
    onSubmitInvalid: errors.focusFirstInvalid,
    onSubmit: async ({ value }) => {
      errors.clear();
      const note = value.note.trim();
      try {
        await give({ kind: value.kind, ...(note ? { note } : {}) });
        toast.add({ type: "success", title: t`Feedback sent` });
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
  const kind = useStore(form.store, (s) => s.values.kind);
  return (
    <ApiForm form={form} formRef={errors.formRef} className="contents">
      <OverlayBody>
        <FormErrorAlert error={errors.error} unmappedFieldErrors={errors.unmappedFieldErrors} />
        <form.Field name="kind">
          {(field) => (
            <ChoiceGroup<KpiFeedbackKind>
              legend={t`Feedback`}
              name="kind"
              required
              value={field.state.value}
              onChange={field.handleChange}
              options={kinds.map((k) => ({ value: k, label: i18n._(feedbackKindLabels[k]) }))}
            />
          )}
        </form.Field>
        <form.Field name="note">
          {(field) => (
            <FormField
              field={field}
              label={t`Note`}
              required={kind === "note"}
              description={<LengthCounter field={field} max={FEEDBACK_NOTE_MAX} />}
            >
              {(control) => (
                <Textarea
                  {...control}
                  size="sm"
                  maxLength={FEEDBACK_NOTE_MAX}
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
        <Button type="button" variant="outline" onClick={() => onClose()}>
          {t`Cancel`}
        </Button>
        <SubmitButton form={form} pendingLabel={t`Sending…`}>
          {t`Send feedback`}
        </SubmitButton>
      </OverlayFooter>
    </ApiForm>
  );
}

export function GiveFeedbackButton({
  kpiId,
  checkin,
  periodLabel,
}: {
  kpiId: string;
  checkin: KpiCheckin;
  periodLabel: string;
}) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const { dirty, setDirty, opening } = useOpening(open);
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="pointer-coarse:h-11"
        aria-label={t`Give feedback for ${periodLabel}`}
        onClick={() => setOpen(true)}
        data-slot="give-feedback"
      >
        <MessageSquarePlusIcon aria-hidden="true" data-icon="inline-start" />
        {t`Feedback`}
      </Button>
      <ResponsiveDialog
        open={open}
        onClose={() => setOpen(false)}
        title={t`Give feedback`}
        description={periodLabel}
        dirty={dirty}
      >
        {open ? (
          <FeedbackForm
            key={opening}
            kpiId={kpiId}
            checkin={checkin}
            onClose={() => setOpen(false)}
            onDirty={setDirty}
          />
        ) : null}
      </ResponsiveDialog>
    </>
  );
}
