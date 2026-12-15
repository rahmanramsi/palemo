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

export const knowledgeFilterKeys = ["q", "kind", "division_id", "status", "comments"] as const;

export function KnowledgeFilters({ showDrafts }: { showDrafts: boolean }) {
  const { i18n } = useLingui();
  const { t } = useLinguiMacro();
  const list = useListSearch();
  const { q, kind, division_id: divisionId, status, comments } = knowledgeListRoute.useSearch();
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
        activeCount={[kind, divisionId, status, comments].filter(Boolean).length}
        className={
          showDrafts
            ? "md:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))]"
            : "md:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))]"
        }
      >
        {showDrafts ? (
          <SelectField
            label={t`Show`}
            value={status}
            allLabel={t`All documents`}
            options={[{ value: "draft" as const, label: t`My drafts` }]}
            onChange={(value) => list.setFilters({ status: value })}
          />
        ) : null}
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
        <SelectField
          label={t`Comments`}
          value={comments}
          allLabel={t`All documents`}
          options={[{ value: "open" as const, label: t`Has open comments` }]}
          onChange={(value) => list.setFilters({ comments: value })}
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
