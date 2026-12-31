import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useEffectEvent, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";

import { isConflictError, isPreconditionRequiredError, isVersionMismatchError } from "@/api/client";
import type { KnowledgeContent } from "@/api/generated/model/knowledgeContent";
import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import { ContentMovedOnError } from "@/features/knowledge/document/comments/use-document-comments";
import { autosaveContent } from "@/features/knowledge/document/document-api";
import {
  readContent,
  storeContent,
  type OpenedContent,
} from "@/features/knowledge/document/document-content";
import { hasWaitingPictures, whenPicturesSettled } from "@/features/knowledge/document/editor";
import type {
  DocumentEditorHandle,
  StoredDocument,
} from "@/features/knowledge/document/editor/types";
import {
  contentMark,
  useDocumentSession,
} from "@/features/knowledge/document/use-document-session";
import { createTextLock } from "@/features/knowledge/document/text-lock";
import { useTitle } from "@/features/knowledge/document/use-title";
import {
  settledWithin,
  type PicturesOutcome,
} from "@/features/knowledge/document/waiting-pictures";
import { usePatchKnowledge, type KnowledgeChanges } from "@/features/knowledge/mutations";
import { fetchLatestKnowledge } from "@/features/knowledge/queries";

const isMovedOn = (error: unknown) => isConflictError(error) || isPreconditionRequiredError(error);

export function useDocumentWork({
  item,
  showsCurrent,
  handle,
  placing,
  tidy,
}: {
  item: KnowledgeDetail;
  showsCurrent: boolean;
  handle: RefObject<DocumentEditorHandle | null>;
  placing: RefObject<boolean>;
  tidy: RefObject<() => void>;
}) {
  const queryClient = useQueryClient();
  const { patch } = usePatchKnowledge();
  const session = useDocumentSession<StoredDocument>(item, {
    read: () => {
      if (!handle.current) return null;
      tidy.current();
      return Promise.resolve(handle.current.stored());
    },
    send: async (target, document) => {
      try {
        const saved = await autosaveContent(queryClient, target, document as KnowledgeContent);
        storeContent(queryClient, { document, item: saved });
        return saved;
      } catch (error) {
        if (placing.current && isMovedOn(error)) throw new ContentMovedOnError();
        throw error;
      }
    },
  });

  const apply = (changes: KnowledgeChanges) =>
    session.enqueue(async () => {
      try {
        return await patch(session.latest(), changes);
      } catch (error) {
        if (isVersionMismatchError(error)) await fetchLatestKnowledge(queryClient, item.id);
        throw error;
      }
    });

  const saveTitle = async (title: string) => {
    const before = session.latest().title;
    try {
      await apply({ title });
    } catch (error) {
      if (!isVersionMismatchError(error) || session.latest().title !== before) throw error;
      await apply({ title });
    }
  };

  const title = useTitle({
    title: item.title,
    savedTitle: () => session.latest().title,
    save: saveTitle,
  });

  const [locked, setLocked] = useState(false);
  const [lock] = useState(() =>
    createTextLock(
      (held) => flushSync(() => setLocked(held)),
      () => {
        const wasInText = handle.current?.editor?.view.hasFocus() ?? false;
        return () => {
          const active = document.activeElement;
          if (wasInText && (active === null || active === document.body)) handle.current?.focus();
        };
      },
    ),
  );

  const show = (next: OpenedContent) => {
    session.discard();
    storeContent(queryClient, next);
    if (showsCurrent) handle.current?.applyRemote(next.document);
    session.openedWith(next.item);
  };
  const loadLatest = () =>
    lock.whileHeld(async () => {
      session.hold();
      try {
        await fetchLatestKnowledge(queryClient, item.id);
        show(await readContent(queryClient, item.id));
      } catch (error) {
        session.resume();
        throw error;
      }
    });

  const following = useRef(false);
  const followLatest = async () => {
    const next = await readContent(queryClient, item.id);
    if (session.hasUnsaved() || lock.held()) return;
    if (next.item.version > session.opened().version) show(next);
  };
  const follow = useEffectEvent(() => {
    const opened = session.opened();
    if (following.current || lock.held() || session.hasUnsaved() || placing.current) return;
    if (item.version <= opened.version || contentMark(item) === contentMark(opened)) return;
    following.current = true;
    void followLatest()
      .catch(() => undefined)
      .finally(() => {
        following.current = false;
      });
  });
  const mark = contentMark(item);
  useEffect(() => {
    if (showsCurrent) follow();
  }, [showsCurrent, mark, item.version, session.state]);

  const waitingEditor = () => {
    const editor = showsCurrent ? handle.current?.editor : null;
    return editor && !editor.isDestroyed && hasWaitingPictures(editor) ? editor : null;
  };
  const pictures = async (longest: number): Promise<PicturesOutcome> => {
    const editor = waitingEditor();
    return editor ? settledWithin(whenPicturesSettled(editor), longest) : "stored";
  };
  const flush = async () => {
    const titleSaved = await title.flush();
    return (await session.flush()) && titleSaved;
  };

  return {
    session,
    title,
    apply,
    locked,
    loadLatest,
    flush,
    pictures,
    finish: async (longest: number) => {
      const outcome = await pictures(longest);
      return (await flush()) && outcome === "stored";
    },
    hasUnsaved: () => title.hasUnsaved() || session.hasUnsaved() || waitingEditor() !== null,
    discard: () => {
      title.discard();
      session.discard();
    },
  };
}
