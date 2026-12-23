import { useLingui } from "@lingui/react";
import { useLingui as useLinguiMacro } from "@lingui/react/macro";

import { knowledgeKindLabels, knowledgeKindOptions } from "@/features/knowledge/labels";
import { knowledgeListRoute } from "@/features/knowledge/queries";
import { CollapsibleFilters } from "@/shared/data-table/collapsible-filters";
import { ListSearchBox } from "@/shared/data-table/list-search-box";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { SelectField } from "@/shared/forms/select-field";

const Q_MAX = 200;

export const knowledgeFilterKeys = ["q", "kind", "status", "comments", "source"] as const;

export function KnowledgeFilters({ showDrafts }: { showDrafts: boolean }) {
  const { i18n } = useLingui();
  const { t } = useLinguiMacro();
  const list = useListSearch();
  const { q, kind, status, comments, source } = knowledgeListRoute.useSearch();
  const shared = source === "shared";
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
            className="grid gap-1.5 md:col-span-full"
          />
        }
        activeCount={[kind, status, comments, source].filter(Boolean).length}
        className={shared ? "md:grid-cols-1" : showDrafts ? "md:grid-cols-4" : "md:grid-cols-3"}
      >
        <SelectField
          label={t`Source`}
          value={source}
          allLabel={t`This division`}
          options={[{ value: "shared" as const, label: t`Shared with me` }]}
          onChange={(value) =>
            list.setFilters({
              source: value,
              ...(value ? { kind: undefined, status: undefined, comments: undefined } : {}),
            })
          }
        />
        {shared ? null : showDrafts ? (
          <SelectField
            label={t`Show`}
            value={status}
            allLabel={t`All documents`}
            options={[{ value: "draft" as const, label: t`My drafts` }]}
            onChange={(value) => list.setFilters({ status: value })}
          />
        ) : null}
        {shared ? null : (
          <>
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
          </>
        )}
      </CollapsibleFilters>
    </>
  );
}
