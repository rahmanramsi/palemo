import { useLingui } from "@lingui/react/macro";
import { useForm, useStore } from "@tanstack/react-form";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { isApiError, isProblem } from "@/api/client";
import { getListMyReviewsQueryOptions } from "@/api/generated/endpoints/me/me";
import { getGetTaskQueryOptions } from "@/api/generated/endpoints/tasks/tasks";
import type { Review } from "@/api/generated/model/review";
import type { ReviewDecision } from "@/api/generated/model/reviewDecision";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { meQueryOptions } from "@/app/session";
import { toast } from "@/components/ui/toast-manager";
import {
  announceDecisionOnNextPage,
  useDecisionDoneText,
} from "@/features/reviews/components/decision-announcement";
import { CONVERSATION_HEADING_ID } from "@/features/collaboration/conversation";
import { isNoteTooLong, noteOrNull } from "@/features/reviews/components/review-note-field";
import type { TaskDecision } from "@/features/reviews/decision-context";
import { nextInQueue } from "@/features/reviews/decision-model";
import {
  useDecide,
  useOfferDecisionUndo,
  type DecisionPayload,
} from "@/features/reviews/mutations";
import { decisionFormSchema, NOTES_MAX, type DecisionFormValues } from "@/features/reviews/schemas";
import { MarkdownEditor } from "@/shared/editor/markdown-editor";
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

const focusConversation = () =>
  afterDialogReturnsFocus(() => document.getElementById(CONVERSATION_HEADING_ID)?.focus());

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
  const staysOnTask = useSearch({ strict: false, select: (search) => search.from !== "reviews" });
  const errors = useApiFormErrors();
  const { decide, refresh } = useDecide(task, review.id);
  const offerUndo = useOfferDecisionUndo();
  const [confirming, setConfirming] = useState<DecisionPayload | null>(null);
  const [deciding, setDeciding] = useState(false);
  const leaving = useRef(false);
  const taskTitle = task.title;

  const doneText = useDecisionDoneText();

  const running = useRef(false);
  const run = async (payload: DecisionPayload, undoable = false) => {
    if (running.current) return;
    running.current = true;
    try {
      await save(payload, undoable);
    } finally {
      running.current = false;
    }
  };

  const save = async (payload: DecisionPayload, undoable: boolean) => {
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
    await (staysOnTask ? stay(payload.decision, undoable) : moveOn(payload.decision, undoable));
  };

  const closeForm = () => {
    leaving.current = true;
    flushSync(() => {
      reportDraft({ review, notes: "", confirming: false });
      hold(null);
    });
  };

  const reportDone = (decision: ReviewDecision, undoable: boolean, remaining = 0) => {
    const title = doneText(decision, taskTitle);
    if (!undoable) {
      toast.add({ type: "success", title });
      return;
    }
    offerUndo({
      task,
      reviewId: review.id,
      title,
      description: remaining > 0 ? t`${remaining} remaining` : undefined,
    });
  };

  const stay = (decision: ReviewDecision, undoable: boolean) => {
    reportDone(decision, undoable);
    closeForm();
    focusConversation();
  };

  const moveOn = async (decision: ReviewDecision, undoable: boolean) => {
    let target: Awaited<ReturnType<typeof nextPending>>;
    try {
      target = await nextPending(queryClient, review.id);
    } catch {
      stay(decision, undoable);
      return;
    }
    const { nextTaskId, remaining } = target;
    closeForm();
    if (undoable) reportDone(decision, true, remaining);
    else announceDecisionOnNextPage({ taskId: task.id, taskTitle, decision, remaining });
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
      const payload: DecisionPayload = {
        decision: value.decision as ReviewDecision,
        notes: noteOrNull(value.notes),
      };
      if (payload.decision === "reject") {
        setConfirming(payload);
        return;
      }
      await run(payload, true);
    },
  });
  const notes = useStore(form.store, (s) => s.values.notes);
  const dirty = noteOrNull(notes) !== null;
  const awaitingConfirm = confirming !== null;
  useEffect(() => {
    if (!leaving.current) reportDraft({ review, notes, confirming: awaitingConfirm });
  }, [reportDraft, review, notes, awaitingConfirm]);
  useReportUnsavedText(dirty);
  const submitting = useStore(form.store, (s) => s.isSubmitting);
  const busy = submitting || deciding;
  const approveNow = useEffectEvent(() => {
    if (busy) return;
    if (isNoteTooLong(notes)) {
      errors.focusFirstInvalid();
      return;
    }
    setDeciding(true);
    void run({ decision: "approve", notes: noteOrNull(notes) }, true).finally(() =>
      setDeciding(false),
    );
  });

  useEffect(() => {
    bridge.set({
      busy,
      approveNow: () => approveNow(),
      choose: (decision) => {
        if (busy) return;
        form.setFieldValue("decision", decision);
        if (noteOrNull(form.getFieldValue("notes")) === null) form.setFieldValue("notes", "");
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
                <MarkdownEditor
                  {...control}
                  variant="compact"
                  readOnly={busy}
                  maxLength={NOTES_MAX}
                  value={field.state.value}
                  onChange={field.handleChange}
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
        title={t`Reject task “${taskTitle}”?`}
        description={t`The task is closed`}
        confirmLabel={t`Reject task`}
        cancelLabel={t`Cancel`}
        destructive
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
