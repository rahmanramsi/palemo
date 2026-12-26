import { useLingui } from "@lingui/react/macro";
import { useForm, useStore } from "@tanstack/react-form";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { isApiError, isProblem } from "@/api/client";
import { getListMyReviewsQueryOptions } from "@/api/generated/endpoints/me/me";
import { getGetTaskQueryOptions } from "@/api/generated/endpoints/tasks/tasks";
import type { Review } from "@/api/generated/model/review";
import type { ReviewDecision } from "@/api/generated/model/reviewDecision";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { meQueryOptions } from "@/app/session";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast-manager";
import {
  announceDecisionOnNextPage,
  useDecisionDoneText,
} from "@/features/reviews/components/decision-announcement";
import { TASK_REVIEWS_HEADING_ID } from "@/features/reviews/components/task-review-panel";
import type { TaskDecision } from "@/features/reviews/decision-context";
import { nextInQueue } from "@/features/reviews/decision-model";
import { useDecide, type DecisionPayload } from "@/features/reviews/mutations";
import { decisionFormSchema, NOTES_MAX, type DecisionFormValues } from "@/features/reviews/schemas";
import { ApiForm } from "@/shared/forms/api-form";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { FormField } from "@/shared/forms/form-field";
import { LengthCounter } from "@/shared/forms/length-counter";
import { apiFormOptions, useApiFormErrors } from "@/shared/forms/use-api-form-errors";
import { PAGE_HEADING_ID } from "@/shared/components/page-heading-id";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";
import { useReportUnsavedText } from "@/shared/overlays/unsaved-text";

async function nextPending(queryClient: QueryClient, decidedId: string) {
  const divisionId = queryClient.getQueryData(meQueryOptions.queryKey)?.active_division_id;
  if (!divisionId) return { nextTaskId: null, remaining: 0 };
  const [list, me] = await Promise.all([
    queryClient.fetchQuery({
      ...getListMyReviewsQueryOptions({ division_id: divisionId, status: "pending" }),
      staleTime: 0,
    }),
    queryClient.fetchQuery({ ...meQueryOptions, staleTime: 0 }).catch(() => null),
  ]);
  const target = nextInQueue(list.items, decidedId, me?.pending_reviews_count);
  if (target.nextTaskId) {
    await queryClient.prefetchQuery(getGetTaskQueryOptions(target.nextTaskId));
  }
  return target;
}

const afterDialogReturnsFocus = (focus: () => void) =>
  requestAnimationFrame(() => requestAnimationFrame(focus));

const focusReviewHistory = () =>
  afterDialogReturnsFocus(() => document.getElementById(TASK_REVIEWS_HEADING_ID)?.focus());

export default function ReviewDecisionForm({
  task,
  review,
  decision: { bridge, hold, loseRace, draftOf, reportDraft },
}: {
  task: TaskDetail;
  review: Review;
  decision: TaskDecision;
}) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const staysOnTask = useLocation({ select: (l) => l.state.palemoOpenedFrom !== undefined });
  const errors = useApiFormErrors();
  const { decide, refresh } = useDecide(task, review.id);
  const [confirming, setConfirming] = useState<DecisionPayload | null>(null);
  const [deciding, setDeciding] = useState(false);
  const leaving = useRef(false);
  const taskTitle = task.title;
  const [lastConfirm, setLastConfirm] = useState<ReviewDecision>("approve");
  const approving = (confirming?.decision ?? lastConfirm) === "approve";

  const doneText = useDecisionDoneText();

  const run = async (payload: DecisionPayload) => {
    errors.clear();
    hold(review);
    try {
      await decide(payload);
    } catch (e) {
      if (isProblem(e, "review_already_decided")) {
        leaving.current = true;
        loseRace(review);
        void refresh();
        return;
      }
      hold(null);
      if (isApiError(e) && (e.status === 404 || e.status === 403)) void refresh();
      errors.handleError(form, e);
      return;
    }
    await (staysOnTask ? stay(payload.decision) : moveOn(payload.decision));
  };

  const closeForm = () => {
    leaving.current = true;
    flushSync(() => {
      reportDraft({ review, notes: "", confirming: false });
      hold(null);
    });
  };

  const stay = (decision: ReviewDecision) => {
    toast.add({ type: "success", title: doneText(decision, taskTitle) });
    closeForm();
    focusReviewHistory();
  };

  const moveOn = async (decision: ReviewDecision) => {
    let target: Awaited<ReturnType<typeof nextPending>>;
    try {
      target = await nextPending(queryClient, review.id);
    } catch {
      stay(decision);
      return;
    }
    const { nextTaskId, remaining } = target;
    closeForm();
    announceDecisionOnNextPage({ taskId: task.id, taskTitle, decision, remaining });
    await (nextTaskId
      ? navigate({
          to: "/tasks/$taskId",
          params: { taskId: nextTaskId },
          search: { from: "reviews" },
        })
      : navigate({ to: "/reviews" }));
    requestAnimationFrame(() => document.getElementById(PAGE_HEADING_ID)?.focus());
  };

  const [startNotes] = useState(() => draftOf(review.id)?.notes ?? "");
  const form = useForm({
    ...apiFormOptions,
    defaultValues: { decision: "", notes: startNotes } as DecisionFormValues,
    validators: { onChange: decisionFormSchema },
    onSubmitInvalid: errors.focusFirstInvalid,
    onSubmit: async ({ value }) => {
      const notes = value.notes.trim();
      const payload: DecisionPayload = {
        decision: value.decision as ReviewDecision,
        notes: notes === "" ? null : notes,
      };
      if (payload.decision === "reject" || payload.decision === "approve") {
        setLastConfirm(payload.decision);
        setConfirming(payload);
        return;
      }
      await run(payload);
    },
  });
  const notes = useStore(form.store, (s) => s.values.notes);
  const dirty = notes.trim() !== "";
  const awaitingConfirm = confirming !== null;
  useEffect(() => {
    if (!leaving.current) reportDraft({ review, notes, confirming: awaitingConfirm });
  }, [reportDraft, review, notes, awaitingConfirm]);
  useReportUnsavedText(dirty);
  const submitting = useStore(form.store, (s) => s.isSubmitting);
  const busy = submitting || deciding;

  useEffect(() => {
    bridge.set({
      busy,
      choose: (decision) => {
        if (busy) return;
        form.setFieldValue("decision", decision);
        void form.handleSubmit();
      },
    });
    return () => bridge.set(null);
  }, [bridge, busy, form]);

  return (
    <>
      <ApiForm form={form} formRef={errors.formRef} className="grid gap-4">
        <FormErrorAlert
          error={errors.error}
          unmappedFieldErrors={errors.unmappedFieldErrors}
          title={t`Decision couldn’t be saved`}
        />
        <form.Field name="notes">
          {(field) => (
            <FormField
              field={field}
              label={t`Notes for the PIC`}
              description={
                <>
                  {t`Required to request a revision or reject`}
                  <LengthCounter field={field} max={NOTES_MAX} />
                </>
              }
            >
              {(control) => (
                <Textarea
                  {...control}
                  size="md"
                  maxLength={NOTES_MAX}
                  value={field.state.value}
                  onChange={(e) => field.handleChange(e.target.value)}
                  onBlur={field.handleBlur}
                />
              )}
            </FormField>
          )}
        </form.Field>
      </ApiForm>
      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(open) => {
          if (!open && !deciding) setConfirming(null);
        }}
        title={approving ? t`Approve task “${taskTitle}”?` : t`Reject task “${taskTitle}”?`}
        description={
          approving
            ? staysOnTask
              ? t`The task is marked done.`
              : t`The task is marked done. The next pending review opens.`
            : staysOnTask
              ? t`The task is closed and can’t be resubmitted.`
              : t`The task is closed and can’t be resubmitted. The next pending review opens.`
        }
        confirmLabel={approving ? t`Approve task` : t`Reject task`}
        cancelLabel={t`Cancel`}
        destructive={!approving}
        pending={deciding}
        finalFocus={() => !leaving.current}
        onConfirm={() => {
          if (!confirming) return;
          setDeciding(true);
          void run(confirming).finally(() => {
            setDeciding(false);
            setConfirming(null);
          });
        }}
      />
    </>
  );
}
