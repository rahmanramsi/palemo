import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { keepPreviousData } from "@tanstack/react-query";
import { useId, useState, type ReactNode } from "react";

import { useListMentionCandidates } from "@/api/generated/endpoints/tasks/tasks";
import { useListPeople } from "@/api/generated/endpoints/users/users";
import type { ListPeopleParams } from "@/api/generated/model/listPeopleParams";
import type { UserSummary } from "@/api/generated/model/userSummary";
import { problemMessage } from "@/api/problem-messages";
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from "@/components/ui/combobox";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { useFilterLabelsHidden } from "@/shared/forms/filter-labels";
import type { FieldControlProps } from "@/shared/forms/form-field";
import { RequiredMark } from "@/shared/forms/required";
import { useDebouncedValue } from "@/shared/lib/use-debounced-value";
import { divisionNames, useDivisionLookup, type DivisionLookup } from "@/shared/lookups/divisions";
import { useIsMobile } from "@/shared/overlays/use-media-query";
import { ChipsDrawer } from "@/shared/pickers/chips-drawer";
import { ComboboxDrawer } from "@/shared/pickers/combobox-drawer";
import { OptionLabel } from "@/shared/pickers/option-label";

const Q_MAX = 100;
const SUGGESTION_LIMIT = 20;

export type PeopleFilters = Pick<ListPeopleParams, "tenant_role" | "division_id" | "purpose">;

type CommonProps = {
  label?: ReactNode;
  description?: ReactNode;
  required?: boolean;
  control?: Partial<FieldControlProps>;
  filters?: PeopleFilters;
  taskReadersOf?: string;
  hidden?: readonly string[];
  disabled?: boolean;
  placeholder?: string;
  onBlur?: () => void;
  className?: string;
};

export type PeoplePickerProps = CommonProps &
  (
    | {
        multiple: true;
        value: readonly UserSummary[];
        onValueChange: (next: UserSummary[]) => void;
      }
    | {
        multiple?: false;
        value: UserSummary | null;
        onValueChange: (next: UserSummary | null) => void;
      }
  );

function usePeopleSuggestions(
  q: string,
  enabled: boolean,
  filters: PeopleFilters | undefined,
  taskId: string | undefined,
) {
  const params: ListPeopleParams = {
    limit: SUGGESTION_LIMIT,
    ...(filters?.tenant_role ? { tenant_role: filters.tenant_role } : {}),
    ...(filters?.division_id ? { division_id: filters.division_id } : {}),
    ...(filters?.purpose ? { purpose: filters.purpose } : {}),
    ...(q ? { q } : {}),
  };
  const people = useListPeople(params, {
    query: {
      enabled: enabled && !taskId,
      placeholderData: keepPreviousData,
      select: (page) => page.items,
    },
  });
  const readers = useListMentionCandidates(
    taskId ?? "",
    { limit: SUGGESTION_LIMIT, ...(q ? { q } : {}) },
    {
      query: {
        enabled: enabled && Boolean(taskId),
        placeholderData: keepPreviousData,
        select: (page) => page.items,
      },
    },
  );
  return taskId ? readers : people;
}

function PersonOption({
  person,
  lookup,
}: {
  person: UserSummary;
  lookup: DivisionLookup | undefined;
}) {
  const detail = divisionNames(lookup, person.division_ids ?? []).join(", ");
  return <OptionLabel label={person.name} detail={detail || undefined} />;
}

export function PeoplePicker(props: PeoplePickerProps) {
  const { label, description, required, control, filters, disabled = false, className } = props;
  const labelHidden = useFilterLabelsHidden();
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const ownId = useId();
  const id = control?.id ?? ownId;
  const ownDescriptionId = !control && description ? `${id}-description` : undefined;
  const describedBy = control?.["aria-describedby"] ?? ownDescriptionId;
  const anchor = useComboboxAnchor();
  const selectedName = props.multiple ? undefined : props.value?.name;
  const [input, setInput] = useState(selectedName ?? "");
  const drawer = useIsMobile();
  const [open, setOpen] = useState(false);
  const [shownName, setShownName] = useState(selectedName);
  if (selectedName !== shownName) {
    setShownName(selectedName);
    setInput(selectedName ?? "");
  }
  const [drawerSearch, setDrawerSearch] = useState("");
  const typed = drawer ? drawerSearch.trim() : input.trim() === selectedName ? "" : input.trim();
  const q = useDebouncedValue(typed.slice(0, Q_MAX));
  const suggestions = usePeopleSuggestions(q, open && !disabled, filters, props.taskReadersOf);
  const divisions = useDivisionLookup({ enabled: open });
  const items = (suggestions.data ?? []).filter((p) => !props.hidden?.includes(p.id));

  const emptyText = suggestions.error
    ? i18n._(problemMessage(suggestions.error))
    : suggestions.isFetching
      ? t`Searching…`
      : q
        ? t`No people match “${q}”`
        : t`No people found`;

  const inputProps = {
    id,
    "aria-describedby": describedBy,
    "aria-invalid": control?.["aria-invalid"],
    "aria-required": (control?.required ?? required) || undefined,
    placeholder: props.placeholder ?? t`Search by name`,
    maxLength: Q_MAX,
    autoComplete: "off",
    onBlur: props.onBlur,
  };

  const shared = {
    items,
    inputValue: input,
    onInputValueChange: setInput,
    open,
    onOpenChange: setOpen,
    filter: null,
    itemToStringLabel: (u: UserSummary) => u.name,
    itemToStringValue: (u: UserSummary) => u.id,
    isItemEqualToValue: (a: UserSummary, b: UserSummary) => a.id === b.id,
    disabled,
    ...(control?.name ? { name: control.name } : {}),
  };

  const list = (
    <>
      <ComboboxEmpty className={drawer ? "flex empty:hidden" : undefined}>
        {emptyText}
      </ComboboxEmpty>
      <ComboboxList aria-busy={suggestions.isFetching || undefined}>
        {(person: UserSummary) => (
          <ComboboxItem key={person.id} value={person}>
            <PersonOption person={person} lookup={divisions.data} />
          </ComboboxItem>
        )}
      </ComboboxList>
    </>
  );

  const picker =
    drawer && props.multiple ? (
      <ChipsDrawer<UserSummary>
        id={id}
        name={control?.name}
        value={props.value}
        onValueChange={props.onValueChange}
        items={items}
        itemToStringLabel={shared.itemToStringLabel}
        itemToStringValue={shared.itemToStringValue}
        isItemEqualToValue={shared.isItemEqualToValue}
        renderChip={(person) => (
          <span className="max-w-[16ch] truncate" title={person.name}>
            {person.name}
          </span>
        )}
        removeLabel={(person) => {
          const name = person.name;
          return t`Remove ${name}`;
        }}
        search={drawerSearch}
        onSearchChange={setDrawerSearch}
        open={open}
        onOpenChange={setOpen}
        list={list}
        fallbackTitle={t`Choose people`}
        disabled={disabled}
        placeholder={inputProps.placeholder}
        searchPlaceholder={t`Search by name`}
        maxLength={Q_MAX}
        onBlur={props.onBlur}
        aria-describedby={describedBy}
        aria-invalid={inputProps["aria-invalid"]}
        aria-required={inputProps["aria-required"]}
      />
    ) : drawer ? (
      <ComboboxDrawer<UserSummary>
        id={id}
        name={control?.name}
        value={props.multiple ? null : props.value}
        display={props.multiple ? "" : (props.value?.name ?? "")}
        onValueChange={(next) => {
          if (!props.multiple) props.onValueChange(next);
        }}
        search={drawerSearch}
        onSearchChange={setDrawerSearch}
        open={open}
        onOpenChange={setOpen}
        items={items}
        itemToStringLabel={shared.itemToStringLabel}
        itemToStringValue={shared.itemToStringValue}
        isItemEqualToValue={shared.isItemEqualToValue}
        list={list}
        fallbackTitle={t`Choose a person`}
        triggerLabel={t`Show people`}
        clearText={t`Clear selection`}
        disabled={disabled}
        placeholder={inputProps.placeholder}
        searchPlaceholder={t`Search by name`}
        maxLength={Q_MAX}
        onBlur={props.onBlur}
        aria-describedby={describedBy}
        aria-invalid={inputProps["aria-invalid"]}
        aria-required={inputProps["aria-required"]}
      />
    ) : props.multiple ? (
      <Combobox
        {...shared}
        multiple
        value={props.value as UserSummary[]}
        onValueChange={(next: UserSummary[]) => props.onValueChange(next)}
      >
        <ComboboxChips ref={anchor}>
          <ComboboxValue>
            {(selected: UserSummary[]) =>
              selected.map((person) => {
                const name = person.name;
                return (
                  <ComboboxChip key={person.id} removeLabel={t`Remove ${name}`}>
                    <span className="max-w-[16ch] truncate" title={name}>
                      {name}
                    </span>
                  </ComboboxChip>
                );
              })
            }
          </ComboboxValue>
          <ComboboxChipsInput {...inputProps} className="bg-transparent" />
        </ComboboxChips>
        <ComboboxContent anchor={anchor}>{list}</ComboboxContent>
      </Combobox>
    ) : (
      <Combobox
        {...shared}
        value={props.value}
        onValueChange={(next: UserSummary | null) => props.onValueChange(next)}
      >
        <ComboboxInput
          {...inputProps}
          showClear={Boolean(props.value) && !disabled}
          triggerLabel={t`Show people`}
          clearLabel={t`Clear selection`}
          disabled={disabled}
          className="w-full"
        />
        <ComboboxContent>{list}</ComboboxContent>
      </Combobox>
    );

  if (control || label === undefined) {
    return className ? <div className={className}>{picker}</div> : picker;
  }
  return (
    <Field className={className}>
      <FieldLabel htmlFor={id} className={labelHidden ? "sr-only" : "gap-1"}>
        {label}
        {required ? <RequiredMark /> : null}
      </FieldLabel>
      {picker}
      {description ? (
        <FieldDescription id={ownDescriptionId}>{description}</FieldDescription>
      ) : null}
    </Field>
  );
}

export default PeoplePicker;
