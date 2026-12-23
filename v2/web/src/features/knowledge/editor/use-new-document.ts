import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";

import { problemMessage } from "@/api/problem-messages";
import { useActiveDivisionId } from "@/app/active-division";
import { toast } from "@/components/ui/toast-manager";
import { templateKind, type DocumentTemplate } from "@/features/knowledge/editor/templates";
import { useCreateKnowledge } from "@/features/knowledge/mutations";

export function useNewDocument() {
  const { i18n } = useLinguiRuntime();
  const navigate = useNavigate();
  const create = useCreateKnowledge();
  const divisionId = useActiveDivisionId();
  const [pending, setPending] = useState<DocumentTemplate | null>(null);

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

  return { start, pending };
}
