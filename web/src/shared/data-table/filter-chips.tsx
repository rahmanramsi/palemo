import { useLingui } from "@lingui/react/macro";
import { XIcon } from "lucide-react";
import { useId } from "react";

import { Button } from "@/components/ui/button";
import { useListSearch } from "@/shared/data-table/use-list-search";

export type FilterChip = {
  key: string;
  clears?: readonly string[];
  name?: string;
  value: string;
};

const paramsOf = (chip: FilterChip) => chip.clears ?? [chip.key];

const chipText = ({ name, value }: FilterChip) => (name ? `${name}: ${value}` : value);

export function FilterChips({ chips }: { chips: readonly FilterChip[] }) {
  const { t } = useLingui();
  const list = useListSearch();
  const chipsId = useId();
  if (chips.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span id={chipsId} className="sr-only">
        {t`Active filters`}
      </span>
      <ul aria-labelledby={chipsId} className="contents">
        {chips.map((chip) => {
          const text = chipText(chip);
          return (
            <li key={chip.key} className="min-w-0">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="max-w-full pointer-coarse:h-9"
                aria-label={t`Remove filter ${text}`}
                onClick={() => list.clearFilters(paramsOf(chip))}
                data-filter-chip={chip.key}
              >
                <span className="truncate">
                  {chip.name ? <span className="text-muted-foreground">{chip.name}: </span> : null}
                  {chip.value}
                </span>
                <XIcon aria-hidden="true" data-icon="inline-end" />
              </Button>
            </li>
          );
        })}
      </ul>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="pointer-coarse:h-9"
        onClick={() => list.clearFilters(chips.flatMap(paramsOf))}
      >
        {t`Clear all`}
      </Button>
    </div>
  );
}
