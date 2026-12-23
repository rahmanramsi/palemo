import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useEffect, useId, useState } from "react";

import { problemMessage } from "@/api/problem-messages";
import { toast } from "@/components/ui/toast-manager";
import { EvidenceKnowledgeSelect } from "@/features/objectives/components/evidence-knowledge-select";
import { useRemoteSearch } from "@/shared/pickers/remote-select";

export default function EvidenceKnowledgePopup({
  divisionId,
  excludeIds,
  onPick,
  onClose,
}: {
  divisionId: string;
  excludeIds: readonly string[];
  onPick: (knowledgeId: string, title: string) => Promise<void>;
  onClose: () => void;
}) {
  const { i18n } = useLinguiRuntime();
  const id = useId();
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const search = useRemoteSearch(undefined, undefined);
  const { setOpen, drawer } = search;

  useEffect(() => {
    if (!drawer) document.getElementById(id)?.focus();
    setOpen(true);
  }, [id, drawer, setOpen]);

  const pick = (picked: { id: string; title: string } | null) => {
    if (!picked || busy) return;
    setError(null);
    setBusy(true);
    onPick(picked.id, picked.title)
      .then(
        () => {
          if (!drawer) onClose();
        },
        (e: unknown) => {
          if (drawer) toast.add({ type: "error", title: i18n._(problemMessage(e)) });
          else setError(e);
        },
      )
      .finally(() => setBusy(false));
  };

  const select = (
    <EvidenceKnowledgeSelect
      id={id}
      search={
        drawer
          ? {
              ...search,
              setOpen: (next) => {
                setOpen(next);
                if (!next) onClose();
              },
            }
          : search
      }
      divisionId={divisionId}
      excludeIds={excludeIds}
      disabled={busy}
      invalid={error !== null}
      onPick={pick}
    />
  );

  if (drawer) {
    return (
      <div className="sr-only" inert>
        {select}
      </div>
    );
  }

  return (
    <div
      className="grid gap-2"
      aria-busy={busy || undefined}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || search.open) return;
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
    >
      {select}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {i18n._(problemMessage(error))}
        </p>
      ) : null}
    </div>
  );
}
