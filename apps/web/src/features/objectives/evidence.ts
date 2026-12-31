import { useQueryClient } from "@tanstack/react-query";

import {
  createKpiCheckinEvidenceLink,
  deleteKpiCheckinEvidence,
  getGetKpiQueryKey,
  getListKpiCheckinEvidenceQueryKey,
  getListKpiCheckinEvidenceUrl,
  getListKpiCheckinsQueryKey,
  useListKpiCheckinEvidence,
} from "@/api/generated/endpoints/kpis/kpis";
import type { KpiEvidenceLinkInput } from "@/api/generated/model/kpiEvidenceLinkInput";
import type { UploadRules } from "@/shared/lib/upload";

export const EVIDENCE_MAX = 10;
export const EVIDENCE_TITLE_MAX = 200;
export const EVIDENCE_URL_MAX = 2048;

export const fallbackEvidenceRules: UploadRules = {
  max_bytes: 26_214_400,
  extensions: [".jpg", ".jpeg", ".png", ".webp", ".pdf", ".docx", ".xlsx", ".pptx", ".csv"],
};

export function evidenceFilesUrl(kpiId: string, checkinId: string): string {
  return `${getListKpiCheckinEvidenceUrl(kpiId, checkinId)}/files`;
}

export function evidenceFileUrl(kpiId: string, checkinId: string, evidenceId: string): string {
  return `${getListKpiCheckinEvidenceUrl(kpiId, checkinId)}/${evidenceId}/file`;
}

export function useCheckinEvidence(kpiId: string, checkinId: string, enabled = true) {
  return useListKpiCheckinEvidence(kpiId, checkinId, { query: { enabled } });
}

export function useRefreshEvidence(kpiId: string) {
  const queryClient = useQueryClient();
  return (checkinId: string) =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: getListKpiCheckinEvidenceQueryKey(kpiId, checkinId),
      }),
      queryClient.invalidateQueries({ queryKey: getGetKpiQueryKey(kpiId) }),
      queryClient.invalidateQueries({ queryKey: getListKpiCheckinsQueryKey(kpiId) }),
    ]);
}

export function addEvidenceLink(
  kpiId: string,
  checkinId: string,
  input: KpiEvidenceLinkInput,
  idempotencyKey: string,
) {
  return createKpiCheckinEvidenceLink(kpiId, checkinId, input, {
    "Idempotency-Key": idempotencyKey,
  });
}

export function removeEvidence(kpiId: string, checkinId: string, evidenceId: string) {
  return deleteKpiCheckinEvidence(kpiId, checkinId, evidenceId);
}
