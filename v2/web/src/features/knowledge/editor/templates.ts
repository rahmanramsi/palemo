import { msg } from "@lingui/core/macro";
import type { I18n, MessageDescriptor } from "@lingui/core";

import type { KnowledgeKind } from "@/api/generated/model/knowledgeKind";

export type DocumentTemplate = "blank" | "sop" | "guide";

export const documentTemplates: readonly DocumentTemplate[] = ["blank", "sop", "guide"];

export const templateKind: Record<DocumentTemplate, KnowledgeKind> = {
  blank: "note",
  sop: "sop",
  guide: "guide",
};

export const templateLabels: Record<DocumentTemplate, MessageDescriptor> = {
  blank: msg`Blank document`,
  sop: msg`SOP`,
  guide: msg`Guide`,
};

const sections: Record<DocumentTemplate, readonly MessageDescriptor[]> = {
  blank: [],
  sop: [
    msg`Purpose`,
    msg`Scope`,
    msg`Responsibilities`,
    msg`Procedure`,
    msg({ message: "Records", context: "SOP section" }),
  ],
  guide: [msg`Overview`, msg`Before you start`, msg`Steps`, msg`Troubleshooting`],
};

export function templateMarkdown(i18n: I18n, template: DocumentTemplate): string {
  return sections[template].map((heading) => `## ${i18n._(heading)}\n\n&nbsp;\n\n`).join("");
}

export function isDocumentTemplate(value: unknown): value is DocumentTemplate {
  return typeof value === "string" && (documentTemplates as readonly string[]).includes(value);
}
