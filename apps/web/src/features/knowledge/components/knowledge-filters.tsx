import { useLingui } from "@lingui/react";
import { useLingui as useLinguiMacro } from "@lingui/react/macro";
import { ListFilterIcon } from "lucide-react";
import { useId } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { knowledgeKindLabels, knowledgeKindOptions } from "@/features/knowledge/labels";
import { knowledgeListRoute } from "@/features/knowledge/queries";
import { FilterChips, type FilterChip } from "@/shared/data-table/filter-chips";
import { ListSearchBox } from "@/shared/data-table/list-search-box";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { SelectControl, type SelectControlProps } from "@/shared/forms/select-field";
import { cn } from "@/shared/lib/utils";

const Q_MAX = 200;

export const knowledgeFilterKeys = ["q", "kind", "status", "comments", "source"] as const;
const chosenKeys = ["kind", "status", "comments", "source"] as const;

function useKnowledgeFilterChips(): FilterChip[] {
  const { i18n } = useLingui();
  const { t } = useLinguiMacro();
  const { kind, status, comments, source } = knowledgeListRoute.useSearch();
  return [
    ...(source === "shared" ? [{ key: "source", name: t`Source`, value: t`Shared with me` }] : []),
    ...(status ? [{ key: "status", name: t`Show`, value: t`My drafts` }] : []),
    ...(kind ? [{ key: "kind", name: t`Kind`, value: i18n._(knowledgeKindLabels[kind]) }] : []),
    ...(comments ? [{ key: "comments", name: t`Comments`, value: t`Has open comments` }] : []),
  ];
}

export function KnowledgeFilterChips() {
  return <FilterChips chips={useKnowledgeFilterChips()} />;
}

function FilterSelect<T extends string>({
  label,
  ...control
}: { label: string } & Pick<
  SelectControlProps<T>,
  "value" | "options" | "onValueChange" | "allLabel" | "disabled"
>) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <SelectControl<T> id={id} {...control} />
    </div>
  );
}

function KnowledgeFilter({ showDrafts, iconOnly }: { showDrafts: boolean; iconOnly: boolean }) {
  const { i18n } = useLingui();
  const { t } = useLinguiMacro();
  const list = useListSearch();
  const { kind, status, comments, source } = knowledgeListRoute.useSearch();
  const shared = source === "shared";
  const count = useKnowledgeFilterChips().length;
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="outline"
            size={iconOnly ? "icon" : "default"}
            aria-label={count > 0 ? t`Filter, ${count} active` : t`Filter`}
            className={cn("relative shrink-0", iconOnly ? "size-11" : "pointer-coarse:h-11")}
          />
        }
      >
        <ListFilterIcon aria-hidden="true" />
        {iconOnly ? null : t`Filter`}
        {count > 0 || !iconOnly ? (
          <Badge
            aria-hidden="true"
            className={cn(
              "h-4.5 min-w-4.5 px-1 tabular-nums",
              count === 0 && "invisible",
              iconOnly && "absolute -end-1.5 -top-1.5",
            )}
          >
            {count}
          </Badge>
        ) : null}
      </PopoverTrigger>
      <PopoverContent align="end" aria-label={t`Filter`} className="grid w-64 gap-3 p-3">
        <FilterSelect
          label={t`Source`}
          value={source}
          allLabel={t`This division`}
          options={[{ value: "shared" as const, label: t`Shared with me` }]}
          onValueChange={(value) =>
            list.setFilters({
              source: value,
              ...(value ? { kind: undefined, status: undefined, comments: undefined } : {}),
            })
          }
        />
        {showDrafts ? (
          <FilterSelect
            label={t`Show`}
            value={status}
            allLabel={t`All documents`}
            options={[{ value: "draft" as const, label: t`My drafts` }]}
            disabled={shared}
            onValueChange={(value) => list.setFilters({ status: value })}
          />
        ) : null}
        <FilterSelect
          label={t`Kind`}
          value={kind}
          allLabel={t`All kinds`}
          options={knowledgeKindOptions.map((value) => ({
            value,
            label: i18n._(knowledgeKindLabels[value]),
          }))}
          disabled={shared}
          onValueChange={(value) => list.setFilters({ kind: value })}
        />
        <FilterSelect
          label={t`Comments`}
          value={comments}
          allLabel={t`All documents`}
          options={[{ value: "open" as const, label: t`Has open comments` }]}
          disabled={shared}
          onValueChange={(value) => list.setFilters({ comments: value })}
        />
        <Button
          type="button"
          variant="ghost"
          className="pointer-coarse:h-11"
          disabled={count === 0}
          onClick={() => list.clearFilters(chosenKeys)}
        >
          {t`Clear filters`}
        </Button>
      </PopoverContent>
    </Popover>
  );
}

export function KnowledgeSearchAndFilter({
  showDrafts,
  phone,
}: {
  showDrafts: boolean;
  phone: boolean;
}) {
  const { t } = useLinguiMacro();
  const { q } = knowledgeListRoute.useSearch();
  return (
    <div
      role="search"
      aria-label={t`Search knowledge`}
      className={cn("flex min-w-0 items-center gap-2", !phone && "w-84")}
    >
      <ListSearchBox
        q={q}
        maxLength={Q_MAX}
        placeholder={t`Title or text`}
        hint={[t`“exact words” finds a phrase`, t`-word leaves out a word`]}
        className="min-w-0 flex-1"
      />
      <KnowledgeFilter showDrafts={showDrafts} iconOnly={phone} />
    </div>
  );
}
