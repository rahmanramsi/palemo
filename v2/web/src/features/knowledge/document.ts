// Knowledge .docx document (owner decision 2026-12-13, Wordcraft):
// - GET /knowledge/{id}/document as bytes for the editor (apiFetch only takes JSON bodies);
// - PUT /knowledge/{id}/document (raw body, If-Match; 412 → conflict dialog, 413/415/422 → message);
// - "Download .docx" through the shared downloadFile.
import { useQueryClient } from "@tanstack/react-query";

import { ApiError, CLIENT_ERROR_CODES, ifMatch } from "@/api/client";
import {
  getGetKnowledgeDocumentUrl,
  putKnowledgeDocument,
} from "@/api/generated/endpoints/knowledge/knowledge";
import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import { invalidateKnowledgeLists, storeKnowledge } from "@/features/knowledge/queries";
import { downloadFile } from "@/shared/lib/download";

/** The stored file's bytes (404 when the item has no document or is not readable). */
export async function fetchKnowledgeDocument(
  id: string,
  signal?: AbortSignal,
): Promise<ArrayBuffer> {
  let response: Response;
  try {
    response = await fetch(getGetKnowledgeDocumentUrl(id), {
      method: "GET",
      credentials: "same-origin",
      headers: { Accept: "*/*" },
      cache: "no-store",
      ...(signal ? { signal } : {}),
    });
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === "AbortError") throw cause;
    throw new ApiError({
      status: 0,
      code: CLIENT_ERROR_CODES.network,
      title: "Network error",
      cause,
    });
  }
  if (!response.ok) {
    let code: string = CLIENT_ERROR_CODES.httpError;
    if (/json/i.test(response.headers.get("Content-Type") ?? "")) {
      const body = (await response.json().catch(() => null)) as { code?: unknown } | null;
      if (typeof body?.code === "string") code = body.code;
    } else {
      await response.body?.cancel().catch(() => undefined);
    }
    throw new ApiError({
      status: response.status,
      code,
      title: response.statusText,
      requestId: response.headers.get("X-Request-Id") ?? undefined,
    });
  }
  return response.arrayBuffer();
}

/** File name for downloads/the editor: the title without characters file systems reject. */
export function documentFileName(
  title: string,
  extension: "docx" | "docm" | "md" | "pdf" = "docx",
): string {
  const base =
    title
      .replace(/[\\/:*?"<>|\u0000-\u001f]+/gu, " ")
      .replace(/\s+/gu, " ")
      .trim()
      .slice(0, 120) || "Document";
  return `${base}.${extension}`;
}

export function downloadKnowledgeDocument(
  item: Pick<KnowledgeDetail, "id" | "title" | "document">,
) {
  const extension = item.document?.media_type.includes("macroEnabled") ? "docm" : "docx";
  return downloadFile(getGetKnowledgeDocumentUrl(item.id), documentFileName(item.title, extension));
}

/** PUT the document with If-Match = the item's version; stores the returned detail. */
export function usePutKnowledgeDocument() {
  const queryClient = useQueryClient();
  return async (item: Pick<KnowledgeDetail, "id" | "version">, bytes: Blob) => {
    const next = await putKnowledgeDocument(item.id, bytes, { "If-Match": ifMatch(item.version) });
    storeKnowledge(queryClient, next);
    void invalidateKnowledgeLists(queryClient);
    return next;
  };
}
