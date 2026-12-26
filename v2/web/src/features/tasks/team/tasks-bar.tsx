import { useLingui } from "@lingui/react/macro";
import { useNavigate } from "@tanstack/react-router";
import {
  ChevronDownIcon,
  EyeIcon,
  LayersIcon,
  SearchIcon,
  UserCheckIcon,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useWorkViewLabels } from "@/features/tasks/work-views/labels";
import { workViewIds, workViewSearch, type WorkViewId } from "@/features/tasks/work-views/model";
import { ListSearchBox } from "@/shared/data-table/list-search-box";
import { useListSearch } from "@/shared/data-table/use-list-search";

export const TASK_SEARCH_MAX_LENGTH = 200;

const viewIcons: Record<WorkViewId, LucideIcon> = {
  all: LayersIcon,
  assigned: UserCheckIcon,
  followed: EyeIcon,
};

export function TaskViewPicker({ view }: { view: WorkViewId }) {
  const { t } = useLingui();
  const labels = useWorkViewLabels();
  const navigate = useNavigate();
  const Icon = viewIcons[view];
  const current = labels[view];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="outline"
            className="min-w-0 shrink pointer-coarse:h-11"
            aria-label={t`View: ${current}`}
            data-task-view-picker=""
          />
        }
      >
        <Icon aria-hidden="true" data-icon="inline-start" className="max-md:hidden" />
        <span className="min-w-0 truncate">{current}</span>
        <ChevronDownIcon aria-hidden="true" data-icon="inline-end" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuRadioGroup
          value={view}
          onValueChange={(next: WorkViewId) =>
            void navigate({
              to: ".",
              search: (prev: Record<string, unknown>) => ({
                ...prev,
                view: workViewSearch(next).view,
                task: undefined,
              }),
              resetScroll: false,
            })
          }
        >
          {workViewIds.map((id) => {
            const ItemIcon = viewIcons[id];
            return (
              <DropdownMenuRadioItem key={id} value={id} closeOnClick>
                <ItemIcon aria-hidden="true" />
                {labels[id]}
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

type SearchState = "resting" | "opened" | "closed";

export function PhoneViewAndSearch({ view, q }: { view: WorkViewId; q: string | undefined }) {
  const { t } = useLingui();
  const list = useListSearch();
  const [state, setState] = useState<SearchState>("resting");
  if (state === "opened" || q !== undefined) {
    return (
      <ListSearchBox
        q={q}
        maxLength={TASK_SEARCH_MAX_LENGTH}
        placeholder={t`Title or number`}
        className="min-w-0 flex-1"
        autoFocus={state === "opened"}
        onFocus={() => setState("opened")}
        onClose={() => {
          setState("closed");
          if (q !== undefined) list.setFilters({ q: undefined }, { replace: true });
        }}
      />
    );
  }
  return (
    <>
      <TaskViewPicker view={view} />
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="ms-auto"
        aria-label={t`Search`}
        autoFocus={state === "closed"}
        onFocus={() => setState("resting")}
        onClick={() => setState("opened")}
        data-task-search-button=""
      >
        <SearchIcon aria-hidden="true" />
      </Button>
    </>
  );
}
