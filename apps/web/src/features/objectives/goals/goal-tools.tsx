import { useLingui } from "@lingui/react/macro";
import { ChevronsDownUpIcon, ChevronsUpDownIcon, Rows3Icon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { goalGroups, type GoalGroup } from "@/features/objectives/goals/goal-search";
import type { GoalTable } from "@/features/objectives/goals/use-goal-table";
import { FilterButton } from "@/shared/data-table/filter-button";
import { FilterCheckbox } from "@/shared/data-table/filter-checkbox";

function GoalFilters({ table }: { table: GoalTable }) {
  const { t } = useLingui();
  const { filter, filterCount, setFilter, clearFilters } = table;
  return (
    <FilterButton count={filterCount} title={t`Filter KPIs`} align="end">
      <FilterCheckbox
        label={t`Needs actual`}
        checked={filter.needsActual}
        onChange={(needsActual) => setFilter({ needsActual })}
      />
      <FilterCheckbox
        label={t`No PIC`}
        checked={filter.withoutPic}
        onChange={(withoutPic) => setFilter({ withoutPic })}
      />
      <FilterCheckbox
        label={t`Late`}
        checked={filter.late}
        onChange={(late) => setFilter({ late })}
      />
      <Button
        type="button"
        variant="ghost"
        className="justify-self-start"
        disabled={filterCount === 0}
        focusableWhenDisabled
        onClick={clearFilters}
      >
        {t`Clear filters`}
      </Button>
    </FilterButton>
  );
}

function GroupMenu({ table }: { table: GoalTable }) {
  const { t } = useLingui();
  const labels: Record<GoalGroup, string> = {
    mission: t`Mission`,
    pic: t`PIC`,
    kpi: t`No grouping`,
  };
  const label = labels[table.group];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="outline"
            aria-label={t`Group by: ${label}`}
            title={t`Group by: ${label}`}
            className="shrink-0 pointer-coarse:h-11 max-md:w-11 max-md:px-0"
          />
        }
      >
        <Rows3Icon aria-hidden="true" />
        <span className="max-md:hidden">{t`Group`}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuRadioGroup
          value={table.group}
          onValueChange={(value: GoalGroup) => table.setGroup(value)}
        >
          {goalGroups.map((group) => (
            <DropdownMenuRadioItem key={group} value={group} closeOnClick>
              {labels[group]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function GoalTools({ table }: { table: GoalTable }) {
  const { t } = useLingui();
  const { branches, everythingOpen, setOpen } = table;
  const label = everythingOpen ? t`Collapse all` : t`Expand all`;
  const Icon = everythingOpen ? ChevronsDownUpIcon : ChevronsUpDownIcon;
  return (
    <>
      <GoalFilters table={table} />
      <GroupMenu table={table} />
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={label}
        title={label}
        className="shrink-0 text-muted-foreground pointer-coarse:size-11"
        disabled={branches.length === 0}
        focusableWhenDisabled
        onClick={() => setOpen(branches, !everythingOpen)}
      >
        <Icon aria-hidden="true" />
      </Button>
    </>
  );
}
