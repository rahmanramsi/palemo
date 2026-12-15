import { useLingui } from "@lingui/react/macro";
import { useNavigate } from "@tanstack/react-router";
import { ArrowLeftRightIcon } from "lucide-react";
import { useEffect } from "react";

import { useObjectiveAccess } from "@/features/objectives/access";
import { ErrorState } from "@/shared/async/error-state";
import { storageKeys, writePreference } from "@/app/preferences-storage";
import { useSession } from "@/app/session";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { useDivisionLookup } from "@/shared/lookups/divisions";

export type DivisionChoice = {
  status: "loading" | "ready" | "none" | "error";
  divisionId: string | undefined;
  options: { value: string; label: string }[];
  all: boolean;
  lookupError: unknown;
  retryLookup: () => void;
};

export function useDivisionChoice(fromUrl: string | undefined): DivisionChoice {
  const { t } = useLingui();
  const access = useObjectiveAccess();
  const { me } = useSession();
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
  const defaultId = me?.default_division_id;
  const divisionId = fromUrl ?? (defaultId && ids.includes(defaultId) ? defaultId : ids[0]);
  const lookupError = lookup.error;
  const retryLookup = () => void lookup.refetch();
  const base = { options, all, lookupError, retryLookup };
  if (divisionId) return { ...base, status: "ready", divisionId };
  if (all && lookup.isError) return { ...base, status: "error", divisionId: undefined };
  if (all && lookup.isPending) return { ...base, status: "loading", divisionId: undefined };
  return { ...base, status: "none", divisionId: undefined };
}

export function DivisionSwitcher({
  choice,
  from,
}: {
  choice: DivisionChoice;
  from: "/division/" | "/division/kpis" | "/division/tasks" | "/division/members";
}) {
  const { t } = useLingui();
  const navigate = useNavigate({ from });
  const shown = !choice.all && choice.options.length >= 2;
  const known = choice.status === "ready";
  useEffect(() => {
    if (known) writePreference(storageKeys.bootSwitcher, shown ? "1" : "0");
  }, [known, shown]);
  if (!shown) return null;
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
