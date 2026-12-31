import { useCallback, useRef, useState } from "react";

import { isProblem } from "@/api/errors";
import { getGetKpiUrl } from "@/api/generated/endpoints/kpis/kpis";
import type { KpiEvidence } from "@/api/generated/model/kpiEvidence";
import type { KpiEvidenceDraft } from "@/api/generated/model/kpiEvidenceDraft";
import type { KpiEvidenceLinkInput } from "@/api/generated/model/kpiEvidenceLinkInput";
import type { KpiEvidenceUpload } from "@/api/generated/model/kpiEvidenceUpload";
import { createIdempotencyKey } from "@/api/request-helpers";
import {
  addEvidenceLink,
  evidenceFilesUrl,
  useRefreshEvidence,
} from "@/features/objectives/evidence";
import { useUploadQueue, type UploadQueue } from "@/shared/uploads/use-upload-queue";

export type DraftLink = {
  id: string;
  key: string;
  input: KpiEvidenceLinkInput;
  label: string;
  error: unknown;
};

export type StagedFile = { fileId: string; name: string };

export type EvidenceDraft = {
  links: readonly DraftLink[];
  files: UploadQueue;
  staged: readonly StagedFile[];
  count: number;
  addLink: (input: KpiEvidenceLinkInput, label: string) => void;
  removeLink: (id: string) => void;
  removeStaged: (fileId: string) => void;
  flush: (checkinId: string) => Promise<number>;
  stage: () => Promise<{ evidence: KpiEvidenceDraft[]; failed: number }>;
  committed: (checkinId: string) => Promise<unknown>;
};

export function evidenceUploadsUrl(kpiId: string): string {
  return `${getGetKpiUrl(kpiId)}/evidence-uploads`;
}

function isStaged(result: KpiEvidence | KpiEvidenceUpload): result is KpiEvidenceUpload {
  return "file_id" in result && !("checkin_id" in result);
}

export function useEvidenceDraft(kpiId: string): EvidenceDraft {
  const refresh = useRefreshEvidence(kpiId);
  const [staged, setStaged] = useState<readonly StagedFile[]>([]);
  const stagedRef = useRef<readonly StagedFile[]>([]);
  const updateStaged = useCallback((next: readonly StagedFile[]) => {
    stagedRef.current = next;
    setStaged(next);
  }, []);
  const files = useUploadQueue((result: KpiEvidence | KpiEvidenceUpload) => {
    if (isStaged(result)) {
      updateStaged([...stagedRef.current, { fileId: result.file_id, name: result.file.name }]);
      return;
    }
    return refresh(result.checkin_id);
  });
  const [links, setLinks] = useState<readonly DraftLink[]>([]);
  const linksRef = useRef<readonly DraftLink[]>([]);
  const update = useCallback((next: readonly DraftLink[]) => {
    linksRef.current = next;
    setLinks(next);
  }, []);

  const addLink = useCallback(
    (input: KpiEvidenceLinkInput, label: string) =>
      update([
        ...linksRef.current,
        { id: createIdempotencyKey(), key: createIdempotencyKey(), input, label, error: null },
      ]),
    [update],
  );
  const removeLink = useCallback(
    (id: string) => update(linksRef.current.filter((link) => link.id !== id)),
    [update],
  );
  const removeStaged = useCallback(
    (fileId: string) => updateStaged(stagedRef.current.filter((f) => f.fileId !== fileId)),
    [updateStaged],
  );

  const retryFailed = () => {
    for (const entry of files.entries) {
      if (entry.status === "failed") files.retry(entry.id);
    }
  };

  const flush = async (checkinId: string): Promise<number> => {
    let failed = 0;
    for (const link of linksRef.current) {
      try {
        await addEvidenceLink(kpiId, checkinId, link.input, link.key);
        update(linksRef.current.filter((l) => l.id !== link.id));
      } catch (error) {
        if (isProblem(error, "evidence_duplicate")) {
          update(linksRef.current.filter((l) => l.id !== link.id));
          continue;
        }
        failed++;
        update(linksRef.current.map((l) => (l.id === link.id ? { ...l, error } : l)));
      }
    }
    retryFailed();
    failed += await files.run(evidenceFilesUrl(kpiId, checkinId));
    await refresh(checkinId);
    return failed;
  };

  const stage = async () => {
    retryFailed();
    const failed = await files.run(evidenceUploadsUrl(kpiId));
    const evidence: KpiEvidenceDraft[] = [
      ...linksRef.current.map((link) => ({ ...link.input })),
      ...stagedRef.current.map((f) => ({ kind: "file" as const, file_id: f.fileId })),
    ];
    return { evidence, failed };
  };

  const committed = (checkinId: string) => {
    update([]);
    updateStaged([]);
    return refresh(checkinId);
  };

  return {
    links,
    files,
    staged,
    count: links.length + files.entries.length + staged.length,
    addLink,
    removeLink,
    removeStaged,
    flush,
    stage,
    committed,
  };
}
