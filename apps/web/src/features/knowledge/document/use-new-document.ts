import { useLingui } from "@lingui/react";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";

import { useActiveDivisionId } from "@/app/active-division";
import { loadDocumentScreen } from "@/features/knowledge/document/prefetch";
import { useCreateKnowledge } from "@/features/knowledge/mutations";
import { showErrorToast } from "@/shared/async/action-error-toast";

export function useNewDocument() {
  const { i18n } = useLingui();
  const navigate = useNavigate();
  const createKnowledge = useCreateKnowledge();
  const divisionId = useActiveDivisionId();
  const [pending, setPending] = useState(false);

  const create = async () => {
    if (pending || !divisionId) return;
    setPending(true);
    void loadDocumentScreen();
    try {
      const item = await createKnowledge({
        division_id: divisionId,
        kind: "note",
        status: "draft",
      });
      await navigate({ to: "/knowledge/$id", params: { id: item.id } });
    } catch (error) {
      showErrorToast(i18n, error);
    } finally {
      setPending(false);
    }
  };

  return { create, pending };
}
