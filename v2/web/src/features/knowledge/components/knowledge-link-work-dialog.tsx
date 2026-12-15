import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useId, useState } from "react";

import { problemMessage } from "@/api/problem-messages";
import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import type { KnowledgeLinkTargetType } from "@/api/generated/model/knowledgeLinkTargetType";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/toast-manager";
import { useLinkableTargets } from "@/features/knowledge/links/linkable-targets";
import { useLinkKnowledgeToTarget } from "@/features/knowledge/links/mutations";
import { SelectField, type SelectOption } from "@/shared/forms/select-field";
import { OverlayBody, OverlayFooter } from "@/shared/overlays/overlay-layout";
import { ResponsiveDialog } from "@/shared/overlays/responsive-dialog";
import { RemoteSelectControl, useRemoteSearch } from "@/shared/pickers/remote-select";

export type LinkedTargetChoice = { type: KnowledgeLinkTargetType; id: string; label: string };

export function TargetPicker({
  item,
  type,
  typeLabel,
  includeLinked = false,
  onLinked,
}: {
  item: KnowledgeDetail;
  type: KnowledgeLinkTargetType;
  typeLabel: string;
  includeLinked?: boolean;
  onLinked: (choice: LinkedTargetChoice) => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const id = useId();
  const errorId = useId();
  const [value, setValue] = useState<string | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const search = useRemoteSearch(value, undefined);
  const linked = new Set(
    includeLinked ? [] : item.linked_targets.filter((l) => l.type === type).map((l) => l.id),
  );
  const result = useLinkableTargets({
    type,
    q: search.q,
    open: search.open,
    divisionId: item.division_id,
    excludeIds: linked,
  });
  const linkTo = useLinkKnowledgeToTarget(item.id);
  const pick = (next: string | undefined) => {
    setValue(next);
    setError(null);
    if (!next) return;
    const label = result.options?.find((o) => o.value === next)?.label ?? typeLabel;
    setBusy(true);
    linkTo(type, next)
      .then(() => {
        toast.add({ type: "success", title: t`Linked to ${label}` });
        onLinked({ type, id: next, label });
      })
      .catch((e: unknown) => {
        setError(e);
        setValue(undefined);
      })
      .finally(() => setBusy(false));
  };
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{typeLabel}</Label>
      <RemoteSelectControl
        id={id}
        search={search}
        options={result.options}
        isFetching={result.isFetching}
        error={result.error}
        value={value}
        disabled={busy}
        placeholder={t`Search`}
        noneText={t`Nothing to link`}
        triggerLabel={t`Show ${typeLabel}`}
        fallbackTitle={typeLabel}
        {...(error ? { "aria-invalid": true, "aria-describedby": errorId } : {})}
        onValueChange={pick}
      />
      {error ? (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {i18n._(problemMessage(error))}
        </p>
      ) : null}
    </div>
  );
}

export function useLinkTargetTypes() {
  const { t } = useLingui();
  const typeOptions: SelectOption<KnowledgeLinkTargetType>[] = [
    { value: "kpi", label: t`KPI` },
    { value: "objective", label: t`Objective` },
    { value: "project", label: t`Project` },
    { value: "task", label: t`Task` },
  ];
  return typeOptions;
}

export default function KnowledgeLinkWorkDialog({
  item,
  open,
  onClose,
}: {
  item: KnowledgeDetail;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const [type, setType] = useState<KnowledgeLinkTargetType>("kpi");
  const typeOptions = useLinkTargetTypes();
  const typeLabel = typeOptions.find((o) => o.value === type)?.label ?? t`KPI`;
  return (
    <ResponsiveDialog open={open} onClose={onClose} title={t`Add link`}>
      <OverlayBody>
        <SelectField<KnowledgeLinkTargetType>
          label={t`Type`}
          value={type}
          options={typeOptions}
          onChange={(next) => setType(next ?? "kpi")}
        />
        <TargetPicker key={type} item={item} type={type} typeLabel={typeLabel} onLinked={onClose} />
      </OverlayBody>
      <OverlayFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          {t`Close`}
        </Button>
      </OverlayFooter>
    </ResponsiveDialog>
  );
}
