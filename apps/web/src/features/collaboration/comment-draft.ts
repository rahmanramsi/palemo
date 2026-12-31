import type { ComposerDraft } from "@/features/collaboration/components/comment-composer";
import { labelsToTokens } from "@/shared/editor/mention-tokens";

const DRAFT_PREFIX = "palemo-comment-draft:";
export const emptyDraft: ComposerDraft = { text: "", picked: [] };

const ownPrefix = (userId: string) => `${DRAFT_PREFIX}${userId}:`;

export function forgetOtherDrafts(storage: Storage, userId: string) {
  for (const key of Object.keys(storage)) {
    if (key.startsWith(DRAFT_PREFIX) && !key.startsWith(ownPrefix(userId))) storage.removeItem(key);
  }
}

export function forgetAllDrafts() {
  try {
    for (const key of Object.keys(window.sessionStorage)) {
      if (key.startsWith(DRAFT_PREFIX)) window.sessionStorage.removeItem(key);
    }
  } catch {}
}

export function readDraft(userId: string, taskId: string): ComposerDraft {
  try {
    forgetOtherDrafts(window.sessionStorage, userId);
    const raw = window.sessionStorage.getItem(ownPrefix(userId) + taskId);
    if (!raw) return emptyDraft;
    const value = JSON.parse(raw) as Partial<ComposerDraft & { tokens: boolean }>;
    const text = typeof value.text === "string" ? value.text : "";
    const picked = Array.isArray(value.picked)
      ? value.picked.filter(
          (p): p is { id: string; name: string } =>
            typeof p?.id === "string" && typeof p?.name === "string",
        )
      : [];
    return { text: value.tokens ? text : labelsToTokens(text, picked), picked };
  } catch {
    return emptyDraft;
  }
}

export function writeDraft(userId: string, taskId: string, draft: ComposerDraft) {
  const key = ownPrefix(userId) + taskId;
  try {
    if (draft.text.trim() === "") window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, JSON.stringify({ ...draft, tokens: true }));
  } catch {}
}

export function draftAfterFailedSend(
  sent: ComposerDraft,
  typedSince: ComposerDraft,
): ComposerDraft {
  if (typedSince.text.trim() === "") return sent;
  const known = new Set(sent.picked.map((person) => person.id));
  return {
    text: `${sent.text.trimEnd()}\n\n${typedSince.text}`,
    picked: [...sent.picked, ...typedSince.picked.filter((person) => !known.has(person.id))],
  };
}
