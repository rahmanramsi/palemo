import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { CheckIcon, Loader2Icon, PaperclipIcon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { isApiError } from "@/api/errors";
import { fieldErrorMessage } from "@/api/field-messages";
import { useGetKpi } from "@/api/generated/endpoints/kpis/kpis";
import { problemMessage } from "@/api/problem-messages";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { EntryInput } from "@/features/my-kpis/components/entry-input";
import { ValueWithUnit } from "@/features/my-kpis/components/entry-value";
import { readEntryNumber } from "@/features/my-kpis/entry-number";
import type { EntryProblem, EntryTarget } from "@/features/my-kpis/entry-state";
import type { EntrySheet } from "@/features/my-kpis/use-entry-sheet";
import { CheckinEvidence } from "@/features/objectives/components/checkin-evidence";
import { useEvidenceDraft } from "@/features/objectives/evidence-draft";
import { usePeriodText } from "@/features/objectives/kpi-list-queries";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

const NOTE_MAX = 1000;
const UNDER_INPUT_MAX = 30;

function useProblemText() {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  return (problem: EntryProblem): string | null => {
    switch (problem.kind) {
      case "taken":
      case "evidence_missing":
        return null;
      case "value_missing":
        return t`Enter the actual`;
      case "evidence_failed":
        return t`Actual not saved · Evidence couldn’t be uploaded`;
      case "several_columns":
        return t`Paste one column at a time`;
      case "request": {
        const { error } = problem;
        const field = isApiError(error) ? error.errors[0] : undefined;
        return i18n._(field ? fieldErrorMessage(field.code) : problemMessage(error));
      }
    }
  };
}

export function useEntry(target: EntryTarget, sheet: EntrySheet, stillDue: boolean) {
  const { t } = useLingui();
  const id = useId();
  const { locale } = useFormat();
  const periodText = usePeriodText();
  const problemText = useProblemText();
  const { key, kpi, period } = target;
  const draft = sheet.draftOf(key);
  const evidence = useEvidenceDraft(kpi.id);
  const { act, setEvidence } = sheet;
  useEffect(() => {
    setEvidence(key, evidence);
    return () => setEvidence(key, null);
  });
  const evidenceCount = evidence.count;
  const reported = draft?.evidenceCount ?? 0;
  useEffect(() => {
    if (evidenceCount !== reported) act({ type: "evidence", target, count: evidenceCount });
  });

  const phase = draft?.phase ?? "editing";
  const taken = draft?.problem?.kind === "taken";
  const mayBeRetried = draft?.problem?.kind === "request";
  const mayBeTaken = phase === "editing" && (taken || (!stillDue && !mayBeRetried));
  const latest = useGetKpi(kpi.id, { query: { enabled: mayBeTaken } });
  const theirs = mayBeTaken
    ? latest.data?.periods?.find((p) => p.period.start === period.start)?.checkin
    : undefined;
  const filledMeanwhile = Boolean(theirs) && !taken;
  useEffect(() => {
    if (filledMeanwhile) act({ type: "taken", key });
  });

  const [panelToggled, setPanelToggled] = useState(false);
  const { fillRequest } = sheet;
  const [seenFill, setSeenFill] = useState(fillRequest);
  if (fillRequest !== seenFill) {
    setSeenFill(fillRequest);
    if (fillRequest?.key === key) setPanelToggled(true);
  }
  const needsPanel =
    draft?.problem?.kind === "evidence_missing" || draft?.problem?.kind === "evidence_failed";
  if (needsPanel && !panelToggled) setPanelToggled(true);
  const panelOpen = panelToggled || needsPanel;
  const panelRef = useRef<HTMLDivElement>(null);
  const openedByClick = useRef(false);
  useEffect(() => {
    if (!openedByClick.current) return;
    openedByClick.current = false;
    panelRef.current?.scrollIntoView({ block: "nearest" });
  }, [panelOpen]);
  const text = draft?.text ?? "";
  const number = readEntryNumber(locale, text, kpi.unit);
  const unreadable = number.kind === "problem" && draft?.left === true;
  const problem = draft?.problem ? problemText(draft.problem) : null;
  const aboutInput =
    draft?.problem?.kind === "value_missing" ||
    draft?.problem?.kind === "several_columns" ||
    (draft?.problem?.kind === "request" && (problem?.length ?? 0) <= UNDER_INPUT_MAX);
  const example = new Intl.NumberFormat(locale).format(1234.5);
  const readValue =
    number.kind === "number" && number.ambiguous
      ? new Intl.NumberFormat(locale, { maximumFractionDigits: 6, useGrouping: false }).format(
          number.value,
        )
      : null;
  const unit = kpi.unit.trim();
  const readAs = unit === "%" ? `${readValue}%` : `${readValue} ${unit}`.trim();
  const inputError = unreadable
    ? number.problem === "range"
      ? t`Must be within ±1 trillion`
      : t`Enter a number, such as ${example}`
    : aboutInput
      ? problem
      : null;
  const failure = aboutInput ? null : problem;
  const lacksEvidence =
    kpi.evidence_required &&
    evidenceCount === 0 &&
    number.kind === "number" &&
    phase === "editing" &&
    !taken;
  const readText = readValue ? t`Read as ${readAs}` : null;

  const messageId = `${id}-message`;
  const problemId = `${id}-problem`;
  const name = kpi.name;
  const periodName = periodText(period.label, true);
  const describedBy = [
    inputError || readText || lacksEvidence ? messageId : null,
    failure || taken ? problemId : null,
  ].filter(Boolean);

  const input = (
    <div className="relative pb-4.5">
      <EntryInput
        entryKey={key}
        kpiName={name}
        period={period}
        unit={unit}
        value={text}
        readOnly={phase !== "editing"}
        invalid={inputError !== null || problem !== null || taken}
        describedBy={describedBy.length > 0 ? describedBy.join(" ") : undefined}
        onValueChange={(next) => act({ type: "text", target, text: next })}
        onBlur={(event) => {
          if (text.trim() === "" || sheet.leavesForReader(key, event.relatedTarget)) return;
          act({ type: "left", key });
        }}
      />
      {!inputError && lacksEvidence ? (
        <p
          id={messageId}
          className="absolute inset-x-0 -bottom-0.5 flex h-3.5 flex-wrap justify-between gap-x-3 gap-y-1 overflow-hidden text-xs/3 whitespace-nowrap"
        >
          <span className="text-status-warning">{t`Attach evidence`}</span>
          {readText ? <span className="text-muted-foreground">{readText}</span> : null}
        </p>
      ) : (
        <p
          id={messageId}
          className={cn(
            "absolute right-0 bottom-0 text-right text-xs/3 whitespace-nowrap",
            inputError ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {inputError ?? readText}
        </p>
      )}
    </div>
  );

  const extras = evidenceCount + (draft?.note.trim() ? 1 : 0);
  const attachName = [
    t`Note and evidence for ${name}, ${periodName}`,
    kpi.evidence_required ? t`Evidence required` : null,
    extras > 0 ? t`${extras} added` : null,
  ]
    .filter(Boolean)
    .join(". ");
  const attach =
    phase === "editing" ? (
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-expanded={panelOpen}
              aria-label={attachName}
              className={cn(
                "relative",
                lacksEvidence
                  ? "bg-status-warning-bg text-status-warning hover:bg-status-warning-bg hover:text-status-warning aria-expanded:bg-status-warning-bg aria-expanded:text-status-warning"
                  : extras > 0
                    ? "text-foreground"
                    : "text-muted-foreground",
              )}
              onClick={() => {
                openedByClick.current = !panelOpen;
                setPanelToggled(!panelOpen);
              }}
            />
          }
        >
          <PaperclipIcon aria-hidden="true" />
          {extras > 0 ? (
            <Badge
              aria-hidden="true"
              variant="secondary"
              className="absolute -top-1 -right-1 h-4 min-w-4 px-1 tabular-nums"
            >
              {extras}
            </Badge>
          ) : null}
        </TooltipTrigger>
        <TooltipContent>
          {t`Note and evidence`}
          {kpi.evidence_required ? ` · ${t`Evidence required`}` : null}
        </TooltipContent>
      </Tooltip>
    ) : (
      <span className="grid size-9 place-items-center text-muted-foreground pointer-coarse:size-11">
        {phase === "saving" ? (
          <Loader2Icon
            aria-hidden="true"
            className="size-4 animate-spin motion-reduce:animate-none"
          />
        ) : (
          <CheckIcon aria-hidden="true" className="size-4 text-mark" />
        )}
      </span>
    );
  const author = theirs?.created_by_user?.name;
  const alert =
    taken || failure ? (
      <div id={problemId} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        {taken ? (
          <>
            <span className="text-destructive">
              {author ? t`Already filled in by ${author}` : t`This period already has an actual`}
              {theirs ? (
                <>
                  {": "}
                  <ValueWithUnit kpi={kpi} value={theirs.value} />
                </>
              ) : null}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="pointer-coarse:h-11"
              onClick={() => sheet.closeEarly(key)}
            >
              {t`Discard my value`}
            </Button>
          </>
        ) : (
          <span className="text-destructive">{failure}</span>
        )}
      </div>
    ) : null;

  const noteId = `${id}-note`;
  const panel = panelOpen ? (
    <div
      ref={panelRef}
      className="grid scroll-my-4 grid-cols-1 gap-4 @2xl/entry:grid-cols-2 @2xl/entry:gap-6"
    >
      <div className="grid content-start gap-1.5">
        <Label htmlFor={noteId}>{t`Note`}</Label>
        <Textarea
          id={noteId}
          size="sm"
          maxLength={NOTE_MAX}
          readOnly={phase !== "editing"}
          value={draft?.note ?? ""}
          onChange={(e) => act({ type: "note", target, note: e.target.value })}
        />
      </div>
      <CheckinEvidence
        kpi={kpi}
        checkin={null}
        draft={evidence}
        missing={draft?.problem?.kind === "evidence_missing"}
      />
    </div>
  ) : null;

  return { input, attach, alert, panel };
}
