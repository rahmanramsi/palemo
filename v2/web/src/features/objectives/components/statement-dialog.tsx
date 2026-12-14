// Lazy chunk: "Edit vision and mission" (`?about=edit`), the one place to change them (PLAN §4).
// PATCH /divisions/{id} {vision?, missions?} with If-Match from the division version (supervisor of
// the division, manager, admin; J-V0). `missions` is the new active list in order: an item with
// `id` keeps that mission, one without adds a mission, a mission left out is archived. Archiving a
// mission that objectives of the current year still use asks first, inside this dialog (no second
// modal, UX §8.2).
import { Plural, useLingui } from "@lingui/react/macro";
import { useForm, useStore } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import { ArchiveIcon, ArrowDownIcon, ArrowUpIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import type { Division } from "@/api/generated/model/division";
import type { DivisionUpdate } from "@/api/generated/model/divisionUpdate";
import type { MissionInput } from "@/api/generated/model/missionInput";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { FieldErrorText } from "@/features/projects/components/field-error-text";
import {
  MISSION_TEXT_MAX,
  MISSIONS_MAX,
  missionSummaryQueryOptions,
} from "@/features/objectives/missions";
import { useUpdateDivisionStatement } from "@/features/objectives/mutations";
import { fetchLatestDivision } from "@/features/objectives/queries";
import {
  statementFormSchema,
  textOrNull,
  VISION_MAX,
  type MissionRow,
} from "@/features/objectives/schemas";
import { currentYear } from "@/features/objectives/year";
import { ApiForm } from "@/shared/forms/api-form";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { FormField } from "@/shared/forms/form-field";
import { LengthCounter } from "@/shared/forms/length-counter";
import { SubmitButton } from "@/shared/forms/submit-button";
import { apiFormOptions, useApiFormErrors } from "@/shared/forms/use-api-form-errors";
import { OverlayBody, OverlayFooter } from "@/shared/overlays/overlay-layout";
import { useOpening } from "@/shared/overlays/use-opening";
import { ResponsiveDialog } from "@/shared/overlays/responsive-dialog";

type Close = (options?: { force?: boolean }) => void;

export default function StatementDialog({
  open,
  onClose,
  division,
  addMission = false,
}: {
  open: boolean;
  onClose: Close;
  /** The cached division: after "Load latest version" it carries the new version. */
  division: Division;
  /** "Add mission" (`about=mission`): open with a new, focused mission row. */
  addMission?: boolean;
}) {
  const { t } = useLingui();
  const { dirty, setDirty, opening } = useOpening(open);
  const newRowRef = useRef<HTMLTextAreaElement>(null);
  const name = division.name;
  return (
    <ResponsiveDialog
      open={open}
      onClose={onClose}
      title={t`Vision and mission`}
      description={name}
      dirty={dirty}
      {...(addMission ? { initialFocus: newRowRef } : {})}
    >
      <StatementForm
        key={opening}
        division={division}
        onClose={onClose}
        onDirty={setDirty}
        newRowRef={addMission ? newRowRef : undefined}
      />
    </ResponsiveDialog>
  );
}

let rowSeq = 0;
const newRowKey = () => `m${++rowSeq}`;

function rowsOf(division: Division): MissionRow[] {
  return division.missions.map((m) => ({ key: m.id, id: m.id, text: m.text }));
}

/** The request's `missions`: ids kept, text trimmed, order = position. */
function missionInputs(rows: readonly MissionRow[]): MissionInput[] {
  return rows.map((r) => (r.id ? { id: r.id, text: r.text.trim() } : { text: r.text.trim() }));
}

function sameMissions(a: readonly MissionInput[], b: readonly MissionInput[]): boolean {
  return a.length === b.length && a.every((m, i) => m.id === b[i]?.id && m.text === b[i]?.text);
}

/** Missions about to be archived that objectives of the current year use. */
type ArchiveWarning = { items: { id: string; text: string; count: number | null }[] };

function focusIn(root: HTMLElement | null, rowKey: string, selector: string) {
  requestAnimationFrame(() => {
    const row = root?.querySelector(`[data-mission-row="${rowKey}"]`);
    const target = row?.querySelector<HTMLElement>(selector);
    const usable = target && !(target as HTMLButtonElement).disabled ? target : null;
    (usable ?? row?.querySelector<HTMLElement>("[data-mission-text]"))?.focus();
  });
}

function StatementForm({
  division,
  onClose,
  onDirty,
  newRowRef,
}: {
  division: Division;
  onClose: Close;
  onDirty: (dirty: boolean) => void;
  /** Set: start with one new mission row, its input bound to this ref (initial focus). */
  newRowRef?: React.RefObject<HTMLTextAreaElement | null> | undefined;
}) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const errors = useApiFormErrors();
  const update = useUpdateDivisionStatement();
  const listRef = useRef<HTMLDivElement>(null);
  const [announcement, setAnnouncement] = useState("");
  // Archive warning shown in the dialog; the next submit with the same list confirms it.
  const [warning, setWarning] = useState<{ list: string; info: ArchiveWarning } | null>(null);
  // Once per opening (a new key per render would reset the form in a loop).
  const [initialRows] = useState<MissionRow[]>(() => [
    ...rowsOf(division),
    ...(newRowRef && division.missions.length < MISSIONS_MAX
      ? [{ key: newRowKey(), id: null, text: "" }]
      : []),
  ]);
  const [baseline] = useState(() => ({
    vision: division.vision ?? "",
    missions: missionInputs(rowsOf(division)),
  }));
  const form = useForm({
    ...apiFormOptions,
    defaultValues: { vision: division.vision ?? "", missions: initialRows },
    validators: { onChange: statementFormSchema },
    // A row added after the last validation keeps its error only at form level (TanStack Form
    // hands it to the row's field on the next validation): validate again so it shows (W-25).
    onSubmitInvalid: async ({ formApi }) => {
      await formApi.validate("change");
      errors.focusFirstInvalid();
    },
    onSubmit: async ({ value }) => {
      errors.clear();
      // Send only what changed since the form opened (`baseline`): after a 412 and "Load latest
      // version" an untouched part still holds old values and must not overwrite someone else's change.
      const changes: { vision?: string | null; missions?: MissionInput[] } = {};
      if (value.vision !== baseline.vision) changes.vision = textOrNull(value.vision);
      const missions = missionInputs(value.missions);
      if (!sameMissions(missions, baseline.missions)) changes.missions = missions;
      if (Object.keys(changes).length === 0) {
        onClose({ force: true });
        return;
      }
      if (changes.missions) {
        const listKey = JSON.stringify(changes.missions);
        if (warning?.list !== listKey) {
          const info = await archiveWarning(changes.missions);
          if (info) {
            setWarning({ list: listKey, info });
            return;
          }
        }
      }
      try {
        // Non-empty (checked above), so it satisfies the "at least one field" union.
        await update(division, changes as DivisionUpdate);
        // No toast: the header behind shows the new vision and missions (W-27).
        onClose({ force: true });
      } catch (e) {
        errors.handleError(form, e);
      }
    },
    listeners: {
      ...apiFormOptions.listeners,
      onChange: (props) => {
        apiFormOptions.listeners.onChange(props);
        onDirty(props.formApi.state.isDirty);
      },
    },
  });

  /** Active missions left out of `next` that objectives of this year still point at. */
  const archiveWarning = async (next: MissionInput[]): Promise<ArchiveWarning | null> => {
    const kept = new Set(next.map((m) => m.id).filter(Boolean));
    const archived = division.missions.filter((m) => !kept.has(m.id));
    if (archived.length === 0) return null;
    let counts: Map<string, number> | null = null;
    try {
      const summary = await queryClient.fetchQuery({
        ...missionSummaryQueryOptions(division.id, currentYear()),
        staleTime: 0,
      });
      counts = new Map(summary.items.map((i) => [i.mission.id, i.objective_count]));
    } catch {
      // Counts unknown: ask anyway (fail safe), without numbers.
    }
    const items = archived
      .map((m) => ({ id: m.id, text: m.text, count: counts ? (counts.get(m.id) ?? 0) : null }))
      .filter((m) => m.count === null || m.count > 0);
    return items.length > 0 ? { items } : null;
  };

  const keyList = useStore(form.store, (s) => s.values.missions.map((m) => m.key).join("|"));
  const keys = keyList ? keyList.split("|") : [];
  // Rows of saved missions (removing one archives it on save) vs new rows (removing discards it).
  const savedList = useStore(form.store, (s) =>
    s.values.missions.map((m) => (m.id ? 1 : 0)).join(""),
  );
  const isSaved = (i: number) => savedList.charAt(i) === "1";
  const count = keys.length;
  const full = count >= MISSIONS_MAX;
  // Any change to the list after the warning asks again on the next save.
  const listKey = useStore(form.store, (s) => JSON.stringify(missionInputs(s.values.missions)));
  const shownWarning = warning && warning.list === listKey ? warning.info : null;

  const add = () => {
    if (full) return;
    const key = newRowKey();
    form.pushFieldValue("missions", { key, id: null, text: "" });
    focusIn(listRef.current, key, "[data-mission-text]");
  };
  const move = (from: number, to: number) => {
    const key = keys[from];
    if (key === undefined || to < 0 || to >= count) return;
    form.moveFieldValues("missions", from, to);
    const position = to + 1;
    setAnnouncement(t`Mission moved to position ${position} of ${count}`);
    focusIn(listRef.current, key, from > to ? "[data-action=up]" : "[data-action=down]");
  };
  const remove = (index: number) => {
    const next = keys[index + 1] ?? keys[index - 1];
    const saved = isSaved(index);
    void form.removeFieldValue("missions", index);
    setAnnouncement(saved ? t`Mission archived on save` : t`Mission removed`);
    if (next) focusIn(listRef.current, next, "[data-mission-text]");
    else
      requestAnimationFrame(() =>
        listRef.current?.querySelector<HTMLElement>("#mission-add")?.focus(),
      );
  };

  /** "Keep missions": the missions the warning names go back to their places in the list. */
  const keepMissions = (info: ArchiveWarning) => {
    const restore = new Set(info.items.map((m) => m.id));
    division.missions.forEach((m, original) => {
      if (!restore.has(m.id)) return;
      const rows = form.getFieldValue("missions");
      if (rows.some((r) => r.id === m.id)) return;
      void form.insertFieldValue("missions", Math.min(original, rows.length), {
        key: m.id,
        id: m.id,
        text: m.text,
      });
    });
    setWarning(null);
    setAnnouncement(t`Missions kept`);
    const first = info.items[0];
    if (first) focusIn(listRef.current, first.id, "[data-mission-text]");
  };

  return (
    <ApiForm form={form} formRef={errors.formRef} className="contents">
      <OverlayBody>
        <FormErrorAlert
          error={errors.error}
          unmappedFieldErrors={errors.unmappedFieldErrors}
          onLoadLatest={() => {
            errors.clear();
            void fetchLatestDivision(queryClient, division.id);
          }}
        />
        <form.Field name="vision">
          {(field) => (
            <FormField
              field={field}
              label={t`Vision`}
              description={<LengthCounter field={field} max={VISION_MAX} />}
            >
              {(control) => (
                <Textarea
                  {...control}
                  size="md"
                  maxLength={VISION_MAX}
                  value={field.state.value}
                  onChange={(e) => field.handleChange(e.target.value)}
                  onBlur={field.handleBlur}
                />
              )}
            </FormField>
          )}
        </form.Field>
        <div ref={listRef} role="group" aria-labelledby="missions-label" className="grid gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 id="missions-label" className="text-sm font-medium">
              {t`Missions`}
            </h3>
            <span className="font-numeric text-xs text-muted-foreground tabular-nums">
              {t`${count} of ${MISSIONS_MAX} missions`}
            </span>
          </div>
          <form.Field name="missions" mode="array">
            {(field) => <FieldErrorText field={field} />}
          </form.Field>
          {count === 0 ? (
            <p className="rounded-xl border border-dashed p-3 text-sm text-muted-foreground">
              {t`No missions yet`}
            </p>
          ) : (
            <ol className="grid gap-3">
              {keys.map((key, i) => {
                const n = i + 1;
                return (
                  // Keyed by position: field names carry the index (`missions[i].text`), matching
                  // 422 `errors[].field`; moveFieldValues/removeFieldValue move the field state.
                  <li key={i} data-mission-row={key} className="flex items-start gap-1">
                    <form.Field name={`missions[${i}].text`}>
                      {(field) => (
                        <FormField field={field} label={t`Mission ${n}`} className="min-w-0 flex-1">
                          {(control) => (
                            // One line (contract) that wraps to show long missions (F10): line
                            // breaks are dropped and Enter submits, like an <input>.
                            <Textarea
                              {...control}
                              rows={1}
                              className="min-h-9 resize-none py-1.5 pointer-coarse:min-h-11"
                              onKeyDown={(e) => {
                                if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                                  e.preventDefault();
                                  e.currentTarget.form?.requestSubmit();
                                }
                              }}
                              ref={
                                newRowRef && !isSaved(i) && i === count - 1 ? newRowRef : undefined
                              }
                              data-mission-text=""
                              autoComplete="off"
                              maxLength={MISSION_TEXT_MAX}
                              value={field.state.value}
                              onChange={(e) =>
                                field.handleChange(e.target.value.replace(/[\r\n]+/g, " "))
                              }
                              onBlur={field.handleBlur}
                            />
                          )}
                        </FormField>
                      )}
                    </form.Field>
                    {/* Buttons instead of dragging (WCAG 2.5.7); aligned with the input. */}
                    <div className="mt-[1.375rem] flex shrink-0">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="pointer-coarse:size-11"
                        data-action="up"
                        aria-label={t`Move mission ${n} up`}
                        disabled={i === 0}
                        onClick={() => move(i, i - 1)}
                      >
                        <ArrowUpIcon aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="pointer-coarse:size-11"
                        data-action="down"
                        aria-label={t`Move mission ${n} down`}
                        disabled={i === count - 1}
                        onClick={() => move(i, i + 1)}
                      >
                        <ArrowDownIcon aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="text-destructive pointer-coarse:size-11"
                        aria-label={isSaved(i) ? t`Archive mission ${n}` : t`Remove mission ${n}`}
                        onClick={() => remove(i)}
                      >
                        {isSaved(i) ? (
                          <ArchiveIcon aria-hidden="true" />
                        ) : (
                          <Trash2Icon aria-hidden="true" />
                        )}
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
          <Button
            id="mission-add"
            type="button"
            variant="outline"
            className="w-fit pointer-coarse:h-11"
            disabled={full}
            onClick={add}
          >
            <PlusIcon aria-hidden="true" data-icon="inline-start" />
            {full ? t`Mission limit reached (${MISSIONS_MAX})` : t`Add mission`}
          </Button>
          <p role="status" aria-live="polite" className="sr-only">
            {announcement}
          </p>
        </div>
        {shownWarning ? <ArchiveAlert warning={shownWarning} /> : null}
      </OverlayBody>
      <OverlayFooter>
        {shownWarning ? (
          // Back to the list with the missions restored, not "Cancel" (it would discard everything).
          <Button type="button" variant="outline" onClick={() => keepMissions(shownWarning)}>
            {t`Keep missions`}
          </Button>
        ) : (
          <Button type="button" variant="outline" onClick={() => onClose()}>
            {t`Cancel`}
          </Button>
        )}
        <SubmitButton form={form} pendingLabel={t`Saving…`}>
          {shownWarning ? t`Archive and save` : t`Save vision and mission`}
        </SubmitButton>
      </OverlayFooter>
    </ApiForm>
  );
}

/** Consequence before archiving missions in use (W-28): which, and how many objectives each. */
function ArchiveAlert({ warning }: { warning: ArchiveWarning }) {
  const { t } = useLingui();
  const ref = useRef<HTMLDivElement>(null);
  const year = currentYear();
  const missions = warning.items.length;
  // Focus the consequence when it appears, so the next "Archive and save" is a choice (W-28).
  useEffect(() => ref.current?.focus(), []);
  return (
    <Alert ref={ref} tabIndex={-1} role="alert" className="outline-none">
      <ArchiveIcon aria-hidden="true" />
      <AlertTitle>
        <Plural value={missions} one="Archive # mission?" other="Archive # missions?" />
      </AlertTitle>
      <AlertDescription className="grid gap-2">
        <p>{t`Objectives keep their archived mission`}</p>
        <ul className="grid gap-1">
          {warning.items.map((m) => {
            const objectives = m.count ?? 0;
            return (
              <li key={m.id} className="grid gap-0.5">
                <span className="[overflow-wrap:anywhere] text-foreground">{m.text}</span>
                {m.count === null ? null : (
                  <span className="font-numeric tabular-nums">
                    <Plural
                      value={objectives}
                      one={`# objective in ${year}`}
                      other={`# objectives in ${year}`}
                    />
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </AlertDescription>
    </Alert>
  );
}
