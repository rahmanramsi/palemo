import { wellFormed } from "@/features/knowledge/document/editor/text";

const LONGEST_HREF = 2048;
const hasScheme = /^[a-z][a-z0-9+.-]*:/i;
const mailAddress = /^[^\s@/:]+@[^\s@/]+$/;
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
const CONTROLS = /[\u0000-\u001f\u007f-\u009f]/g;

function isStoredHref(href: string): boolean {
  if (href === "" || href !== href.trim() || [...href].length > LONGEST_HREF) return false;
  if (CONTROL.test(href) || wellFormed(href) !== href) return false;
  if (href.startsWith("/")) return !/^\/[/\\]/.test(href);
  const mail = /^mailto:(.+)$/i.exec(href);
  if (mail) return true;
  const authority = /^https?:\/\/([^/\\?#]*)/i.exec(href)?.[1];
  return !!authority && !authority.startsWith(":") && !authority.includes("@");
}

export function storedHref(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  if (isStoredHref(raw)) return raw;
  const url = wellFormed(raw.replace(CONTROLS, "").trim());
  const absolute = /^[/\\]{2}/.test(url) ? `https:${url}` : url;
  if (!/^https?:/i.test(absolute)) return isStoredHref(absolute) ? absolute : null;
  if (!URL.canParse(absolute)) return null;
  const parsed = new URL(absolute);
  parsed.username = "";
  parsed.password = "";
  return isStoredHref(parsed.href) ? parsed.href : null;
}

export function typedHref(raw: string): string | null {
  const text = raw.trim();
  if (text === "") return null;
  if (hasScheme.test(text) || text.startsWith("/")) return storedHref(text);
  return storedHref(mailAddress.test(text) ? `mailto:${text}` : `https://${text}`);
}

const API_PATH = /^\/api(?:\/|$)/;

export function appPathOf(href: string, origin: string): string | null {
  if (!URL.canParse(href, origin)) return null;
  const url = new URL(href, origin);
  if (url.origin !== origin || API_PATH.test(url.pathname)) return null;
  return url.pathname + url.search + url.hash;
}
