import type { Editor } from "@tiptap/core";
import { useLingui } from "@lingui/react/macro";
import { useLayoutEffect, useRef } from "react";

import { CommentThreadCard } from "@/features/knowledge/document/comments/comment-thread";
import { marginWidth, placeCards } from "@/features/knowledge/document/comments/margin-layout";
import { NewComment } from "@/features/knowledge/document/comments/new-comment";
import type { CommentWriting } from "@/features/knowledge/document/comments/use-comment-writing";
import type { DocumentComments } from "@/features/knowledge/document/comments/use-document-comments";
import { commentTop } from "@/features/knowledge/document/editor";
import { cn } from "@/shared/lib/utils";

const DRAFT = "draft";
const ABOVE_LINE_PX = 4;

export function MarginComments({
  editor,
  room,
  comments,
  writing,
  manageable,
}: {
  editor: Editor;
  room: number;
  comments: DocumentComments;
  writing: CommentWriting;
  manageable: boolean;
}) {
  const { t } = useLingui();
  const box = useRef<HTMLDivElement>(null);
  const { draft, shown, marks, threads } = comments;
  const pinned = draft ? DRAFT : shown;
  const attached = (threads ?? []).filter(
    ({ comment }) => !comment.resolved && comment.group_id !== null && marks.has(comment.group_id),
  );
  const cardIds = attached.map(({ comment }) => comment.group_id).join(" ");
  const draftId = draft?.id;

  useLayoutEffect(() => {
    const cards = box.current;
    if (!cards) return;
    let frame = 0;
    const place = () => {
      frame = 0;
      if (editor.isDestroyed) return;
      const elements = [...cards.children] as HTMLElement[];
      const measured = elements.flatMap((element) => {
        const id = element.dataset["card"] ?? "";
        const top = commentTop(editor, id);
        return top === null
          ? []
          : [{ id, want: top - ABOVE_LINE_PX, height: element.offsetHeight }];
      });
      const tops = placeCards(measured, pinned);
      for (const element of elements) {
        const id = element.dataset["card"] ?? "";
        const top = tops.get(id);
        element.style.visibility = top === undefined && id !== DRAFT ? "hidden" : "visible";
        if (top !== undefined) element.style.top = `${top}px`;
      }
    };
    const soon = () => {
      frame ||= requestAnimationFrame(place);
    };
    place();
    const sizes = new ResizeObserver(soon);
    for (const card of cards.children) sizes.observe(card);
    sizes.observe(editor.view.dom);
    const onTransaction = ({ transaction }: { transaction: { docChanged: boolean } }) => {
      if (transaction.docChanged) soon();
    };
    editor.on("transaction", onTransaction);
    return () => {
      cancelAnimationFrame(frame);
      sizes.disconnect();
      editor.off("transaction", onTransaction);
    };
  }, [editor, pinned, cardIds, draftId, room]);

  useLayoutEffect(() => {
    if (draftId === undefined) return;
    const field = box.current?.querySelector<HTMLElement>(`[data-card="${DRAFT}"] textarea`);
    field?.focus({ preventScroll: true });
    field?.scrollIntoView({ block: "nearest" });
  }, [draftId]);

  if (!draft && attached.length === 0) return null;
  return (
    <aside
      aria-label={t`Comments`}
      data-slot="margin-comments"
      className="absolute inset-y-0 start-[calc(100%+24px)]"
      style={{ width: marginWidth(room) }}
    >
      <div ref={box} className="absolute inset-0 *:absolute *:inset-x-0">
        {draft ? (
          <div data-card={DRAFT} className="invisible z-10">
            <NewComment comments={comments} quoted={false} placed={false} />
          </div>
        ) : null}
        {attached.map((thread) => {
          const id = thread.comment.group_id ?? "";
          return (
            <div
              key={id}
              data-card={id}
              className={cn("invisible", shown === id && "z-10")}
              onClick={() => {
                if (shown !== id) comments.show(id);
              }}
              onFocus={() => {
                if (shown !== id) comments.show(id);
              }}
            >
              <CommentThreadCard
                thread={thread}
                attached
                inMargin
                manageable={manageable}
                comments={comments}
                writing={writing}
              />
            </div>
          );
        })}
      </div>
    </aside>
  );
}
