import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";

import { knowledgeKindLabels } from "@/features/knowledge/labels";
import { useKnowledgeSearch } from "@/features/objectives/knowledge-search";
import { RemoteSelectControl, type RemoteSearch } from "@/shared/pickers/remote-select";

export function EvidenceKnowledgeSelect({
  id,
  search,
  divisionId,
  excludeIds,
  value,
  disabled,
  invalid,
  onPick,
}: {
  id: string;
  search: RemoteSearch;
  divisionId: string;
  excludeIds: readonly string[];
  value?: string | undefined;
  disabled: boolean;
  invalid: boolean;
  onPick: (picked: { id: string; title: string } | null) => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const result = useKnowledgeSearch({ q: search.q, open: search.open, divisionId });
  const options = result.items
    ?.filter((k) => !excludeIds.includes(k.id))
    .map((k) => ({
      value: k.id,
      label: `${k.title} · ${i18n._(knowledgeKindLabels[k.kind])} · ${k.division_name}`,
    }));
  return (
    <RemoteSelectControl
      id={id}
      search={search}
      options={options}
      isFetching={result.isFetching}
      error={result.error}
      value={value}
      disabled={disabled}
      aria-label={t`Add knowledge`}
      placeholder={t`Search knowledge`}
      noneText={t`No knowledge found`}
      triggerLabel={t`Show knowledge`}
      fallbackTitle={t`Add knowledge`}
      {...(invalid ? { "aria-invalid": true } : {})}
      onValueChange={(next) =>
        onPick(
          next ? { id: next, title: result.items?.find((k) => k.id === next)?.title ?? "" } : null,
        )
      }
    />
  );
}
