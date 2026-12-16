import { useLingui } from "@lingui/react/macro";
import { useQueries } from "@tanstack/react-query";

import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  labelFilterGroups,
  labelToneClass,
  type LabelFilterOption,
} from "@/features/tasks/labels/label-model";
import { divisionLabelsQueryOptions } from "@/features/tasks/labels/queries";
import { useDivisionLookup } from "@/shared/lookups/divisions";
import { cn } from "@/shared/lib/utils";

function Swatch({ option }: { option: LabelFilterOption }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-4 shrink-0 place-items-center rounded-full",
        labelToneClass(option.color),
      )}
    >
      <span className="size-2 rounded-full bg-current" />
    </span>
  );
}

export function LabelFilter({
  divisionIds,
  value,
  onChange,
  className,
}: {
  divisionIds: readonly string[];
  value: string | undefined;
  onChange: (labelId: string | undefined) => void;
  className?: string | undefined;
}) {
  const { t } = useLingui();
  const ids = [...new Set(divisionIds)];
  const results = useQueries({ queries: ids.map((id) => divisionLabelsQueryOptions(id)) });
  const divisions = useDivisionLookup({ enabled: ids.length > 1 });
  const loading = results.some((r) => r.isPending);
  const { grouped, groups } = labelFilterGroups(
    ids.map((id, i) => ({
      divisionId: id,
      divisionName: divisions.data?.byId.get(id)?.name ?? "…",
      labels: results[i]?.data?.items ?? [],
    })),
  );
  const options = groups.flatMap((g) => g.options);
  const selected = options.find((o) => o.value === value);
  const allLabel = t`All labels`;
  const items = (list: LabelFilterOption[]) =>
    list.map((o) => (
      <SelectItem key={o.value} value={o.value}>
        <Swatch option={o} />
        <span className="max-w-[24ch] truncate">{o.label}</span>
      </SelectItem>
    ));
  return (
    <Select<string | null>
      value={value ?? null}
      onValueChange={(next) => onChange(next ?? undefined)}
    >
      <SelectTrigger
        aria-label={t`Label`}
        aria-busy={loading || undefined}
        className={cn("w-full min-w-36 sm:w-fit sm:max-w-56", className)}
      >
        <SelectValue>
          {() =>
            selected ? (
              <>
                <Swatch option={selected} />
                <span className="truncate">{selected.label}</span>
              </>
            ) : value ? (
              loading ? (
                "…"
              ) : (
                t`Unknown`
              )
            ) : (
              allLabel
            )
          }
        </SelectValue>
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} align="start" className="max-h-80">
        <SelectItem value={null}>{allLabel}</SelectItem>
        {grouped
          ? groups.map((g) => (
              <SelectGroup key={g.divisionId}>
                <SelectLabel>{g.name}</SelectLabel>
                {items(g.options)}
              </SelectGroup>
            ))
          : items(options)}
      </SelectContent>
    </Select>
  );
}
