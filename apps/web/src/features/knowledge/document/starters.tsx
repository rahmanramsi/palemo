import type { Editor } from "@tiptap/core";
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { FileInputIcon } from "lucide-react";
import { useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import {
  documentTemplates,
  templateLabels,
  type DocumentTemplate,
} from "@/features/knowledge/document/templates";

function useIsBlank(editor: Editor): boolean {
  return useSyncExternalStore(
    (onChange) => {
      editor.on("transaction", onChange);
      return () => {
        editor.off("transaction", onChange);
      };
    },
    () => {
      const { doc } = editor.state;
      const first = doc.firstChild;
      return doc.childCount === 1 && first?.type.name === "paragraph" && first.content.size === 0;
    },
  );
}

export function Starters({
  editor,
  onTemplate,
  onImport,
}: {
  editor: Editor;
  onTemplate: (template: DocumentTemplate) => void;
  onImport: () => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  if (!useIsBlank(editor)) return null;
  return (
    <div
      role="group"
      aria-label={t`Start from`}
      data-slot="document-starters"
      className="absolute inset-x-0 top-12 flex flex-wrap gap-2"
    >
      {documentTemplates.map((template) => (
        <Button
          key={template}
          type="button"
          variant="outline"
          className="pointer-coarse:h-11"
          onClick={() => onTemplate(template)}
        >
          {i18n._(templateLabels[template])}
        </Button>
      ))}
      <Button type="button" variant="outline" className="pointer-coarse:h-11" onClick={onImport}>
        <FileInputIcon aria-hidden="true" data-icon="inline-start" />
        {t`Import Word file`}
      </Button>
    </div>
  );
}
