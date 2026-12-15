import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useId, useState } from "react";

import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import type { KnowledgeKind } from "@/api/generated/model/knowledgeKind";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { KnowledgeChanges } from "@/features/knowledge/mutations";
import {
  knowledgeKindDescriptions,
  knowledgeKindLabels,
  knowledgeKindOptions,
} from "@/features/knowledge/labels";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { SelectControl } from "@/shared/forms/select-field";
import { OverlayBody, OverlayFooter } from "@/shared/overlays/overlay-layout";
import { ResponsiveDialog } from "@/shared/overlays/responsive-dialog";

export default function DetailsDialog({
  item,
  open,
  onClose,
  onSave,
}: {
  item: KnowledgeDetail;
  open: boolean;
  onClose: () => void;
  onSave: (changes: KnowledgeChanges) => Promise<unknown>;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const kindId = useId();
  const [kind, setKind] = useState<KnowledgeKind>(item.kind);
  const [error, setError] = useState<unknown>(undefined);
  const [pending, setPending] = useState(false);
  const save = async () => {
    if (pending) return;
    setError(undefined);
    if (kind === item.kind) {
      onClose();
      return;
    }
    setPending(true);
    try {
      await onSave({ kind });
      onClose();
    } catch (e) {
      setError(e);
    } finally {
      setPending(false);
    }
  };
  return (
    <ResponsiveDialog open={open} onClose={onClose} title={t`Details`} dirty={kind !== item.kind}>
      <form
        className="contents"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <OverlayBody>
          <FormErrorAlert error={error} />
          <div className="grid gap-2">
            <Label htmlFor={kindId}>{t`Kind`}</Label>
            <SelectControl
              id={kindId}
              value={kind}
              options={knowledgeKindOptions.map((k) => ({
                value: k,
                label: `${i18n._(knowledgeKindLabels[k])} – ${i18n._(knowledgeKindDescriptions[k])}`,
              }))}
              onValueChange={(next) => {
                if (next) setKind(next);
              }}
            />
          </div>
          <div className="grid gap-1 text-sm">
            <span className="font-medium">{t`Division`}</span>
            <span className="[overflow-wrap:anywhere]">{item.division_name}</span>
          </div>
        </OverlayBody>
        <OverlayFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {t`Cancel`}
          </Button>
          <Button type="submit" aria-disabled={pending || undefined}>
            {pending ? t`Saving…` : t`Save`}
          </Button>
        </OverlayFooter>
      </form>
    </ResponsiveDialog>
  );
}
