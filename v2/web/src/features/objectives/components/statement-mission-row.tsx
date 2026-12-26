import { Plural, useLingui } from "@lingui/react/macro";
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { GripVerticalIcon, Undo2Icon, XIcon } from "lucide-react";
import { useId, type KeyboardEvent, type RefObject } from "react";

import { fieldErrorMessage } from "@/api/field-messages";
import { Button } from "@/components/ui/button";
import { StatementTextarea } from "@/features/objectives/components/statement-textarea";
import type { DropEdge, HandleProps } from "@/features/objectives/components/use-mission-reorder";
import { MISSION_TEXT_MAX, MISSIONS_MAX } from "@/features/objectives/missions";
import {
  textLength,
  type DraftMission,
  type MissionIssue,
  type MissionNotice,
} from "@/features/objectives/statement-draft";
import { FieldErrorMessage } from "@/shared/forms/field-error-message";
import { isNearLimit, UsedLength } from "@/shared/forms/length-counter";
import { cn } from "@/shared/lib/utils";

const composingKeyCode = 229;

function isComposing(event: KeyboardEvent): boolean {
  return event.nativeEvent.isComposing || event.nativeEvent.keyCode === composingKeyCode;
}

const dropLine =
  "before:absolute before:inset-x-2 before:h-0.5 before:rounded-full before:bg-ring before:content-['']";

function Notice({ notice }: { notice: MissionNotice }) {
  const { t } = useLingui();
  switch (notice.kind) {
    case "newer":
      return (
        <p className="text-sm [overflow-wrap:anywhere] text-muted-foreground">
          <span className="font-medium text-foreground">{t`Latest text`}: </span>
          {notice.text}
        </p>
      );
    case "added":
      return <p className="text-sm text-muted-foreground">{t`Added by someone else`}</p>;
    case "archived-elsewhere":
      return (
        <p className="text-sm text-muted-foreground">
          {t`Archived by someone else · Saved as a new mission`}
        </p>
      );
  }
}

export function MissionRow({
  row,
  number,
  textRef,
  issue,
  serverIssue,
  objectiveCount,
  year,
  reorderHintId,
  dragging,
  dropEdge,
  handleProps,
  onMove,
  onText,
  onAddBelow,
  onSave,
  onPaste,
  onDiscard,
  onRestore,
}: {
  row: DraftMission;
  number: number | undefined;
  textRef: RefObject<HTMLTextAreaElement | null> | undefined;
  issue: MissionIssue | undefined;
  serverIssue: string | undefined;
  objectiveCount: number | undefined;
  year: number;
  reorderHintId: string;
  dragging: boolean;
  dropEdge: DropEdge;
  handleProps: HandleProps;
  onMove: (step: -1 | 1) => void;
  onText: (text: string) => void;
  onAddBelow: () => void;
  onSave: () => void;
  onPaste: (text: string, replacesWholeText: boolean) => boolean;
  onDiscard: () => void;
  onRestore: () => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const messagesId = useId();
  const position = number ?? "";
  const length = textLength(row.text);
  const issueText: Record<MissionIssue, string> = {
    empty: t`Enter the mission text`,
    too_long: t`Shorten the mission`,
    too_many: t`At most ${MISSIONS_MAX} missions`,
  };
  const error = issue
    ? issueText[issue]
    : serverIssue
      ? i18n._(fieldErrorMessage(serverIssue))
      : null;
  const objectives = objectiveCount ?? 0;

  const onTextKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (isComposing(event)) return;
    if (event.key === "Enter") {
      event.preventDefault();
      if (event.metaKey || event.ctrlKey) onSave();
      else onAddBelow();
      return;
    }
    if (event.key === "Backspace" && row.id === null && row.text === "") {
      event.preventDefault();
      onDiscard();
    }
  };

  return (
    <li
      data-mission-key={row.key}
      className={cn(
        "relative grid grid-cols-[2.25rem_1.25rem_minmax(0,1fr)_2.25rem] items-start gap-x-1 pointer-coarse:grid-cols-[2.75rem_1.25rem_minmax(0,1fr)_2.75rem] pointer-coarse:gap-x-0.5",
        dragging && "opacity-50",
        dropEdge && dropLine,
        dropEdge === "before" && "before:-top-1.5",
        dropEdge === "after" && "before:-bottom-1.5",
      )}
    >
      {row.archived ? (
        <span />
      ) : (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          data-mission-handle=""
          data-base-ui-swipe-ignore=""
          aria-label={t`Move mission ${position}`}
          aria-describedby={reorderHintId}
          className="cursor-grab touch-none text-muted-foreground active:cursor-grabbing"
          {...handleProps}
          onKeyDown={(event) => {
            handleProps.onKeyDown(event);
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
            event.preventDefault();
            onMove(event.key === "ArrowUp" ? -1 : 1);
          }}
        >
          <GripVerticalIcon aria-hidden="true" />
        </Button>
      )}
      <span
        aria-hidden="true"
        className="pt-2 text-center font-numeric text-sm text-muted-foreground tabular-nums pointer-coarse:pt-3"
      >
        {number}
      </span>
      <div className="grid min-w-0 gap-1">
        <StatementTextarea
          ref={textRef}
          aria-label={row.archived ? t`Archived mission` : t`Mission ${position}`}
          aria-invalid={error !== null || undefined}
          aria-describedby={messagesId}
          readOnly={row.archived}
          className={cn(row.archived && "bg-transparent text-muted-foreground line-through")}
          value={row.text}
          onChange={(e) => onText(e.target.value)}
          onKeyDown={onTextKeyDown}
          onPaste={(e) => {
            const { selectionStart, selectionEnd, value } = e.currentTarget;
            const wholeText = selectionStart === 0 && selectionEnd === value.length;
            if (!row.archived && onPaste(e.clipboardData.getData("text"), wholeText))
              e.preventDefault();
          }}
        />
        <div id={messagesId} className="grid gap-1 empty:hidden">
          {error ? <FieldErrorMessage messages={[error]} /> : null}
          {!row.archived && isNearLimit(length, MISSION_TEXT_MAX) ? (
            <span className="text-end font-numeric text-xs tabular-nums">
              <UsedLength length={length} max={MISSION_TEXT_MAX} />
            </span>
          ) : null}
          {row.archived ? (
            <p className="text-sm text-muted-foreground">
              {t`Archived when you save`}
              {objectives > 0 ? (
                <>
                  {" · "}
                  <span className="font-numeric tabular-nums">
                    <Plural
                      value={objectives}
                      one={`# objective in ${year}`}
                      other={`# objectives in ${year}`}
                    />
                  </span>
                </>
              ) : null}
            </p>
          ) : null}
          {row.notice ? <Notice notice={row.notice} /> : null}
        </div>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="text-muted-foreground"
        aria-label={
          row.archived
            ? t`Restore mission`
            : row.id === null
              ? t`Remove mission ${position}`
              : t`Archive mission ${position}`
        }
        onClick={row.archived ? onRestore : onDiscard}
      >
        {row.archived ? <Undo2Icon aria-hidden="true" /> : <XIcon aria-hidden="true" />}
      </Button>
    </li>
  );
}
