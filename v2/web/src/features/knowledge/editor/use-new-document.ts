import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

import { loadProblemMessages, problemMessage } from "@/api/problem-messages";
import { useActiveDivisionId } from "@/app/active-division";
import { toast } from "@/components/ui/toast-manager";
import { createFromWordFile } from "@/features/knowledge/editor/api";
import { templateKind, type DocumentTemplate } from "@/features/knowledge/editor/templates";
import { rememberNewImport, wordFileIssue } from "@/features/knowledge/editor/word-file";
import { useCreateKnowledge } from "@/features/knowledge/mutations";
import { useIdempotencyKey } from "@/shared/forms/use-idempotency-key";

export function useNewDocument() {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const create = useCreateKnowledge();
  const importKeys = useIdempotencyKey();
  const divisionId = useActiveDivisionId();
  const [pending, setPending] = useState<DocumentTemplate | "word" | null>(null);
  const importing = useRef<AbortController | null>(null);
  const cancelImport = () => importing.current?.abort();
  useEffect(() => () => importing.current?.abort(), []);

  const start = async (template: DocumentTemplate) => {
    if (pending || !divisionId) return false;
    setPending(template);
    try {
      const item = await create({
        division_id: divisionId,
        kind: templateKind[template],
        status: "draft",
      });
      await navigate({
        to: "/knowledge/$id",
        params: { id: item.id },
        search: template === "blank" ? {} : { template },
      });
      return true;
    } catch (e) {
      toast.add({ type: "error", title: i18n._(problemMessage(e)) });
      return false;
    } finally {
      setPending(null);
    }
  };

  const importWord = async (file: File) => {
    if (pending || !divisionId) return;
    const issue = wordFileIssue(file);
    if (issue) {
      toast.add({ type: "error", title: i18n._(issue) });
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    importing.current = controller;
    setPending("word");
    const { name, size, lastModified } = file;
    const key = importKeys.keyFor({ divisionId, name, size, lastModified });
    try {
      const item = await createFromWordFile(queryClient, divisionId, file, key, signal);
      importKeys.reset();
      if (signal.aborted) return;
      const losses = item.document?.conversion?.losses ?? [];
      if (losses.length > 0) rememberNewImport(queryClient, item.id, losses);
      else toast.add({ type: "success", title: t`Word file imported` });
      await navigate({ to: "/knowledge/$id", params: { id: item.id } });
    } catch (e) {
      if (signal.aborted) return;
      await loadProblemMessages();
      toast.add({ type: "error", title: i18n._(problemMessage(e)) });
    } finally {
      setPending(null);
    }
  };

  return { start, importWord, cancelImport, pending };
}
