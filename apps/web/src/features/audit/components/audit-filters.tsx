import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useId, useState, type ReactNode } from "react";

import { useGetUser } from "@/api/generated/endpoints/users/users";
import type { UserSummary } from "@/api/generated/model/userSummary";
import { Field, FieldLabel } from "@/components/ui/field";
import { knownEntityTypes, entityTypeLabels } from "@/features/audit/labels";
import { auditRoute, useAuditFilterValues } from "@/features/audit/queries";
import {
  hasIssues,
  MAX_RANGE_DAYS,
  validateAuditFilters,
  type AuditFilterField,
  type AuditFilterValues,
} from "@/features/audit/schemas";
import { ALL_CHOICE_INPUT_CLASS } from "@/shared/forms/all-choice";
import { useFilterLabelsHidden } from "@/shared/forms/filter-labels";
import { FieldErrorMessage } from "@/shared/forms/field-error-message";
import { ControlErrorScope } from "@/shared/forms/form-field";
import { FilterBar, type FilterBarField } from "@/shared/data-table/filter-bar";
import { RemovableChip } from "@/shared/data-table/filter-chip";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { HelpPopover } from "@/shared/display/help-popover";
import { DateRangeField } from "@/features/audit/components/date-range-field";
import { SelectControl } from "@/shared/forms/select-field";
import { LazyPeoplePicker } from "@/shared/pickers/lazy-people-picker";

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
  const labelHidden = useFilterLabelsHidden();
  const [controlError, setControlError] = useState<string | null>(null);
  const shown = error ?? controlError ?? undefined;
  const errorId = `${id}-error`;
  return (
    <Field data-invalid={shown ? true : undefined}>
      <FieldLabel htmlFor={id} className={labelHidden ? "sr-only" : undefined}>
        {label}
      </FieldLabel>
      <div className="flex min-w-0 items-center gap-1">
        <div className="grid min-w-0 flex-1">
          <ControlErrorScope value={setControlError}>
            {typeof children === "function" ? children(shown ? errorId : undefined) : children}
          </ControlErrorScope>
        </div>
        {help ? <HelpPopover label={label}>{help}</HelpPopover> : null}
      </div>
      {shown ? <FieldErrorMessage id={errorId} messages={[shown]} /> : null}
    </Field>
  );
}

function useUserFilterName(userId: string | undefined): string {
  const { t } = useLingui();
  const user = useGetUser(userId ?? "", {
    query: { enabled: userId !== undefined, retry: false, staleTime: 60_000 },
  });
  return user.data?.name ?? (user.isPending ? "…" : t`Selected user`);
}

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
  const userName = useUserFilterName(userId);
  const appliedKey = JSON.stringify(applied);
  const [draft, setDraft] = useState(() => draftFrom(applied));
  const [syncedKey, setSyncedKey] = useState(appliedKey);
  if (appliedKey !== syncedKey) {
    setSyncedKey(appliedKey);
    setDraft((d) => ({
      ...draftFrom(applied),
      actorName: d.actor_id === applied.actor_id ? d.actorName : "",
    }));
  }

  const ids = { type: useId(), range: useId() };
  const actorName =
    draft.actorName || (appliedActor?.id === draft.actor_id ? appliedActor.name : t`Selected user`);
  const actor: UserSummary | null = draft.actor_id ? { id: draft.actor_id, name: actorName } : null;

  const issues = validateAuditFilters(draft);
  const err = (field: AuditFilterField) => (issues[field] ? i18n._(issues[field]) : undefined);
  const typeError = err("entity_id");
  const rangeError = err("to") ?? err("from");

  const choose = (patch: Partial<Draft>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    if (hasIssues(validateAuditFilters(next))) return;
    list.setFilters({
      entity_type: next.entity_type || undefined,
      entity_id: next.entity_id || undefined,
      actor_id: next.actor_id || undefined,
      user_id: next.entity_type || next.entity_id || next.actor_id ? undefined : userId,
      from: next.from || undefined,
      to: next.to || undefined,
    });
  };

  const typeLabel = t`Entity type`;
  const personLabel = t`Person`;
  const dateLabel = t`Date`;
  const userLabel = t`User`;
  const entityText = entityLabel ?? t`Selected entity`;
  const fields: FilterBarField[] = [
    {
      key: "entity_type",
      active: applied.entity_type !== "",
      width: "w-52",
      control: (inline) => (
        <FilterField id={ids.type} label={typeLabel} error={typeError}>
          <SelectControl
            id={ids.type}
            value={draft.entity_type}
            allLabel={t`All types`}
            {...(inline ? { inlineLabel: typeLabel } : {})}
            options={knownEntityTypes.map((type) => ({
              value: type,
              label: i18n._(entityTypeLabels[type]),
            }))}
            onValueChange={(value) => choose({ entity_type: value ?? "", entity_id: "" })}
            aria-invalid={typeError ? true : undefined}
            aria-describedby={typeError ? `${ids.type}-error` : undefined}
          />
        </FilterField>
      ),
    },
    {
      key: "actor_id",
      active: applied.actor_id !== "",
      width: "w-52",
      control: (inline) => (
        <LazyPeoplePicker
          label={personLabel}
          value={actor}
          onValueChange={(next) =>
            choose({ actor_id: next?.id ?? "", actorName: next?.name ?? "" })
          }
          placeholder={inline ? personLabel : t`Anyone`}
          {...(inline ? {} : { className: ALL_CHOICE_INPUT_CLASS })}
        />
      ),
    },
    {
      key: "from",
      active: applied.from !== "" || applied.to !== "",
      width: "w-64",
      control: (inline) => (
        <FilterField
          id={ids.range}
          label={dateLabel}
          help={t`Range up to ${MAX_RANGE_DAYS} days`}
          error={rangeError}
        >
          {(errorId) => (
            <DateRangeField
              id={ids.range}
              value={{ from: draft.from, to: draft.to }}
              onChange={(range) => choose(range)}
              invalid={Boolean(rangeError)}
              describedBy={errorId}
              title={dateLabel}
              {...(inline ? { emptyText: dateLabel } : {})}
            />
          )}
        </FilterField>
      ),
    },
  ];
  const chips =
    userId || applied.entity_id ? (
      <>
        {userId ? (
          <span className="flex max-w-full min-w-0 items-center gap-1">
            <RemovableChip
              text={`${userLabel}: ${userName}`}
              removeLabel={t`Remove user filter`}
              onRemove={() => list.clearFilters(["user_id"])}
            />
            <HelpPopover label={userLabel}>
              {t`Events about this user and events by this user`}
            </HelpPopover>
          </span>
        ) : null}
        {applied.entity_id ? (
          <RemovableChip
            text={entityText}
            title={entityText}
            removeLabel={t`Remove entity filter`}
            onRemove={() => list.clearFilters(["entity_id"])}
          />
        ) : null}
      </>
    ) : null;

  return (
    <FilterBar
      label={t`Filter audit events`}
      fields={fields}
      chips={chips}
      onClear={() => list.clearFilters(auditClearKeys)}
    />
  );
}
