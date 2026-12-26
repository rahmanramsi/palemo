import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type RefObject } from "react";

import type { KnowledgeConversionLoss } from "@/api/generated/model/knowledgeConversionLoss";
import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import { problemMessage } from "@/api/problem-messages";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast-manager";
import { lossLabel } from "@/features/knowledge/canvas/page/conversion-losses";
import { importWordFile } from "@/features/knowledge/editor/api";
import type { SessionControls } from "@/features/knowledge/editor/document-screen-parts";
import {
  forgetNewImport,
  newImportLosses,
  wordFileIssue,
} from "@/features/knowledge/editor/word-file";
import { useFormat } from "@/shared/lib/format";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";
import { OverlayBody, OverlayFooter } from "@/shared/overlays/overlay-layout";
import { ResponsiveDialog } from "@/shared/overlays/responsive-dialog";

export type WordImport =
  | { step: "confirm"; file: File }
  | { step: "running"; file: File }
  | { step: "done"; losses: readonly KnowledgeConversionLoss[] };

export function useWordImport({
  itemId,
  session,
  onImported,
}: {
  itemId: string;
  session: SessionControls;
  onImported: (item: KnowledgeDetail) => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const queryClient = useQueryClient();
  const [state, setState] = useState<WordImport | null>(() => {
    const losses = newImportLosses(queryClient, itemId);
    return losses.length > 0 ? { step: "done", losses } : null;
  });
  useEffect(() => forgetNewImport(queryClient, itemId), [queryClient, itemId]);

  const run = async (file: File) => {
    setState({ step: "running", file });
    try {
      await session.flushOrThrow();
      const item = await session.enqueue(() => importWordFile(queryClient, session.latest(), file));
      onImported(item);
      const losses = item.document?.conversion?.losses ?? [];
      setState(losses.length > 0 ? { step: "done", losses } : null);
      if (losses.length === 0) toast.add({ type: "success", title: t`Word file imported` });
    } catch (e) {
      setState(null);
      toast.add({ type: "error", title: i18n._(problemMessage(e)) });
    }
  };

  const choose = (file: File, replaces: boolean) => {
    const issue = wordFileIssue(file);
    if (issue) toast.add({ type: "error", title: i18n._(issue) });
    else if (replaces) setState({ step: "confirm", file });
    else void run(file);
  };

  return { state, choose, run, close: () => setState(null) };
}

function LossList({
  title,
  losses,
}: {
  title: string;
  losses: readonly KnowledgeConversionLoss[];
}) {
  const { i18n } = useLinguiRuntime();
  const format = useFormat();
  if (losses.length === 0) return null;
  return (
    <section className="grid gap-1">
      <h3 className="text-sm font-medium">{title}</h3>
      <ul className="grid divide-y text-sm">
        {losses.map((loss) => (
          <li key={loss.code} className="flex min-h-9 items-center justify-between gap-4 py-1">
            <span className="min-w-0 [overflow-wrap:anywhere]">{i18n._(lossLabel(loss.code))}</span>
            <span className="font-numeric text-muted-foreground tabular-nums">
              {format.number(loss.count)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function WordImportDialogs({
  state,
  finalFocus,
  onConfirm,
  onClose,
}: {
  state: WordImport | null;
  finalFocus: RefObject<HTMLElement | null>;
  onConfirm: (file: File) => void;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const [shown, setShown] = useState<WordImport | null>(state);
  const [confirmed, setConfirmed] = useState(false);
  if (state && state !== shown) {
    if (state.step === "confirm") setConfirmed(true);
    if (state.step === "done") setConfirmed(false);
    setShown(state);
  }
  const file = shown && shown.step !== "done" ? shown.file : null;
  const losses = shown?.step === "done" ? shown.losses : [];
  const running = state?.step === "running";
  return (
    <>
      <ConfirmDialog
        open={state?.step === "confirm" || (running && confirmed)}
        onOpenChange={(open) => {
          if (!open && !running) onClose();
        }}
        title={t`Replace this document?`}
        description={
          <span className="grid gap-1">
            <span className="block [overflow-wrap:anywhere]">{file?.name}</span>
            <span className="block">{t`Current text stays in version history`}</span>
          </span>
        }
        confirmLabel={t`Import and replace`}
        pending={running}
        onConfirm={() => {
          if (file) onConfirm(file);
        }}
      />
      <ResponsiveDialog
        open={state?.step === "done"}
        onClose={onClose}
        finalFocus={finalFocus}
        title={t`Word file imported`}
      >
        <OverlayBody>
          <div className="grid gap-4" data-slot="conversion-losses">
            <LossList title={t`Changed`} losses={losses.filter((l) => l.effect === "changed")} />
            <LossList title={t`Left out`} losses={losses.filter((l) => l.effect === "lost")} />
          </div>
        </OverlayBody>
        <OverlayFooter>
          <Button type="button" onClick={onClose}>
            {t`Close`}
          </Button>
        </OverlayFooter>
      </ResponsiveDialog>
    </>
  );
}
