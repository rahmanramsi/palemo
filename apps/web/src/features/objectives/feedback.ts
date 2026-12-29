import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useQueryClient } from "@tanstack/react-query";

import {
  createKpiCheckinFeedback,
  getGetKpiQueryKey,
  getListKpiCheckinFeedbackQueryKey,
  getListKpiCheckinsQueryKey,
  useListKpiCheckinFeedback,
} from "@/api/generated/endpoints/kpis/kpis";
import type { KpiFeedbackInput } from "@/api/generated/model/kpiFeedbackInput";
import type { KpiFeedbackKind } from "@/api/generated/model/kpiFeedbackKind";
import { useIdempotentAction } from "@/shared/forms/use-idempotency-key";

export const FEEDBACK_NOTE_MAX = 1000;

export const feedbackKindLabels: Record<KpiFeedbackKind, MessageDescriptor> = {
  evidence_missing: msg`Evidence missing`,
  note: msg`Note`,
};

export function useCheckinFeedback(kpiId: string, checkinId: string, enabled = true) {
  return useListKpiCheckinFeedback(kpiId, checkinId, { query: { enabled } });
}

export function useGiveFeedback(kpiId: string, checkinId: string) {
  const queryClient = useQueryClient();
  return useIdempotentAction(async (input: KpiFeedbackInput, key) => {
    const created = await createKpiCheckinFeedback(kpiId, checkinId, input, {
      "Idempotency-Key": key,
    });
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: getListKpiCheckinFeedbackQueryKey(kpiId, checkinId),
      }),
      queryClient.invalidateQueries({ queryKey: getGetKpiQueryKey(kpiId) }),
      queryClient.invalidateQueries({ queryKey: getListKpiCheckinsQueryKey(kpiId) }),
    ]);
    return created;
  });
}
