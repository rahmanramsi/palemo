import { msg } from "@lingui/core/macro";
import type { I18n, MessageDescriptor } from "@lingui/core";

import type { KnowledgeKind } from "@/api/generated/model/knowledgeKind";
import type { StoredDocument } from "@/features/knowledge/document/editor/types";

export type DocumentTemplate = "sop" | "guide";

export const documentTemplates: readonly DocumentTemplate[] = ["sop", "guide"];

export const templateKind: Record<DocumentTemplate, KnowledgeKind> = {
  sop: "sop",
  guide: "guide",
};

export const templateLabels: Record<DocumentTemplate, MessageDescriptor> = {
  sop: msg`SOP`,
  guide: msg`Guide`,
};

const sections: Record<DocumentTemplate, readonly MessageDescriptor[]> = {
  sop: [
    msg`Purpose`,
    msg`Scope`,
    msg`Responsibilities`,
    msg`Procedure`,
    msg({ message: "Records", context: "SOP section" }),
  ],
  guide: [msg`Overview`, msg`Before you start`, msg`Steps`, msg`Troubleshooting`],
};

export function templateDocument(i18n: I18n, template: DocumentTemplate): StoredDocument {
  return {
    schema: 1,
    doc: {
      type: "doc",
      content: sections[template].flatMap((heading) => [
        {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: i18n._(heading) }],
        },
        { type: "paragraph" },
      ]),
    },
  };
}
