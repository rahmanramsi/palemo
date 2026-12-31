import { useLingui } from "@lingui/react/macro";
import { useId, useState } from "react";

import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import type { KnowledgeDocumentVersion } from "@/api/generated/model/knowledgeDocumentVersion";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { VersionList } from "@/features/knowledge/document/panels/version-list";

export function VersionsPanel(props: {
  item: KnowledgeDetail;
  viewedVersionId: string | undefined;
  editable: boolean;
  onOpen: (() => void) | undefined;
  onDownload: (version: KnowledgeDocumentVersion) => void;
  onRestore: (version: KnowledgeDocumentVersion) => void;
}) {
  const { t } = useLingui();
  const namedId = useId();
  const [namedOnly, setNamedOnly] = useState(false);
  return (
    <>
      <div className="flex min-h-9 items-center gap-2 pointer-coarse:min-h-11">
        <Checkbox
          id={namedId}
          checked={namedOnly}
          onCheckedChange={(checked) => setNamedOnly(checked === true)}
        />
        <Label htmlFor={namedId} className="font-normal">
          {t`Named versions only`}
        </Label>
      </div>
      <VersionList key={String(namedOnly)} namedOnly={namedOnly} {...props} />
    </>
  );
}
