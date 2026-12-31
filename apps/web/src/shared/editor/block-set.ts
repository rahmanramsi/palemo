import { getSchema } from "@tiptap/core";
import type { Schema } from "@tiptap/pm/model";

import { openMarkdown } from "@/shared/editor/from-markdown";
import {
  compactExtensions,
  editorExtensions,
  mentionExtension,
  type BlockSet,
} from "@/shared/editor/schema";

const schemas = new Map<string, Schema>();

export function readingSchema(nodes: BlockSet, withMentions: boolean): Schema {
  const key = `${nodes}:${withMentions}`;
  const cached = schemas.get(key);
  if (cached) return cached;
  const schema = getSchema([
    ...(nodes === "compact"
      ? compactExtensions()
      : editorExtensions({ taskCheckbox: "", openToggle: "", closeToggle: "" })),
    ...(withMentions
      ? [mentionExtension({ nameOf: () => undefined, unknownName: "", suggest: null })]
      : []),
  ]);
  schemas.set(key, schema);
  return schema;
}

export function blockSetFor(
  source: string,
  variant: BlockSet,
  withMentions: boolean,
): BlockSet | null {
  const candidates: BlockSet[] = variant === "compact" ? ["compact", "full"] : ["full"];
  return (
    candidates.find((nodes) => openMarkdown(readingSchema(nodes, withMentions), source) !== null) ??
    null
  );
}
