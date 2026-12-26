import { Trans, useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { PlusIcon } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState, type RefObject } from "react";

import { isApiError } from "@/api/client";
import type { Division } from "@/api/generated/model/division";
import type { DivisionUpdate } from "@/api/generated/model/divisionUpdate";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/toast-manager";
import { MissionRow } from "@/features/objectives/components/statement-mission-row";
import { StatementTextarea } from "@/features/objectives/components/statement-textarea";
import { useMissionReorder } from "@/features/objectives/components/use-mission-reorder";
import { MISSIONS_MAX, useMissionSummary } from "@/features/objectives/missions";
import { useUpdateDivisionStatement } from "@/features/objectives/mutations";
import { fetchLatestDivision } from "@/features/objectives/queries";
import { VISION_MAX } from "@/features/objectives/schemas";
import {
  activeMissionCount,
  addMission,
  changesOf,
  discardMission,
  draftOf,
  missionIssues,
  missionNumbers,
  moveMissionBy,
  pasteMissions,
  rebaseOnLatest,
  restoreMission,
  savedMissionKey,
  setMissionText,
  textLength,
  visionTooLong,
  type DraftChange,
  type StatementDraft,
} from "@/features/objectives/statement-draft";
import { currentYear } from "@/features/objectives/year";
import { PendingLabel } from "@/shared/async/pending-label";
import { FieldErrorMessage } from "@/shared/forms/field-error-message";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { indexedFieldErrors } from "@/shared/forms/indexed-field-errors";
import { isNearLimit, UsedLength } from "@/shared/forms/length-counter";
import { OverlayBody, OverlayFooter } from "@/shared/overlays/overlay-layout";
import { ResponsiveDialog } from "@/shared/overlays/responsive-dialog";
import { useOpening } from "@/shared/overlays/use-opening";

export type StatementFocus =
  { kind: "vision" } | { kind: "new-mission" } | { kind: "mission"; missionId: string };

type Close = (options?: { force?: boolean }) => void;

export default function StatementDialog({
  open,
  onClose,
  division,
  focus,
}: {
  open: boolean;
  onClose: Close;
  division: Division;
  focus: StatementFocus;
}) {
  const { t } = useLingui();
  const { dirty, setDirty, opening } = useOpening(open);
  const firstField = useRef<HTMLTextAreaElement>(null);
  return (
    <ResponsiveDialog
      open={open}
      onClose={onClose}
      title={t`Edit vision and missions`}
      dirty={dirty}
      initialFocus={firstField}
      className="sm:max-w-2xl"
    >
      <StatementForm
        key={opening}
        division={division}
        focus={focus}
        firstField={firstField}
        onClose={onClose}
        onDirty={setDirty}
      />
    </ResponsiveDialog>
  );
}

function openingDraft(division: Division, focus: StatementFocus): DraftChange {
  const draft = draftOf(division);
  if (focus.kind === "new-mission") return addMission(draft);
  return { draft, focusKey: focus.kind === "mission" ? focus.missionId : null };
}

function StatementForm({
  division,
  focus,
  firstField,
  onClose,
  onDirty,
}: {
  division: Division;
  focus: StatementFocus;
  firstField: RefObject<HTMLTextAreaElement | null>;
  onClose: Close;
  onDirty: (dirty: boolean) => void;
}) {
  const { t } = useLingui();
  const visionId = useId();
  const missionsId = useId();
  const reorderHintId = useId();
  const queryClient = useQueryClient();
  const update = useUpdateDivisionStatement();
  const [opened] = useState(() => openingDraft(division, focus));
  const [draft, setDraft] = useState(opened.draft);
  const [saving, setSaving] = useState(false);
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState<unknown>(undefined);
  const [serverIssues, setServerIssues] = useState<ReadonlyMap<string, string>>(new Map());
  const [announcement, setAnnouncement] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const focusAfterRender = useRef<{ key: string; part: "text" | "handle" } | null>(null);
  const year = currentYear();
  const summary = useMissionSummary(division.id, year);
  const objectiveCounts = new Map(
    summary.data?.items.map((item) => [item.mission.id, item.objective_count]),
  );

  const change = (next: StatementDraft) => {
    setDraft(next);
    onDirty(changesOf(next) !== null);
  };
  const changeAndFocus = ({ draft: next, focusKey }: DraftChange) => {
    if (focusKey !== null) focusAfterRender.current = { key: focusKey, part: "text" };
    change(next);
  };
  const announceMove = (next: StatementDraft, key: string) => {
    const position = missionNumbers(next).get(key);
    const count = activeMissionCount(next);
    if (position !== undefined)
      setAnnouncement(t`Mission moved to position ${position} of ${count}`);
  };
  const move = (next: StatementDraft, key: string) => {
    if (next === draft) return;
    focusAfterRender.current = { key, part: "handle" };
    change(next);
    announceMove(next, key);
  };
  const reorder = useMissionReorder({ draft, listRef, onMove: move });

  useLayoutEffect(() => {
    const target = focusAfterRender.current;
    if (!target) return;
    focusAfterRender.current = null;
    const row = listRef.current?.querySelector(`[data-mission-key="${target.key}"]`);
    const element = row?.querySelector<HTMLElement>(
      target.part === "text" ? "textarea" : "[data-mission-handle]",
    );
    element?.focus({ preventScroll: true });
    element?.scrollIntoView({ block: "nearest" });
    if (element instanceof HTMLTextAreaElement)
      element.setSelectionRange(element.value.length, element.value.length);
  }, [draft]);

  const focusFirstProblem = () =>
    requestAnimationFrame(() =>
      formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
    );

  const showServerIssues = (e: unknown) => {
    const { byIndex } = indexedFieldErrors(e, "missions");
    const byKey = new Map<string, string>();
    for (const [index, code] of byIndex) {
      const key = savedMissionKey(draft, index);
      if (key !== undefined) byKey.set(key, code);
    }
    setServerIssues(byKey);
    if (byKey.size > 0) focusFirstProblem();
    return byKey.size > 0;
  };

  const save = async () => {
    if (saving) return;
    setError(undefined);
    setServerIssues(new Map());
    setChecked(true);
    if (missionIssues(draft).size > 0 || visionTooLong(draft)) {
      focusFirstProblem();
      return;
    }
    const changes = changesOf(draft);
    if (!changes) {
      onClose({ force: true });
      return;
    }
    setSaving(true);
    try {
      await update(draft.base, changes as DivisionUpdate);
      toast.add({ type: "success", title: t`Vision and missions saved` });
      onClose({ force: true });
    } catch (e) {
      if (!showServerIssues(e)) setError(e);
    } finally {
      setSaving(false);
    }
  };

  const loadLatest = async () => {
    try {
      const latest = await fetchLatestDivision(queryClient, division.id);
      setError(undefined);
      change(rebaseOnLatest(draft, latest));
    } catch (e) {
      setError(e);
    }
  };

  const numbers = missionNumbers(draft);
  const issues = missionIssues(draft);
  const full = activeMissionCount(draft) >= MISSIONS_MAX;
  const visionInvalid = visionTooLong(draft);
  const visionLength = textLength(draft.vision);

  return (
    <form
      ref={formRef}
      noValidate
      className="contents"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <OverlayBody>
        <FormErrorAlert
          error={error}
          unmappedFieldErrors={isApiError(error) ? error.errors : []}
          onLoadLatest={() => void loadLatest()}
        />
        <div className="grid gap-1.5">
          <Label htmlFor={visionId}>{t`Vision`}</Label>
          <StatementTextarea
            ref={opened.focusKey === null ? firstField : undefined}
            id={visionId}
            value={draft.vision}
            aria-invalid={visionInvalid || undefined}
            aria-describedby={`${visionId}-messages`}
            onChange={(e) => change({ ...draft, vision: e.target.value })}
          />
          <div id={`${visionId}-messages`} className="grid gap-1 empty:hidden">
            {visionInvalid ? <FieldErrorMessage messages={[t`Shorten the vision`]} /> : null}
            {isNearLimit(visionLength, VISION_MAX) ? (
              <span className="text-end font-numeric text-xs tabular-nums">
                <UsedLength length={visionLength} max={VISION_MAX} />
              </span>
            ) : null}
            {draft.newerVision !== null ? (
              <p className="text-sm [overflow-wrap:anywhere] whitespace-pre-line text-muted-foreground">
                <span className="font-medium text-foreground">{t`Latest text`}: </span>
                {draft.newerVision === "" ? t`No vision yet` : draft.newerVision}
              </p>
            ) : null}
          </div>
        </div>
        <div className="grid gap-1.5">
          <p id={missionsId} className="text-sm font-medium">
            {t`Missions`}
          </p>
          <p id={reorderHintId} hidden>
            {t`Press the up or down arrow key to move`}
          </p>
          <ol ref={listRef} aria-labelledby={missionsId} className="-mx-2 grid gap-2">
            {draft.missions.map((row, index) => (
              <MissionRow
                key={row.key}
                row={row}
                number={numbers.get(row.key)}
                textRef={row.key === opened.focusKey ? firstField : undefined}
                issue={checked || issues.get(row.key) !== "empty" ? issues.get(row.key) : undefined}
                serverIssue={serverIssues.get(row.key)}
                objectiveCount={row.id === null ? undefined : objectiveCounts.get(row.id)}
                year={year}
                reorderHintId={reorderHintId}
                dragging={reorder.draggedKey === row.key}
                dropEdge={reorder.dropEdgeOf(index)}
                handleProps={reorder.handleProps(row.key)}
                onMove={(step) => move(moveMissionBy(draft, row.key, step), row.key)}
                onText={(text) => change(setMissionText(draft, row.key, text))}
                onAddBelow={() => changeAndFocus(addMission(draft, row.key))}
                onSave={() => void save()}
                onPaste={(text, wholeText) => {
                  const pasted = pasteMissions(draft, row.key, text, wholeText);
                  if (pasted) changeAndFocus(pasted);
                  return pasted !== null;
                }}
                onDiscard={() => changeAndFocus(discardMission(draft, row.key))}
                onRestore={() => change(restoreMission(draft, row.key))}
              />
            ))}
          </ol>
          <Button
            type="button"
            variant="ghost"
            className="w-fit text-muted-foreground"
            disabled={full}
            onClick={() => changeAndFocus(addMission(draft))}
          >
            <PlusIcon aria-hidden="true" data-icon="inline-start" />
            {full ? t`Mission limit reached (${MISSIONS_MAX})` : t`Add mission`}
          </Button>
        </div>
        <p role="status" className="sr-only">
          {announcement}
        </p>
      </OverlayBody>
      <OverlayFooter>
        <Button type="button" variant="outline" onClick={() => onClose()}>
          <Trans>Cancel</Trans>
        </Button>
        <Button type="submit" aria-disabled={saving || undefined}>
          <PendingLabel pending={saving} pendingLabel={t`Saving…`}>
            {t`Save`}
          </PendingLabel>
        </Button>
      </OverlayFooter>
    </form>
  );
}
