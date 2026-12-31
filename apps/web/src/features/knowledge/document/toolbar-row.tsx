import type { Editor } from "@tiptap/core";
import { useLingui } from "@lingui/react/macro";
import { HistoryIcon, MessageSquareIcon, SearchIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { DocumentToolbar } from "@/features/knowledge/document/editor";
import type { PanelName } from "@/features/knowledge/document/panels/side-panel";
import { NotSaved, type SaveStatus } from "@/features/knowledge/document/save-state";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

export function ToolbarRow({
  editor,
  editable,
  locked,
  panel,
  finding,
  openComments,
  status,
  savedAt,
  onPanel,
  onFind,
  onRetry,
}: {
  editor: Editor | null;
  editable: boolean;
  locked: boolean;
  panel: PanelName | null;
  finding: boolean;
  openComments: number;
  status: SaveStatus;
  savedAt: string;
  onPanel: (panel: PanelName) => void;
  onFind: () => void;
  onRetry: () => void;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const time = format.moment(savedAt, new Date());
  return (
    <div className="flex h-12 shrink-0 items-center gap-1 border-b px-3">
      {editor && editable ? (
        <div inert={locked} className="flex min-w-0 flex-1">
          <DocumentToolbar editor={editor} className="min-w-0 flex-1" />
        </div>
      ) : (
        <span className="flex-1" />
      )}
      <div className="ms-auto flex shrink-0 items-center gap-0.5">
        {status === "failed" ? <NotSaved onRetry={onRetry} /> : null}
        <Button
          type="button"
          variant="ghost"
          aria-pressed={panel === "comments"}
          className="gap-1.5 px-2 font-normal aria-pressed:bg-muted pointer-coarse:h-11"
          onClick={() => onPanel("comments")}
        >
          <MessageSquareIcon aria-hidden="true" />
          <span className="@max-4xl:sr-only">{t`Comments`}</span>
          <span
            className={cn(
              "min-w-2 text-muted-foreground tabular-nums",
              openComments === 0 && "invisible",
            )}
          >
            {openComments}
          </span>
        </Button>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={t`Version history`}
                aria-pressed={panel === "history"}
                className="aria-pressed:bg-muted pointer-coarse:size-11"
                onClick={() => onPanel("history")}
              />
            }
          >
            <HistoryIcon aria-hidden="true" />
          </TooltipTrigger>
          <TooltipContent side="bottom">
            {t`Version history`}
            <span className="opacity-70">
              {status === "saving"
                ? t`Saving…`
                : status === "failed"
                  ? t`Not saved`
                  : t`Saved ${time}`}
            </span>
          </TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={t`Find in document`}
                aria-pressed={finding}
                className="aria-pressed:bg-muted pointer-coarse:size-11"
                onClick={onFind}
              />
            }
          >
            <SearchIcon aria-hidden="true" />
          </TooltipTrigger>
          <TooltipContent side="bottom">{t`Find in document`}</TooltipContent>
        </Tooltip>
      </div>
    </div>
  );
}
