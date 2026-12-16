import { ApiError, CLIENT_ERROR_CODES } from "@/api/client";
import {
  getGetKnowledgeDocumentUrl,
  getGetKnowledgeDocumentVersionFileUrl,
} from "@/api/generated/endpoints/knowledge/knowledge";
import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import { downloadFile } from "@/shared/lib/download";

export function fetchKnowledgeDocument(id: string, signal?: AbortSignal): Promise<ArrayBuffer> {
  return fetchKnowledgeFile(getGetKnowledgeDocumentUrl(id), signal);
}

export function fetchKnowledgeVersionFile(
  id: string,
  versionId: string,
  signal?: AbortSignal,
): Promise<ArrayBuffer> {
  return fetchKnowledgeFile(getGetKnowledgeDocumentVersionFileUrl(id, versionId), signal);
}

async function fetchKnowledgeFile(url: string, signal?: AbortSignal): Promise<ArrayBuffer> {
  let response: Response;
  try {
    response = await fetch(url, {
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
