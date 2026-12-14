// Lazy chunk of KnowledgeLinksSection: the "Link knowledge" combobox (GET /knowledge?q=, debounced
// 300 ms, runs only while open). Picking an item links it at once; errors stay under the field.
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useEffect, useId, useState } from "react";

import { problemMessage } from "@/api/problem-messages";
import { Button } from "@/components/ui/button";
import { knowledgeKindLabels } from "@/features/knowledge/labels";
import { useKnowledgeSearch } from "@/features/knowledge/links/knowledge-search";
import { RemoteSelectControl, useRemoteSearch } from "@/shared/pickers/remote-select";

export default function KnowledgeLinkPicker({
  divisionId,
  excludeIds,
  onPick,
  onCancel,
}: {
  divisionId?: string | undefined;
  excludeIds: readonly string[];
  onPick: (knowledgeId: string) => Promise<void>;
  onCancel: () => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const id = useId();
  const [value, setValue] = useState<string | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const search = useRemoteSearch(value, undefined);
  const result = useKnowledgeSearch({ q: search.q, open: search.open, divisionId });
  const options = result.items
    ?.filter((k) => !excludeIds.includes(k.id))
    .map((k) => ({
      value: k.id,
      label: `${k.title} · ${i18n._(knowledgeKindLabels[k.kind])} · ${k.division_name}`,
    }));

  // Opened by the "Link knowledge" button: focus the field and show the list.
  const { setOpen, drawer } = search;
  useEffect(() => {
    if (!drawer) document.getElementById(id)?.focus();
    setOpen(true);
  }, [id, drawer, setOpen]);

  return (
    <div className="grid gap-2">
      <div className="flex min-w-0 items-start gap-2">
        <div className="min-w-0 flex-1">
          <RemoteSelectControl
            id={id}
            search={search}
            options={options}
            isFetching={result.isFetching}
            error={result.error}
            value={value}
            disabled={busy}
            aria-label={t`Knowledge to link`}
            placeholder={t`Search knowledge`}
            noneText={t`No knowledge found`}
            triggerLabel={t`Show knowledge`}
            fallbackTitle={t`Link knowledge`}
            {...(error ? { "aria-invalid": true } : {})}
            onValueChange={(next) => {
              setValue(next);
              setError(null);
              if (!next) return;
              setBusy(true);
              onPick(next)
                .catch((e: unknown) => {
                  setError(e);
                  setValue(undefined);
                })
                .finally(() => setBusy(false));
            }}
          />
        </div>
        <Button
          type="button"
          variant="ghost"
          className="shrink-0 pointer-coarse:h-11"
          onClick={onCancel}
        >
          {t`Cancel`}
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {i18n._(problemMessage(error))}
        </p>
      ) : null}
    </div>
  );
}
