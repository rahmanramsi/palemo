import { useLingui } from "@lingui/react/macro";
import { useState } from "react";

import { isConflictError, isPreconditionRequiredError } from "@/api/client";
import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import type { DocumentSession } from "@/features/knowledge/editor/use-document-session";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";

const SAVES_BEFORE_ASKING = 3;

export type SaveOutcome = "saved" | "asked" | "unsaved";

type Session = Pick<DocumentSession<unknown>, "flushOrThrow" | "hasUnsaved" | "latest" | "discard">;

export function usePhoneEditing({ session, stop }: { session: Session; stop: () => void }) {
  const { t } = useLingui();
  const [asking, setAsking] = useState(false);

  const save = async (): Promise<SaveOutcome> => {
    try {
      for (let i = 0; i < SAVES_BEFORE_ASKING; i++) {
        await session.flushOrThrow();
        if (!session.hasUnsaved()) return "saved";
      }
    } catch (error) {
      if (isConflictError(error) || isPreconditionRequiredError(error)) return "asked";
    }
    return "unsaved";
  };

  const finish = async (): Promise<KnowledgeDetail | null> => {
    const outcome = await save();
    if (outcome === "saved") return session.latest();
    if (outcome === "unsaved") setAsking(true);
    return null;
  };

  const dialog = (
    <ConfirmDialog
      open={asking}
      onOpenChange={setAsking}
      title={t`Leave without saving?`}
      description={t`Latest changes aren’t saved yet.`}
      cancelLabel={t`Keep editing`}
      confirmLabel={t`Leave`}
      destructive
      onConfirm={() => {
        setAsking(false);
        session.discard();
        stop();
      }}
    />
  );

  return { save, finish, dialog };
}
