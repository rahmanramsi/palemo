import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useState } from "react";

import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import type { KnowledgeLinkTargetType } from "@/api/generated/model/knowledgeLinkTargetType";
import { problemMessage } from "@/api/problem-messages";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast-manager";
import {
  TargetPicker,
  useLinkTargetTypes,
  type LinkedTargetChoice,
} from "@/features/knowledge/components/knowledge-link-work-dialog";
import { SelectField } from "@/shared/forms/select-field";
import { OverlayBody, OverlayFooter } from "@/shared/overlays/overlay-layout";
import { ResponsiveDialog } from "@/shared/overlays/responsive-dialog";

export default function EditorLinkDialog({
  item,
  open,
  selection,
  onInsert,
  onClose,
}: {
  item: KnowledgeDetail;
  open: boolean;
  selection: string;
  onInsert: (type: KnowledgeLinkTargetType, id: string, label: string) => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const [type, setType] = useState<KnowledgeLinkTargetType>("task");
  const typeOptions = useLinkTargetTypes();
  const typeLabel = typeOptions.find((o) => o.value === type)?.label ?? t`Task`;
  const linked = (choice: LinkedTargetChoice) => {
    onInsert(choice.type, choice.id, choice.label)
      .then(() => onClose())
      .catch((e: unknown) => toast.add({ type: "error", title: i18n._(problemMessage(e)) }));
  };
  return (
    <ResponsiveDialog
      open={open}
      onClose={onClose}
      title={t`Link to work`}
      {...(selection ? { description: selection } : {})}
    >
      <OverlayBody>
        <SelectField<KnowledgeLinkTargetType>
          label={t`Type`}
          value={type}
          options={typeOptions}
          onChange={(next) => setType(next ?? "task")}
        />
        <TargetPicker
          key={type}
          item={item}
          type={type}
          typeLabel={typeLabel}
          includeLinked
          onLinked={linked}
        />
      </OverlayBody>
      <OverlayFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          {t`Close`}
        </Button>
      </OverlayFooter>
    </ResponsiveDialog>
  );
}
