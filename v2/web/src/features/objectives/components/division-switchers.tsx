import { useLingui } from "@lingui/react/macro";
import { useNavigate } from "@tanstack/react-router";
import { ArrowLeftRightIcon } from "lucide-react";
import { useEffect } from "react";

import { useObjectiveAccess } from "@/features/objectives/access";
import { ErrorState } from "@/shared/async/error-state";
import { storageKeys, writePreference } from "@/app/preferences-storage";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { useDivisionLookup } from "@/shared/lookups/divisions";

export type DivisionChoice = {
  /** `error`: the division lookup failed and no division can be chosen without it. */
  status: "loading" | "ready" | "none" | "error";
  divisionId: string | undefined;
  options: { value: string; label: string }[];
  /** True for users who see every division (they switch through the Divisions list instead). */
  all: boolean;
  /** The lookup's error (names unknown), also while a division is still chosen. */
  lookupError: unknown;
  retryLookup: () => void;
};

/**
 * The divisions the caller works with: supervised + member divisions from `/me`, or every readable
 * division for managers/admins (and the dev role preview). `?division=` wins when present; the
 * server still decides access (403/404 for a division the caller may not read).
 */
export function useDivisionChoice(fromUrl: string | undefined): DivisionChoice {
  const { t } = useLingui();
  const access = useObjectiveAccess();
  const all = access.ownDivisionIds === null;
  const lookup = useDivisionLookup();
  const names = lookup.data?.byId;
  const ids = all
    ? (lookup.data?.options.map((o) => o.id) ?? [])
    : [...(access.ownDivisionIds ?? [])];
  if (fromUrl && !ids.includes(fromUrl)) ids.push(fromUrl);
  const options = ids.map((id) => ({
    value: id,
    label: names?.get(id)?.name ?? (lookup.isPending ? t`Loading…` : t`Division`),
  }));
  const divisionId = fromUrl ?? ids[0];
  const lookupError = lookup.error;
  const retryLookup = () => void lookup.refetch();
  const base = { options, all, lookupError, retryLookup };
  if (divisionId) return { ...base, status: "ready", divisionId };
  // A failed lookup is an error with retry, never "You are not in a division yet".
  if (all && lookup.isError) return { ...base, status: "error", divisionId: undefined };
  if (all && lookup.isPending) return { ...base, status: "loading", divisionId: undefined };
  return { ...base, status: "none", divisionId: undefined };
}

/**
 * Division switcher for users who work in several divisions of their own (supervisors, staff):
 * they have no Divisions list to go back to. Users who see every division switch through the list
 * (the breadcrumb), so they get no switcher (F-r3-010). Year lives on the Objectives page only.
 */
export function DivisionSwitcher({
  choice,
  from,
}: {
  choice: DivisionChoice;
  /** The division page this sits on (Objectives, KPIs or Members); all accept `division`. */
  from: "/division/" | "/division/kpis" | "/division/members";
}) {
  const { t } = useLingui();
  const navigate = useNavigate({ from });
  const shown = !choice.all && choice.options.length >= 2;
  // Remembered for the boot skeleton of the next load (theme-init.js, D-25, F-r8-010).
  const known = choice.status === "ready";
  useEffect(() => {
    if (known) writePreference(storageKeys.bootSwitcher, shown ? "1" : "0");
  }, [known, shown]);
  if (!shown) return null;
  // A compact "Switch division" control, not a labelled field (F-r8-022): the h1 above already
  // names the current division, which the open list marks as selected.
  return (
    <div className="grid justify-items-start gap-2">
      {choice.lookupError ? <DivisionLookupError choice={choice} /> : null}
      <Select<string>
        value={choice.divisionId ?? null}
        onValueChange={(division) => {
          if (division)
            void navigate({ search: (prev) => ({ ...prev, division, cursor: undefined }) });
        }}
      >
        <SelectTrigger
          size="sm"
          className="max-w-full gap-1.5 pointer-coarse:data-[size=sm]:h-11"
          data-slot="division-switcher"
          // role=combobox takes no name from content: name it explicitly (same words as shown).
          aria-label={t`Switch division`}
        >
          <ArrowLeftRightIcon aria-hidden="true" className="text-muted-foreground" />
          <span>{t`Switch division`}</span>
        </SelectTrigger>
        <SelectContent
          align="start"
          alignItemWithTrigger={false}
          className="max-w-[min(20rem,calc(100vw-2rem))]"
        >
          {choice.options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              <span className="min-w-0 whitespace-normal [overflow-wrap:anywhere]">{o.label}</span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** Compact error with retry for a failed division lookup (the names in the picker are unknown). */
export function DivisionLookupError({ choice }: { choice: DivisionChoice }) {
  const { t } = useLingui();
  return (
    <ErrorState
      error={choice.lookupError}
      onRetry={choice.retryLookup}
      title={t`Division choices couldn’t be loaded`}
      className="w-full justify-items-start py-3 text-left"
    />
  );
}
