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
}: {
  open: boolean;
  onClose: Close;
  division: Division;
}) {
  const { t } = useLingui();
  const { dirty, setDirty, opening } = useOpening(open);
  const name = division.name;
  return (
    <ResponsiveDialog
      open={open}
      onClose={onClose}
      title={t`Vision and mission`}
      description={name}
      dirty={dirty}
    >
      <StatementForm key={opening} division={division} onClose={onClose} onDirty={setDirty} />
    </ResponsiveDialog>
  );
}

let rowSeq = 0;
const newRowKey = () => `m${++rowSeq}`;

function rowsOf(division: Division): MissionRow[] {
  return division.missions.map((m) => ({ key: m.id, id: m.id, text: m.text }));
}

function missionInputs(rows: readonly MissionRow[]): MissionInput[] {
  return rows.map((r) => (r.id ? { id: r.id, text: r.text.trim() } : { text: r.text.trim() }));
}

function sameMissions(a: readonly MissionInput[], b: readonly MissionInput[]): boolean {
  return a.length === b.length && a.every((m, i) => m.id === b[i]?.id && m.text === b[i]?.text);
}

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
}: {
  division: Division;
  onClose: Close;
  onDirty: (dirty: boolean) => void;
}) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const errors = useApiFormErrors();
  const update = useUpdateDivisionStatement();
  const listRef = useRef<HTMLDivElement>(null);
  const [announcement, setAnnouncement] = useState("");
  const [warning, setWarning] = useState<{ list: string; info: ArchiveWarning } | null>(null);
  const [initialRows] = useState<MissionRow[]>(() => rowsOf(division));
  const [valuesWhenOpened] = useState(() => ({
    vision: division.vision ?? "",
    missions: missionInputs(rowsOf(division)),
  }));
  const form = useForm({
    ...apiFormOptions,
    defaultValues: { vision: division.vision ?? "", missions: initialRows },
    validators: { onChange: statementFormSchema },
    onSubmitInvalid: async ({ formApi }) => {
      await formApi.validate("change");
      errors.focusFirstInvalid();
    },
    onSubmit: async ({ value }) => {
      errors.clear();
      const changes: { vision?: string | null; missions?: MissionInput[] } = {};
      if (value.vision !== valuesWhenOpened.vision) changes.vision = textOrNull(value.vision);
      const missions = missionInputs(value.missions);
      if (!sameMissions(missions, valuesWhenOpened.missions)) changes.missions = missions;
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
        await update(division, changes as DivisionUpdate);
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
    } catch {}
    const items = archived
      .map((m) => ({ id: m.id, text: m.text, count: counts ? (counts.get(m.id) ?? 0) : null }))
      .filter((m) => m.count === null || m.count > 0);
    return items.length > 0 ? { items } : null;
  };

  const keyList = useStore(form.store, (s) => s.values.missions.map((m) => m.key).join("|"));
  const keys = keyList ? keyList.split("|") : [];
  const savedList = useStore(form.store, (s) =>
    s.values.missions.map((m) => (m.id ? 1 : 0)).join(""),
  );
  const isSaved = (i: number) => savedList.charAt(i) === "1";
  const count = keys.length;
  const full = count >= MISSIONS_MAX;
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
                  <li key={i} data-mission-row={key} className="flex items-start gap-1">
                    <form.Field name={`missions[${i}].text`}>
                      {(field) => (
                        <FormField field={field} label={t`Mission ${n}`} className="min-w-0 flex-1">
                          {(control) => (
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

function ArchiveAlert({ warning }: { warning: ArchiveWarning }) {
  const { t } = useLingui();
  const ref = useRef<HTMLDivElement>(null);
  const year = currentYear();
  const missions = warning.items.length;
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
