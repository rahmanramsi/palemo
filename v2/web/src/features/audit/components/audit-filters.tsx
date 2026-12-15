import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { CalendarIcon, SlidersHorizontalIcon, XIcon } from "lucide-react";
import {
  Suspense,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";

import type { UserSummary } from "@/api/generated/model/userSummary";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { knownEntityTypes, entityTypeLabels } from "@/features/audit/labels";
import { auditRoute, useAuditFilterValues } from "@/features/audit/queries";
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
import type { DateRangeValue } from "@/features/audit/components/date-range-calendar";
import { useFormat } from "@/shared/lib/format";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { useMountAfterFirstOpen } from "@/shared/overlays/use-overlay-param";
import { SelectControl } from "@/shared/forms/select-field";
import { cn } from "@/shared/lib/utils";
import { LazyPeoplePicker } from "@/shared/pickers/lazy-people-picker";

const DateRangePopup = lazyWithRetry(
  () => import("@/features/audit/components/date-range-calendar"),
);

export const auditFilterKeys = ["entity_type", "entity_id", "actor_id", "from", "to"] as const;
export const auditClearKeys = [...auditFilterKeys, "user_id"] as const;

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
  help?: ReactNode;
  error: string | undefined;
  children: ReactNode | ((errorId: string | undefined) => ReactNode);
}) {
  const [controlError, setControlError] = useState<string | null>(null);
  const shown = error ?? controlError ?? undefined;
  const errorId = `${id}-error`;
  return (
    <Field data-invalid={shown ? true : undefined}>
      {help ? (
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

function DateRangeField({
  id,
  value,
  onChange,
  invalid,
  describedBy,
}: {
  id: string;
  value: DateRangeValue;
  onChange: (next: DateRangeValue) => void;
  invalid: boolean;
  describedBy: string | undefined;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const [open, setOpen] = useState(false);
  const mounted = useMountAfterFirstOpen(open);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const text =
    value.from || value.to
      ? value.from === value.to || !value.to || !value.from
        ? format.date(value.from || value.to)
        : format.dateRange(value.from, value.to)
      : null;
  return (
    <>
      <Button
        ref={triggerRef}
        id={id}
        type="button"
        variant="outline"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        onClick={() => setOpen((v) => !v)}
        className="w-full justify-start font-normal pointer-coarse:h-11"
      >
        <CalendarIcon aria-hidden="true" data-icon="inline-start" />
        <span className={cn("truncate", !text && "text-muted-foreground")}>
          {text ?? t`Any time`}
        </span>
      </Button>
      {mounted ? (
        <Suspense fallback={null}>
          <DateRangePopup
            open={open}
            onOpenChange={setOpen}
            title={t`Date`}
            value={value}
            anchorRef={triggerRef}
            onChange={(next, done) => {
              onChange(next);
              if (done) setOpen(false);
            }}
          />
        </Suspense>
      ) : null}
    </>
  );
}

function EntityFilterChip({
  label,
  error,
  onClear,
}: {
  label: string;
  error: string | undefined;
  onClear: () => void;
}) {
  const { t } = useLingui();
  return (
    <div className="grid gap-1 sm:col-span-2 lg:col-span-3 xl:col-span-4">
      <div className="flex w-fit max-w-full items-center gap-1 rounded-lg border bg-muted/50 py-1 ps-3 pe-1 text-sm">
        <span className="min-w-0 truncate">{label}</span>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label={t`Remove filter: ${label}`}
          onClick={onClear}
          className="pointer-coarse:size-11"
        >
          <XIcon aria-hidden="true" />
        </Button>
      </div>
      {error ? <FieldErrorMessage id="audit-entity-error" messages={[error]} /> : null}
    </div>
  );
}

const TEXT_DEBOUNCE_MS = 400;

export function AuditFilters({
  appliedActor,
  entityLabel,
}: {
  appliedActor?: UserSummary | null | undefined;
  entityLabel?: string | undefined;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const list = useListSearch();
  const applied = useAuditFilterValues();
  const userId = auditRoute.useSearch().user_id;
  const appliedKey = JSON.stringify(applied);
  const [draft, setDraft] = useState(() => draftFrom(applied));
  const [syncedKey, setSyncedKey] = useState(appliedKey);
  const [showErrors, setShowErrors] = useState(
    () => Object.keys(validateAuditFilters(applied)).length > 0,
  );
  const [expanded, setExpanded] = useState(showErrors);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (typingTimer.current) clearTimeout(typingTimer.current);
    },
    [],
  );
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
  const appliedCount =
    auditFilterKeys.filter((key) => Boolean(applied[key])).length + (userId ? 1 : 0);

  const ids = {
    form: useId(),
    type: useId(),
    range: useId(),
  };
  const formRef = useRef<HTMLFormElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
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
        user_id: next.entity_type || next.entity_id || next.actor_id ? undefined : userId,
        from: next.from || undefined,
        to: next.to || undefined,
      },
      { replace: options.replace ?? false },
    );
  };
  const choose = (patch: Partial<Draft>) => {
    if (typingTimer.current) clearTimeout(typingTimer.current);
    const next = { ...draft, ...patch };
    setDraft(next);
    applyDraft(next);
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
        ref={toggleRef}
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
          "items-start gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-[repeat(3,minmax(0,16rem))_1fr]",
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

        <LazyPeoplePicker
          label={t`By`}
          value={actor}
          onValueChange={(next) =>
            choose({ actor_id: next?.id ?? "", actorName: next?.name ?? "" })
          }
          placeholder={t`Anyone`}
          className={ALL_CHOICE_INPUT_CLASS}
        />

        <FilterField
          id={ids.range}
          label={t`Date`}
          help={t`Range up to ${MAX_RANGE_DAYS} days`}
          error={err("to") ?? err("from")}
        >
          {(errorId) => (
            <DateRangeField
              id={ids.range}
              value={{ from: draft.from, to: draft.to }}
              onChange={(range) => choose(range)}
              invalid={Boolean(err("to") ?? err("from"))}
              describedBy={errorId}
            />
          )}
        </FilterField>

        {applied.entity_id ? (
          <EntityFilterChip
            label={entityLabel ?? t`Selected entity`}
            error={err("entity_id")}
            onClear={() => choose({ entity_id: "" })}
          />
        ) : null}

        <button type="submit" hidden tabIndex={-1} />
        <Button
          type="button"
          className="w-fit pointer-coarse:h-11 md:hidden"
          onClick={() => {
            if (Object.keys(issues).length > 0) {
              setShowErrors(true);
              return;
            }
            setExpanded(false);
            requestAnimationFrame(() => toggleRef.current?.focus());
          }}
        >
          {t`Show results`}
        </Button>
        {appliedCount > 0 ? (
          <div className="grid gap-2 sm:col-span-2 lg:col-span-3 xl:col-span-1">
            <span aria-hidden="true" className="hidden text-sm leading-snug xl:block">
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
                  list.clearFilters(auditClearKeys);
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
