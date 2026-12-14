// Client-side form schema (full zod; knowledge editor chunks only). Limits follow the contract
// (KnowledgeCreate/KnowledgeUpdate): title 1–200 after trim, body ≤ 65 536 UTF-8 bytes (not
// characters), shares ≤ 50.
import { msg } from "@lingui/core/macro";
import { z } from "zod";

import type { KnowledgeShareInput } from "@/api/generated/model/knowledgeShareInput";

export const TITLE_MAX = 200;
export const BODY_MAX_BYTES = 65_536;
export const SHARES_MAX = 50;
/** Show the byte counter from this share of the limit on. */
export const BODY_COUNTER_FROM = 0.8;

const encoder = new TextEncoder();

/**
 * UTF-8 byte length. Cheap path: a JS string never needs more than 3 bytes per UTF-16 code unit,
 * so short bodies skip the encode on every keystroke.
 */
export function utf8Bytes(value: string, onlyAbove = 0): number {
  if (value.length * 3 <= onlyAbove) return value.length;
  return encoder.encode(value).length;
}

export const knowledgeFormSchema = z.object({
  division_id: z.string().min(1),
  kind: z.enum(["sop", "guide", "reference", "note"]),
  title: z.string().trim().min(1).max(TITLE_MAX),
  body_markdown: z
    .string()
    // NUL is rejected by the API (`invalid_format`).
    .refine((v) => !v.includes("\u0000"), {
      params: { message: msg`Remove the character that can’t be saved` },
    })
    .refine((v) => utf8Bytes(v, BODY_MAX_BYTES) <= BODY_MAX_BYTES, {
      params: { message: msg`The text is too long. Shorten it to at most 64 KB.` },
    }),
  shares: z.array(z.object({ type: z.enum(["division", "team"]), id: z.string() })).max(SHARES_MAX),
});

export type KnowledgeFormValues = z.infer<typeof knowledgeFormSchema>;

/** Same shares regardless of order (the API treats `shares` as a set). */
export function sameShares(
  a: readonly KnowledgeShareInput[],
  b: readonly KnowledgeShareInput[],
): boolean {
  if (a.length !== b.length) return false;
  const keys = new Set(a.map((s) => `${s.type}:${s.id}`));
  return b.every((s) => keys.has(`${s.type}:${s.id}`));
}
