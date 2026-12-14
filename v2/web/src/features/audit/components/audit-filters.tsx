import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { SlidersHorizontalIcon } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";

import type { UserSummary } from "@/api/generated/model/userSummary";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { knownEntityTypes, entityTypeLabels } from "@/features/audit/labels";
import { useAuditFilterValues } from "@/features/audit/queries";
import {
  MAX_RANGE_DAYS,
  validateAuditFilters,
  type AuditFilterField,
  type AuditFilterValues,
} from "@/features/audit/schemas";
import { ALL_CHOICE_INPUT_CLASS } from "@/shared/forms/all-choice";
import { FieldErrorMessage } from "@/shared/forms/field-error-message";
import { ControlErrorScope } from "@/shared/forms/form-field";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { HelpPopover } from "@/shared/display/help-popover";
import { DateField } from "@/shared/pickers/date-field";
import { SelectControl } from "@/shared/forms/select-field";
import { cn } from "@/shared/lib/utils";
import { LazyPeoplePicker } from "@/shared/pickers/lazy-people-picker";

export const auditFilterKeys = ["entity_type", "entity_id", "actor_id", "from", "to"] as const;

/** `actorName`: name picked in this draft ("" = take it from the applied results). */
type Draft = AuditFilterValues & { actorName: string };

function draftFrom(v: AuditFilterValues): Draft {
  return { ...v, actorName: "" };
}

function FilterField({
  id,
  label,
  help,
  error,
  children,
}: {
  id: string;
  label: string;
  /** Rule behind a "?" next to the label (W-5), never as permanent text. */
  help?: ReactNode;
  error: string | undefined;
  /** A function gets the shown error's id, for controls with their own error (DateField). */
  children: ReactNode | ((errorId: string | undefined) => ReactNode);
}) {
  // The control's own error (date text that is not a date) goes through the same slot and sets
  // data-invalid like a filter error (F-8, F-17, F-r8-045).
  const [controlError, setControlError] = useState<string | null>(null);
  const shown = error ?? controlError ?? undefined;
  const errorId = `${id}-error`;
  return (
    // Default Field gap, like the "By" PeoplePicker Field beside it (F-1: one control edge per row).
    <Field data-invalid={shown ? true : undefined}>
      {help ? (
        // -my-1: the 24 px "?" button does not make this label row taller than its neighbours'.
        <div className="flex items-center gap-1">
          <FieldLabel htmlFor={id}>{label}</FieldLabel>
          <HelpPopover label={label} className="-my-1">
            {help}
          </HelpPopover>
        </div>
      ) : (
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
      )}
      <ControlErrorScope value={setControlError}>
        {typeof children === "function" ? children(shown ? errorId : undefined) : children}
      </ControlErrorScope>
      {shown ? <FieldErrorMessage id={errorId} messages={[shown]} /> : null}
    </Field>
  );
}

/** Pause after typing in Entity ID before the filter applies (like the list search boxes). */
const TEXT_DEBOUNCE_MS = 400;

/**
 * Audit filters (J-A3), applied like every other list filter (IA-22, F-r5-018): a select, the
 * person picker and a committed date apply at once; Entity ID applies after a typing pause, once it
 * is a full ID. Every applied value lives in the URL. Combination rules (entity ID needs a type,
 * range ≤ 366 days) show as errors and keep the last valid filters applied; the range rule is also
 * behind a "?" on the To label.
 */
export function AuditFilters({ appliedActor }: { appliedActor?: UserSummary | null | undefined }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const list = useListSearch();
  const applied = useAuditFilterValues();
  const appliedKey = JSON.stringify(applied);
  const [draft, setDraft] = useState(() => draftFrom(applied));
  const [syncedKey, setSyncedKey] = useState(appliedKey);
  // Show combination errors after a change that can't apply, or at once for an invalid URL.
  const [showErrors, setShowErrors] = useState(
    () => Object.keys(validateAuditFilters(applied)).length > 0,
  );
  // Phones: the form is folded behind a "Filters" button so the events lead the first screen.
  // It opens by itself when the applied filters have errors to fix.
  const [expanded, setExpanded] = useState(showErrors);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (typingTimer.current) clearTimeout(typingTimer.current);
    },
    [],
  );
  // URL changed (an applied change, Clear filters, Back, "Show events of this entity"): mirror it,
  // keeping the picked name and text still being typed.
  if (appliedKey !== syncedKey) {
    const invalid = Object.keys(validateAuditFilters(applied)).length > 0;
    setSyncedKey(appliedKey);
    setDraft((d) => ({
      ...draftFrom(applied),
      actorName: d.actor_id === applied.actor_id ? d.actorName : "",
      entity_id:
        d.entity_id.trim().toLowerCase() === applied.entity_id ? d.entity_id : applied.entity_id,
    }));
    setShowErrors(invalid);
    if (invalid) setExpanded(true);
  }
  const appliedCount = auditFilterKeys.filter((key) => Boolean(applied[key])).length;

  const ids = {
    form: useId(),
    type: useId(),
    entity: useId(),
    from: useId(),
    to: useId(),
  };
  const formRef = useRef<HTMLFormElement>(null);
  // The name comes from the picker, or from `AuditEvent.actor` of the applied results; a URL actor
  // with no events on the page has no name source (no user lookup), so it reads "Selected user".
  const actor: UserSummary | null = draft.actor_id
    ? {
        id: draft.actor_id,
        name:
          draft.actorName ||
          (appliedActor?.id === draft.actor_id ? appliedActor.name : t`Selected user`),
      }
    : null;

  const issues = validateAuditFilters(draft);
  const err = (field: AuditFilterField) =>
    showErrors && issues[field] ? i18n._(issues[field]) : undefined;
  const describe = (id: string, field: AuditFilterField) => ({
    "aria-invalid": err(field) ? true : undefined,
    "aria-describedby": err(field) ? `${id}-error` : undefined,
  });

  /** Applies `next` when it is valid; otherwise shows what to fix (`quiet`: not while typing). */
  const applyDraft = (next: Draft, options: { quiet?: boolean; replace?: boolean } = {}) => {
    if (Object.keys(validateAuditFilters(next)).length > 0) {
      if (!options.quiet) setShowErrors(true);
      return;
    }
    setShowErrors(false);
    list.setFilters(
      {
        entity_type: next.entity_type || undefined,
        entity_id: next.entity_id.trim().toLowerCase() || undefined,
        actor_id: next.actor_id || undefined,
        from: next.from || undefined,
        to: next.to || undefined,
      },
      { replace: options.replace ?? false },
    );
  };
  /** A choice (select, person, committed date): apply at once. */
  const choose = (patch: Partial<Draft>) => {
    if (typingTimer.current) clearTimeout(typingTimer.current);
    const next = { ...draft, ...patch };
    setDraft(next);
    applyDraft(next);
  };
  /** Entity ID: apply after a typing pause, silently until the field is left. */
  const typeEntityId = (entity_id: string) => {
    const next = { ...draft, entity_id };
    setDraft(next);
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(
      () => applyDraft(next, { quiet: true, replace: true }),
      TEXT_DEBOUNCE_MS,
    );
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (typingTimer.current) clearTimeout(typingTimer.current);
    applyDraft(draft);
    if (Object.keys(issues).length > 0) {
      requestAnimationFrame(() =>
        formRef.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus(),
      );
    }
  };

  return (
    <>
      <Button
        type="button"
        variant="outline"
        aria-expanded={expanded}
        aria-controls={ids.form}
        onClick={() => setExpanded((v) => !v)}
        className="w-fit pointer-coarse:h-11 md:hidden"
      >
        <SlidersHorizontalIcon aria-hidden="true" data-icon="inline-start" />
        {appliedCount > 0 ? t`Filters (${appliedCount})` : t`Filters`}
      </Button>
      <form
        id={ids.form}
        ref={formRef}
        role="search"
        aria-label={t`Filter audit events`}
        noValidate
        onSubmit={submit}
        className={cn(
          expanded ? "grid" : "hidden md:grid",
          // The bare filter row of every list (CollapsibleFilters, IA-26, F-r6-009): no card.
          // At most five equal columns, the buttons on their own row from `xl`, so no field is
          // narrower than its value ("All types", "Anyone", "DD/MM/YYYY"). items-start: errors
          // don't shift the controls of the other cells.
          "items-start gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5",
        )}
      >
        <FilterField id={ids.type} label={t`Entity type`} error={err("entity_type")}>
          <SelectControl
            id={ids.type}
            value={draft.entity_type}
            allLabel={t`All types`}
            options={knownEntityTypes.map((type) => ({
              value: type,
              label: i18n._(entityTypeLabels[type]),
            }))}
            onValueChange={(value) => choose({ entity_type: value ?? "" })}
            {...describe(ids.type, "entity_type")}
          />
        </FilterField>

        <FilterField id={ids.entity} label={t`Entity ID`} error={err("entity_id")}>
          <Input
            id={ids.entity}
            autoComplete="off"
            spellCheck={false}
            maxLength={36}
            className="font-numeric tabular-nums"
            value={draft.entity_id}
            onChange={(e) => typeEntityId(e.target.value)}
            onBlur={() => {
              // Errors show once the field is left (UX §8.3), never while typing.
              if (draft.entity_id.trim() && Object.keys(issues).length > 0) setShowErrors(true);
            }}
            {...describe(ids.entity, "entity_id")}
          />
        </FilterField>

        <LazyPeoplePicker
          label={t`By`}
          value={actor}
          onValueChange={(next) =>
            choose({ actor_id: next?.id ?? "", actorName: next?.name ?? "" })
          }
          placeholder={t`Anyone`}
          // "Anyone" is the unfiltered choice: full-contrast like every "All …" filter (F-r5-050).
          className={ALL_CHOICE_INPUT_CLASS}
        />

        <FilterField id={ids.from} label={t`From`} error={err("from")}>
          {(errorId) => (
            <DateField
              id={ids.from}
              value={draft.from}
              max={draft.to || undefined}
              onValueChange={(from) => choose({ from })}
              className="sm:w-full"
              {...describe(ids.from, "from")}
              aria-describedby={errorId}
            />
          )}
        </FilterField>

        <FilterField
          id={ids.to}
          label={t`To`}
          help={t`Range up to ${MAX_RANGE_DAYS} days`}
          error={err("to")}
        >
          {(errorId) => (
            <DateField
              id={ids.to}
              value={draft.to}
              min={draft.from || undefined}
              onValueChange={(to) => choose({ to })}
              className="sm:w-full"
              {...describe(ids.to, "to")}
              aria-describedby={errorId}
            />
          )}
        </FilterField>

        {/* Enter in Entity ID applies at once: implicit submission needs a submit button. */}
        <button type="submit" hidden tabIndex={-1} />
        {/* Only with an applied filter (IA-26, F-r6-009); the no-results state offers it too. */}
        {appliedCount > 0 ? (
          <div className="grid gap-2 sm:col-span-2 lg:col-span-1 xl:col-span-5">
            {/* lg: beside the From/To fields, an empty label line keeps the buttons on their row. */}
            <span aria-hidden="true" className="hidden text-sm leading-snug lg:block xl:hidden">
              &nbsp;
            </span>
            <div className="flex flex-wrap items-start gap-2">
              <Button
                type="button"
                variant="outline"
                className="pointer-coarse:h-11"
                onClick={() => {
                  if (typingTimer.current) clearTimeout(typingTimer.current);
                  setDraft(
                    draftFrom({ entity_type: "", entity_id: "", actor_id: "", from: "", to: "" }),
                  );
                  setShowErrors(false);
                  list.clearFilters(auditFilterKeys);
                }}
              >
                {t`Clear filters`}
              </Button>
            </div>
          </div>
        ) : null}
      </form>
    </>
  );
}
