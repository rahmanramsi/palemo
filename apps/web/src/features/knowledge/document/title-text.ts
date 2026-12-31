import { TITLE_MAX } from "@/features/knowledge/schemas";

const UNTITLED = new Set(["Untitled document", "Dokumen tanpa judul"]);

export const isUntitled = (title: string) => UNTITLED.has(title);

export const shownTitle = (title: string) => (isUntitled(title) ? "" : title);

export function cleanTitle(text: string): string {
  return [...text.replace(/\s+/gu, " ").trim()].slice(0, TITLE_MAX).join("").trim();
}
