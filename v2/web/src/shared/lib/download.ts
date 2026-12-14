// File downloads from the API (contract-web.md §B). apiFetch only accepts JSON success bodies, so
// binary GETs (knowledge .docx, Excel template/export) go through here. Frozen shared interface
// (contract author); changes go through D.
//
//   await downloadFile(getGetKnowledgeDocumentUrl(id), "document.docx");
//   await downloadFile(getExportObjectivesUrl(divisionId, { year }), "objectives.xlsx");
//   saveBlob(pdfBlob, "document.pdf"); // e.g. Wordcraft PDF export forwarded by the host
//
// Errors: a non-2xx answer throws ApiError (problem+json parsed: status, code), so callers show
// problemMessage(error) in a toast like any other action.
import { ApiError, CLIENT_ERROR_CODES } from "@/api/errors";

/** Name from `Content-Disposition` (`filename*=UTF-8''…` first, then `filename="…"`). */
function filenameFrom(header: string | null): string | undefined {
  if (!header) return undefined;
  const star = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(header);
  if (star?.[1]) {
    try {
      return decodeURIComponent(star[1].trim());
    } catch {
      // fall through to the plain filename
    }
  }
  const plain = /filename\s*=\s*"([^"]*)"/i.exec(header) ?? /filename\s*=\s*([^;]+)/i.exec(header);
  return plain?.[1]?.trim() || undefined;
}

/** Save a Blob as a file through a temporary object URL (revoked right after the click). */
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

async function errorFrom(response: Response): Promise<ApiError> {
  const requestId = response.headers.get("X-Request-Id") ?? undefined;
  let code: string = CLIENT_ERROR_CODES.httpError;
  let title = response.statusText || `HTTP ${response.status}`;
  if (/^application\/(problem\+)?json\b/i.test(response.headers.get("Content-Type") ?? "")) {
    try {
      const body = (await response.json()) as { code?: unknown; title?: unknown };
      if (typeof body.code === "string") code = body.code;
      if (typeof body.title === "string") title = body.title;
    } catch {
      // keep the generic code
    }
  } else {
    await response.body?.cancel().catch(() => undefined);
  }
  return new ApiError({ status: response.status, code, title, requestId });
}

/** GET a same-origin API file and save it under its server-given name (or `fallbackName`). */
export async function downloadFile(
  url: string,
  fallbackName: string,
  init?: { signal?: AbortSignal },
): Promise<void> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "GET",
      credentials: "same-origin",
      headers: { Accept: "*/*" },
      ...(init?.signal ? { signal: init.signal } : {}),
    });
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === "AbortError") throw cause;
    throw new ApiError({ status: 0, code: CLIENT_ERROR_CODES.network, title: "Network error", cause });
  }
  if (!response.ok) throw await errorFrom(response);
  const blob = await response.blob();
  saveBlob(blob, filenameFrom(response.headers.get("Content-Disposition")) ?? fallbackName);
}
