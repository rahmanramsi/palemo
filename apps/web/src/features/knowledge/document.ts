import { getGetKnowledgeDocumentUrl } from "@/api/generated/endpoints/knowledge/knowledge";
import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import { downloadFile } from "@/shared/lib/download";

export function documentFileName(
  title: string,
  extension: "docx" | "docm" | "txt" = "docx",
): string {
  const base =
    title
      .replace(/[\\/:*?"<>|\u0000-\u001f]+/gu, " ")
      .replace(/\s+/gu, " ")
      .trim()
      .slice(0, 120) || "Document";
  return `${base}.${extension}`;
}

export function hasDocument(item: Pick<KnowledgeDetail, "document" | "working_copy">): boolean {
  return item.document !== null || item.working_copy !== null;
}

export function downloadKnowledgeDocument(item: Pick<KnowledgeDetail, "id" | "title">) {
  return downloadFile(getGetKnowledgeDocumentUrl(item.id), documentFileName(item.title));
}
