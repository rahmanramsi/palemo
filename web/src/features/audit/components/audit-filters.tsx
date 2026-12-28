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
import { FieldErrorMessage } from "@/shared/forms/field-error-message";
import { ControlErrorScope } from "@/shared/forms/form-field";
import type { FilterChip } from "@/shared/data-table/filter-chips";
import { ListToolbar } from "@/shared/data-table/list-toolbar";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { HelpPopover } from "@/shared/display/help-popover";
import { DateRangeField } from "@/features/audit/components/date-range-field";
import { SelectControl } from "@/shared/forms/select-field";
import { useFormat } from "@/shared/lib/format";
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
  const [controlError, setControlError] = useState<string | null>(null);
  const shown = error ?? controlError ?? undefined;
  const errorId = `${id}-error`;
  return (
    <Field data-invalid={shown ? true : undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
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
  const format = useFormat();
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

  const day = (value: string) => (value ? format.date(value) : "");
  const range = `${day(applied.from)} – ${day(applied.to)}`.trim();
  const userLabel = t`User`;
  const chips: FilterChip[] = [
    ...(userId ? [{ key: "user_id", name: userLabel, value: userName }] : []),
    ...(applied.entity_type
      ? [
          {
            key: "entity_type",
            clears: ["entity_type", "entity_id"],
            name: t`Entity type`,
            value: i18n._(entityTypeLabels[applied.entity_type]),
          },
        ]
      : []),
    ...(applied.entity_id
      ? [{ key: "entity_id", name: t`Entity`, value: entityLabel ?? t`Selected entity` }]
      : []),
    ...(applied.actor_id ? [{ key: "actor_id", name: t`By`, value: actorName }] : []),
    ...(applied.from || applied.to
      ? [{ key: "from", clears: ["from", "to"], name: t`Date`, value: range }]
      : []),
  ];

  return (
    <ListToolbar
      label={t`Filter audit events`}
      help={
        userId ? (
          <HelpPopover label={userLabel}>
            {t`Events about this user and events by this user`}
          </HelpPopover>
        ) : null
      }
      filter={{
        title: t`Filter audit events`,
        chips,
        fields: (
          <>
            <FilterField id={ids.type} label={t`Entity type`} error={typeError}>
              <SelectControl
                id={ids.type}
                value={draft.entity_type}
                allLabel={t`All types`}
                options={knownEntityTypes.map((type) => ({
                  value: type,
                  label: i18n._(entityTypeLabels[type]),
                }))}
                onValueChange={(value) => choose({ entity_type: value ?? "" })}
                aria-invalid={typeError ? true : undefined}
                aria-describedby={typeError ? `${ids.type}-error` : undefined}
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
              error={rangeError}
            >
              {(errorId) => (
                <DateRangeField
                  id={ids.range}
                  value={{ from: draft.from, to: draft.to }}
                  onChange={(range) => choose(range)}
                  invalid={Boolean(rangeError)}
                  describedBy={errorId}
                  title={t`Date`}
                />
              )}
            </FilterField>
          </>
        ),
      }}
    />
  );
}
