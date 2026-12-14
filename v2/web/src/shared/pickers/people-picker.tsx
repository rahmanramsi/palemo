// People combobox for pickers (UX §8.2 "Combobox ... dengan pencarian (debounce 300 ms)"): team
// members, division supervisors, KPI PIC, project people, task assignee. Suggestions come from
// `GET /people` (active users of the caller's tenant the caller may read), searched on the server
// (`filter={null}`): the typed text is debounced 300 ms, requests run only while the list is open,
// and a superseded request is aborted (the generated query passes React Query's AbortSignal).
// The value is full `UserSummary` objects, so chips/labels keep names the current page may not hold.
//
// Lazy-loadable: default export (see `LazyPeoplePicker` in ./lazy-people-picker.tsx).
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { keepPreviousData } from "@tanstack/react-query";
import { useId, useState, type ReactNode } from "react";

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
import type { FieldControlProps } from "@/shared/forms/form-field";
import { RequiredMark } from "@/shared/forms/required";
import { useDebouncedValue } from "@/shared/lib/use-debounced-value";
import { divisionNames, useDivisionLookup, type DivisionLookup } from "@/shared/lookups/divisions";
import { useIsMobile } from "@/shared/overlays/use-media-query";
import { ChipsDrawer } from "@/shared/pickers/chips-drawer";
import { ComboboxDrawer } from "@/shared/pickers/combobox-drawer";
import { OptionLabel } from "@/shared/pickers/option-label";

/** The API's `q` is 1–100 characters (prefix match on name). */
const Q_MAX = 100;
/** Suggestions per request (no pagination inside a combobox; refine with search). */
const SUGGESTION_LIMIT = 20;

/** Server-side filters of `GET /people` (status is implicit: only active users are returned). */
export type PeopleFilters = Pick<ListPeopleParams, "role" | "division_id">;

type CommonProps = {
  /**
   * Visible label. Omit it when the picker sits inside `FormField` and pass `control` instead
   * (FormField then renders label, description, required mark and error).
   */
  label?: ReactNode;
  description?: ReactNode;
  /** K-UX13 mark next to `label` (with `control`, FormField's `required` does this). */
  required?: boolean;
  /** Props from `FormField`'s render function (id, name, aria-invalid, aria-describedby). */
  control?: Partial<FieldControlProps>;
  filters?: PeopleFilters;
  disabled?: boolean;
  /** Empty value of the closed field ("Unassigned"); the phone Drawer's search keeps "Search by name". */
  placeholder?: string;
  onBlur?: () => void;
  /**
   * Phones only: the Drawer is open on mount (an inline editor opened by a "Change" tap goes
   * straight to the list, F-14). Desktop keeps the closed field.
   */
  openDrawerOnMount?: boolean;
  /** The list or Drawer opened or closed (after a pick too). */
  onOpenChange?: (open: boolean) => void;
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

function usePeopleSuggestions(q: string, enabled: boolean, filters: PeopleFilters | undefined) {
  const params: ListPeopleParams = {
    limit: SUGGESTION_LIMIT,
    ...(filters?.role ? { role: filters.role } : {}),
    ...(filters?.division_id ? { division_id: filters.division_id } : {}),
    ...(q ? { q } : {}),
  };
  return useListPeople(params, {
    query: { enabled, placeholderData: keepPreviousData, select: (page) => page.items },
  });
}

/**
 * Option text: the name, then the person's divisions as muted secondary text (F-6), so two people
 * with the same name can be told apart. `GET /people` has no email (api-gaps F-after-070).
 */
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
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const ownId = useId();
  const id = control?.id ?? ownId;
  const ownDescriptionId = !control && description ? `${id}-description` : undefined;
  const describedBy = control?.["aria-describedby"] ?? ownDescriptionId;
  const anchor = useComboboxAnchor();
  // Single mode shows the chosen name in the input; that text is not a search.
  const selectedName = props.multiple ? undefined : props.value?.name;
  const [input, setInput] = useState(selectedName ?? "");
  // Phones: single and chip pickers open a Drawer with its own search box (F-14).
  const drawer = useIsMobile();
  const [open, setOpenState] = useState(() => drawer && props.openDrawerOnMount === true);
  const setOpen = (next: boolean) => {
    setOpenState(next);
    props.onOpenChange?.(next);
  };
  // The input text is controlled, so a value set from outside (initial server value, form reset
  // after a save or "Load latest version") must also update the text, or the field looks empty.
  const [shownName, setShownName] = useState(selectedName);
  if (selectedName !== shownName) {
    setShownName(selectedName);
    setInput(selectedName ?? "");
  }
  const [drawerSearch, setDrawerSearch] = useState("");
  const typed = drawer ? drawerSearch.trim() : input.trim() === selectedName ? "" : input.trim();
  const q = useDebouncedValue(typed.slice(0, Q_MAX));
  const suggestions = usePeopleSuggestions(q, open && !disabled, filters);
  // Names repeat across a tenant: each option also shows the person's divisions (muted, F-6). The
  // shared lookup is one cached request, made only once a list has been opened.
  const divisions = useDivisionLookup({ enabled: open });
  const items = suggestions.data ?? [];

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
      {/* Inline (Drawer) lists have no popup to mark them empty: hide the slot when it has no text. */}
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
        // The Drawer's search box always prompts a search; `placeholder` is the empty field's value.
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
        // The Drawer's search box always prompts a search; `placeholder` is the empty field's value.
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
      <FieldLabel htmlFor={id} className="gap-1">
        {label}
        {required ? <RequiredMark /> : null}
      </FieldLabel>
      {picker}
      {/* Under the control, like FormField (UX §8.1). */}
      {description ? (
        <FieldDescription id={ownDescriptionId}>{description}</FieldDescription>
      ) : null}
    </Field>
  );
}

export default PeoplePicker;
