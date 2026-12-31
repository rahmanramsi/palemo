import { ApiError, CLIENT_ERROR_CODES, type ApiFieldError } from "@/api/errors";

export type UploadRules = { max_bytes: number; extensions: readonly string[] };

export type UploadIssue =
  { kind: "type" } | { kind: "size"; maxBytes: number } | { kind: "empty" } | { kind: "limit" };

export type UploadProgress = { loaded: number; total: number };

const MAX_FIELD_ERRORS_READ = 100;

export function fileExtension(name: string): string {
  const dot = name.lastIndexOf(".");
  if (dot <= 0 || dot === name.length - 1) return "";
  return name.slice(dot).toLowerCase();
}

export function normalizedExtensions(extensions: readonly string[]): string[] {
  const out = new Set<string>();
  for (const raw of extensions) {
    const value = raw.trim().toLowerCase();
    if (value === "") continue;
    out.add(value.startsWith(".") ? value : `.${value}`);
  }
  return [...out];
}

export function acceptAttribute(extensions: readonly string[]): string {
  return normalizedExtensions(extensions).join(",");
}

export function precheckUpload(
  file: { name: string; size: number },
  rules: UploadRules,
): UploadIssue | null {
  if (!normalizedExtensions(rules.extensions).includes(fileExtension(file.name))) {
    return { kind: "type" };
  }
  if (file.size <= 0) return { kind: "empty" };
  if (file.size > rules.max_bytes) return { kind: "size", maxBytes: rules.max_bytes };
  return null;
}

export function uploadUrl(base: string, name: string): string {
  const separator = base.includes("?") ? "&" : "?";
  return `${base}${separator}name=${encodeURIComponent(name)}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function str(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function fieldErrors(value: unknown): ApiFieldError[] {
  if (!Array.isArray(value)) return [];
  const out: ApiFieldError[] = [];
  for (const item of value.slice(0, MAX_FIELD_ERRORS_READ)) {
    if (!isRecord(item)) continue;
    const field = str(item.field);
    const code = str(item.code);
    if (field === undefined || code === undefined) continue;
    out.push({ field, code, message: str(item.message) ?? "" });
  }
  return out;
}

function retryAfterSeconds(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds;
  const date = Date.parse(value);
  if (Number.isNaN(date)) return undefined;
  return Math.max(0, Math.ceil((date - Date.now()) / 1000));
}

export function problemFromResponse(response: {
  status: number;
  statusText: string;
  contentType: string | null;
  body: string;
  requestId: string | null;
  retryAfter: string | null;
}): ApiError {
  const requestId = response.requestId ?? undefined;
  const base = {
    status: response.status,
    requestId,
    retryAfter: retryAfterSeconds(response.retryAfter),
  };
  if (/^application\/(problem\+)?json\b/i.test(response.contentType ?? "")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(response.body);
    } catch {
      parsed = undefined;
    }
    if (isRecord(parsed)) {
      return new ApiError({
        ...base,
        code: str(parsed.code) ?? CLIENT_ERROR_CODES.httpError,
        title: str(parsed.title) ?? response.statusText,
        type: str(parsed.type) ?? "about:blank",
        detail: str(parsed.detail),
        requestId: str(parsed.request_id) ?? requestId,
        errors: fieldErrors(parsed.errors),
      });
    }
  }
  return new ApiError({
    ...base,
    code: CLIENT_ERROR_CODES.httpError,
    title: response.statusText || `HTTP ${response.status}`,
  });
}

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

export function uploadFile<T>({
  url,
  file,
  idempotencyKey,
  onProgress,
  signal,
}: {
  url: string;
  file: Blob;
  idempotencyKey: string;
  onProgress?: (progress: UploadProgress) => void;
  signal?: AbortSignal;
}): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const abortError = () => new DOMException("Upload aborted", "AbortError");
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    const xhr = new XMLHttpRequest();
    const onAbort = () => xhr.abort();
    const cleanup = () => signal?.removeEventListener("abort", onAbort);
    xhr.open("POST", url, true);
    xhr.responseType = "text";
    xhr.setRequestHeader("Accept", "application/json");
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.setRequestHeader("Idempotency-Key", idempotencyKey);
    if (onProgress) {
      xhr.upload.onprogress = (event) => {
        const total = event.lengthComputable ? event.total : file.size;
        onProgress({ loaded: Math.min(event.loaded, total), total });
      };
    }
    xhr.onabort = () => {
      cleanup();
      reject(abortError());
    };
    xhr.onerror = () => {
      cleanup();
      reject(new ApiError({ status: 0, code: CLIENT_ERROR_CODES.network, title: "Network error" }));
    };
    xhr.ontimeout = xhr.onerror;
    xhr.onload = () => {
      cleanup();
      const contentType = xhr.getResponseHeader("Content-Type");
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(
          problemFromResponse({
            status: xhr.status,
            statusText: xhr.statusText,
            contentType,
            body: xhr.responseText,
            requestId: xhr.getResponseHeader("X-Request-Id"),
            retryAfter: xhr.getResponseHeader("Retry-After"),
          }),
        );
        return;
      }
      try {
        resolve(JSON.parse(xhr.responseText) as T);
      } catch {
        reject(
          new ApiError({
            status: xhr.status,
            code: CLIENT_ERROR_CODES.unexpectedResponse,
            title: "Unexpected response content type",
            requestId: xhr.getResponseHeader("X-Request-Id") ?? undefined,
          }),
        );
      }
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    xhr.send(file);
  });
}

const sizeUnits = ["kilobyte", "megabyte", "gigabyte"] as const;
const sizeFormatters = new Map<string, Intl.NumberFormat>();

export function formatFileSize(locale: string, bytes: number): string {
  let value = Math.max(0.1, Math.max(0, bytes) / 1024);
  let unit = 0;
  while (value >= 1024 && unit < sizeUnits.length - 1) {
    value /= 1024;
    unit++;
  }
  const digits = value >= 10 ? 0 : 1;
  const key = `${locale}|${unit}|${digits}`;
  let formatter = sizeFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, {
      style: "unit",
      unit: sizeUnits[unit],
      unitDisplay: "short",
      maximumFractionDigits: digits,
    });
    sizeFormatters.set(key, formatter);
  }
  return formatter.format(value);
}
