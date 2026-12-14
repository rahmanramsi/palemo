// "Add user" membership fields (UserCreate): supervised divisions (role supervisor only) and teams.
// Both search the server while their list is open (F-6: `q` + `limit`, stale requests aborted);
// the shared lookups only name chips and the team's division.
import { useLingui } from "@lingui/react/macro";
import { useStore, type AnyFieldApi } from "@tanstack/react-form";
import { useState } from "react";

import { FormField } from "@/shared/forms/form-field";
import { useDebouncedValue } from "@/shared/lib/use-debounced-value";
import { useDivisionLookup, useDivisionSearch } from "@/shared/lookups/divisions";
import { useTeamSearch } from "@/shared/lookups/teams";
import { OptionMultiPicker, type MultiPickerSearch } from "@/shared/pickers/option-multi-picker";
import { REMOTE_LIMIT, REMOTE_Q_MAX } from "@/shared/pickers/remote-select";

/** Contract: UserCreate.division_ids / team_ids maxItems 50. */
const MAX_ITEMS = 50;

function useIds(field: AnyFieldApi): string[] {
  return useStore(field.store, (s) => s.value as string[]);
}

/** Search state of a chips picker: input text, open state and the debounced `q`. */
function useMultiSearch(): MultiPickerSearch & { q: string } {
  const [input, setInput] = useState("");
  const [open, setOpen] = useState(false);
  const q = useDebouncedValue(input.trim().slice(0, REMOTE_Q_MAX));
  return { input, setInput, open, setOpen, q };
}

export function DivisionIdsField({ field }: { field: AnyFieldApi }) {
  const { t } = useLingui();
  const value = useIds(field);
  const search = useMultiSearch();
  const result = useDivisionSearch(search.q, search.open, REMOTE_LIMIT);
  const lookup = useDivisionLookup();
  const labels = new Map(lookup.data?.options.map((d) => [d.id, d.name]));
  return (
    <FormField
      field={field}
      label={t`Supervised divisions`}
      description={t`Up to ${MAX_ITEMS} divisions`}
    >
      {(control) => (
        <OptionMultiPicker
          control={control}
          search={search}
          labels={labels}
          options={result.data ?? []}
          isLoading={result.isFetching}
          error={result.error}
          value={value}
          onValueChange={(ids) => field.handleChange(ids)}
          onBlur={field.handleBlur}
          placeholder={t`Search divisions`}
          emptyText={t`No divisions match`}
        />
      )}
    </FormField>
  );
}

export function TeamIdsField({ field }: { field: AnyFieldApi }) {
  const { t } = useLingui();
  const value = useIds(field);
  const search = useMultiSearch();
  const result = useTeamSearch(search.q, search.open, REMOTE_LIMIT);
  // Division names for the hints (shared labels lookup); a new user has no teams to name yet.
  const divisions = useDivisionLookup();
  // Team names repeat across divisions: show the division as a hint.
  const options = (result.data ?? []).map((team) => {
    const division = divisions.data?.byId.get(team.division_id)?.name;
    return { id: team.id, name: team.name, ...(division ? { hint: division } : {}) };
  });
  return (
    <FormField field={field} label={t`Teams`} description={t`Up to ${MAX_ITEMS} teams`}>
      {(control) => (
        <OptionMultiPicker
          control={control}
          search={search}
          options={options}
          isLoading={result.isFetching}
          error={result.error}
          value={value}
          onValueChange={(ids) => field.handleChange(ids)}
          onBlur={field.handleBlur}
          placeholder={t`Search teams`}
          emptyText={t`No teams match`}
        />
      )}
    </FormField>
  );
}
