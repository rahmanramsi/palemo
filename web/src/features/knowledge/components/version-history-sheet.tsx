import { useLingui } from "@lingui/react/macro";
import { useId, useState, type RefObject } from "react";

import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import type { KnowledgeDocumentVersion } from "@/api/generated/model/knowledgeDocumentVersion";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { KnowledgeVersionHistory } from "@/features/knowledge/components/knowledge-version-history";
import { PanelSheet } from "@/shared/overlays/panel-sheet";

export default function VersionHistorySheet({
  item,
  open,
  onClose,
  viewedVersionId,
  editable,
  linked,
  finalFocus,
  onDownload,
  onRestore,
}: {
  item: KnowledgeDetail;
  open: boolean;
  onClose: () => void;
  viewedVersionId: string | undefined;
  editable: boolean;
  linked: boolean;
  finalFocus?: RefObject<HTMLElement | null>;
  onDownload: (version: KnowledgeDocumentVersion) => void;
  onRestore: (version: KnowledgeDocumentVersion) => void;
}) {
  const { t } = useLingui();
  const namedId = useId();
  const [namedOnly, setNamedOnly] = useState(false);
  return (
    <PanelSheet
      open={open}
      onClose={onClose}
      title={t`Version history`}
      description={item.title}
      {...(finalFocus ? { finalFocus } : {})}
    >
      <div className="flex min-h-11 items-center gap-2 border-b pb-2">
        <Checkbox
          id={namedId}
          checked={namedOnly}
          onCheckedChange={(checked) => setNamedOnly(checked === true)}
        />
        <Label htmlFor={namedId} className="font-normal">
          {t`Named versions only`}
        </Label>
      </div>
      <KnowledgeVersionHistory
        key={String(namedOnly)}
        namedOnly={namedOnly}
        item={item}
        viewedVersionId={viewedVersionId}
        editable={editable}
        linked={linked}
        bare
        onOpen={onClose}
        onDownload={onDownload}
        onRestore={(version) => {
          onClose();
          onRestore(version);
        }}
      />
    </PanelSheet>
  );
}
