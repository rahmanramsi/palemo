// Lazy chunk: decision form (J-V2). POST /reviews/{id}/decision with an Idempotency-Key. The notes
// field sits in the main column; the decision buttons (Approve / Request revision / Reject) are in
// the page's sticky decision bar (D-11), which calls the `bridge`. Notes are required
// for "request revision" and "reject": a missing note focuses the field with its error.
// Approve and reject ask for confirmation (UX §6.4, D-10, F-r5-001); the dialog says that the next
// pending review opens. 409 review_already_decided → the page explains that
// someone else decided first and shows their decision. After a decision the page moves on to the
// next pending review (or the empty queue) and announces "<decision>. N remaining." (UX §5.2).
import { useLingui } from "@lingui/react/macro";
import { useForm, useStore } from "@tanstack/react-form";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { isApiError, isProblem } from "@/api/client";
import { getListMyReviewsQueryOptions } from "@/api/generated/endpoints/me/me";
import { getGetReviewQueryOptions } from "@/api/generated/endpoints/reviews/reviews";
import type { ReviewDecision } from "@/api/generated/model/reviewDecision";
import type { ReviewQueueItem } from "@/api/generated/model/reviewQueueItem";
import { meQueryOptions } from "@/app/session";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast-manager";
import { announceDecision } from "@/features/reviews/components/decision-announcement";
import type { DecisionBridge } from "@/features/reviews/components/review-decision-area";
import { useDecide, type DecisionPayload } from "@/features/reviews/mutations";
import { decisionFormSchema, NOTES_MAX, type DecisionFormValues } from "@/features/reviews/schemas";
import { ApiForm } from "@/shared/forms/api-form";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { FormField } from "@/shared/forms/form-field";
import { LengthCounter } from "@/shared/forms/length-counter";
import {
  apiFormOptions,
  useApiFormErrors,
  useUnsavedChanges,
} from "@/shared/forms/use-api-form-errors";
import { PAGE_HEADING_ID } from "@/shared/components/page";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";
import { DiscardChangesGuard } from "@/shared/overlays/discard-guard";
import { skipNextDiscardGuard } from "@/shared/overlays/use-overlay-param";

/**
 * After a decision: the fresh pending queue (same cache entry as the queue page's first page) and
 * the fresh `/me` count (also updates the nav badge). The next review is the oldest other pending
 * one; it is loaded before navigating so its heading exists when focus moves there.
 */
async function nextPending(queryClient: QueryClient, decidedId: string) {
  const [list, me] = await Promise.all([
    queryClient.fetchQuery({
      ...getListMyReviewsQueryOptions({ status: "pending" }),
      staleTime: 0,
    }),
    queryClient.fetchQuery({ ...meQueryOptions, staleTime: 0 }).catch(() => null),
  ]);
  const rest = list.items.filter((item) => item.id !== decidedId);
  const count = me?.pending_reviews_count;
  const next = rest[0];
  if (next) await queryClient.prefetchQuery(getGetReviewQueryOptions(next.id));
  return {
    next,
    remaining: typeof count === "number" && count >= rest.length ? count : rest.length,
  };
}

export default function ReviewDecisionForm({
  review,
  bridge,
  onDecided,
  onLostRace,
}: {
  review: ReviewQueueItem;
  /** Filled while mounted: the decision bar's buttons call it. */
  bridge: DecisionBridge;
  onDecided: () => void;
  onLostRace: () => void;
}) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const errors = useApiFormErrors();
  const { decide, refresh } = useDecide(review);
  const [confirming, setConfirming] = useState<DecisionPayload | null>(null);
  const [deciding, setDeciding] = useState(false);
  const taskTitle = review.task.title;
  // Kept while the dialog closes, so its text does not switch mid-animation.
  const [lastConfirm, setLastConfirm] = useState<ReviewDecision>("approve");
  const approving = (confirming?.decision ?? lastConfirm) === "approve";

  const run = async (payload: DecisionPayload) => {
    errors.clear();
    // Built before `try`: the React Compiler skips conditionals inside try/catch.
    const done =
      payload.decision === "approve"
        ? t`Task approved`
        : payload.decision === "reject"
          ? t`Task rejected`
          : t`Revision requested`;
    try {
      await decide(payload);
    } catch (e) {
      if (isProblem(e, "review_already_decided")) {
        onLostRace();
        void refresh();
        return;
      }
      // 404: deleted or no longer readable; 403: no longer eligible → refresh what is shown.
      if (isApiError(e) && (e.status === 404 || e.status === 403)) void refresh();
      errors.handleError(form, e);
      return;
    }
    await moveOn(done);
  };

  // Next pending review, or the queue (its empty state) when none is left. If loading the queue
  // fails, stay here and show the recorded decision as before.
  const moveOn = async (done: string) => {
    let target: Awaited<ReturnType<typeof nextPending>>;
    try {
      target = await nextPending(queryClient, review.id);
    } catch {
      toast.add({ type: "success", title: done });
      onDecided();
      return;
    }
    const { next, remaining } = target;
    // The form is still dirty while onSubmit runs (approve, revision).
    skipNextDiscardGuard();
    await (next
      ? navigate({ to: "/reviews/$reviewId", params: { reviewId: next.id } })
      : navigate({ to: "/reviews" }));
    announceDecision(`${done}. ${t`${remaining} remaining.`}`);
    requestAnimationFrame(() => document.getElementById(PAGE_HEADING_ID)?.focus());
  };

  const form = useForm({
    ...apiFormOptions,
    defaultValues: { decision: "", notes: "" } as DecisionFormValues,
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
  const dirty = useUnsavedChanges(form, errors);
  const submitting = useStore(form.store, (s) => s.isSubmitting);
  const busy = submitting || deciding;

  // The bar picks the decision and submits; the schema then requires notes for revision/reject.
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
        <DiscardChangesGuard dirty={dirty} />
        <FormErrorAlert
          error={errors.error}
          unmappedFieldErrors={errors.unmappedFieldErrors}
          title={t`Decision couldn’t be saved`}
        />
        <form.Field name="notes">
          {(field) => (
            <FormField
              field={field}
              label={t`Notes for the assignee`}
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
            ? t`The task is marked done. The next pending review opens.`
            : t`The task is closed and can’t be resubmitted. The next pending review opens.`
        }
        confirmLabel={approving ? t`Approve task` : t`Reject task`}
        cancelLabel={t`Cancel`}
        destructive={!approving}
        pending={deciding}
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
