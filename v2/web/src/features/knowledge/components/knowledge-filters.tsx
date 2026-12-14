import { useLingui } from "@lingui/react";
import { useLingui as useLinguiMacro } from "@lingui/react/macro";

import { knowledgeKindLabels, knowledgeKindOptions } from "@/features/knowledge/labels";
import { knowledgeListRoute } from "@/features/knowledge/queries";
import { CollapsibleFilters } from "@/shared/data-table/collapsible-filters";
import { ListSearchBox } from "@/shared/data-table/list-search-box";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { SelectField } from "@/shared/forms/select-field";
import { DivisionSelectField } from "@/shared/pickers/division-select";

const Q_MAX = 200;

export const knowledgeFilterKeys = ["q", "kind", "division_id"] as const;

/** Filters for the knowledge list; every value lives in the URL (UX §9.3). */
export function KnowledgeFilters() {
  const { i18n } = useLingui();
  const { t } = useLinguiMacro();
  const list = useListSearch();
  const { q, kind, division_id: divisionId } = knowledgeListRoute.useSearch();
  return (
    <>
      <CollapsibleFilters
        label={t`Search knowledge`}
        search={
          <ListSearchBox
            q={q}
            maxLength={Q_MAX}
            placeholder={t`Title or text`}
            hint={[t`“exact words” finds a phrase`, t`-word leaves out a word`]}
            className="grid gap-1.5 md:col-span-2 lg:col-span-1"
          />
        }
        activeCount={[kind, divisionId].filter(Boolean).length}
        className="md:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]"
      >
        <SelectField
          label={t`Kind`}
          value={kind}
          allLabel={t`All kinds`}
          options={knowledgeKindOptions.map((value) => ({
            value,
            label: i18n._(knowledgeKindLabels[value]),
          }))}
          onChange={(value) => list.setFilters({ kind: value })}
        />
        <DivisionSelectField
          label={t`Division`}
          value={divisionId}
          allLabel={t`All divisions`}
          onValueChange={(value) => list.setFilters({ division_id: value })}
        />
      </CollapsibleFilters>
    </>
  );
}
