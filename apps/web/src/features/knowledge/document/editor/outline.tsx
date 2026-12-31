import { useLingui } from "@lingui/react/macro";
import type { Editor } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { TextSelection, type Transaction } from "@tiptap/pm/state";
import { useCallback, useEffect, useRef, useState } from "react";

import type { Heading } from "@/features/knowledge/document/editor/types";
import { scrollParentOf } from "@/shared/editor/scroll-edge";
import { cn } from "@/shared/lib/utils";

const CURRENT_LINE_PX = 80;
const ABOVE_HEADING_PX = 24;

export type OutlineState = {
  headings: readonly Heading[];
  current: number;
  goTo: (index: number) => void;
};

export function headingsOf(doc: Node): Heading[] {
  const headings: Heading[] = [];
  doc.forEach((node, pos) => {
    if (node.type.name !== "heading") return;
    const text = node.textContent.trim();
    if (text !== "") headings.push({ pos, level: node.attrs["level"] as number, text });
  });
  return headings;
}

const isSame = (a: readonly Heading[], b: readonly Heading[]) =>
  a.length === b.length &&
  a.every((one, i) => one.text === b[i]?.text && one.level === b[i]?.level);

function boxOf(parent: HTMLElement | Window): { top: number; isAtEnd: boolean } {
  if (parent instanceof Window) {
    const { scrollHeight } = document.documentElement;
    return {
      top: 0,
      isAtEnd: parent.scrollY > 0 && parent.scrollY + parent.innerHeight >= scrollHeight - 2,
    };
  }
  const { scrollTop, clientHeight, scrollHeight } = parent;
  return {
    top: parent.getBoundingClientRect().top,
    isAtEnd: scrollTop > 0 && scrollTop + clientHeight >= scrollHeight - 2,
  };
}

function topOf(editor: Editor, { pos }: Heading): number {
  const dom = editor.view.nodeDOM(pos);
  return dom instanceof HTMLElement ? dom.getBoundingClientRect().top : Infinity;
}

function currentOf(editor: Editor, headings: readonly Heading[]): number {
  const { top, isAtEnd } = boxOf(scrollParentOf(editor.view.dom));
  if (isAtEnd) return headings.length - 1;
  let low = 0;
  let high = headings.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (topOf(editor, headings[middle] as Heading) <= top + CURRENT_LINE_PX) low = middle + 1;
    else high = middle;
  }
  return Math.max(0, low - 1);
}

const none: readonly Heading[] = [];

export function useOutline(editor: Editor | null): OutlineState {
  const [headings, setHeadings] = useState<readonly Heading[]>(none);
  const [current, setCurrent] = useState(0);
  const latest = useRef<readonly Heading[]>(none);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    let frame = 0;
    let isStale = true;
    const refresh = () => {
      frame = 0;
      if (editor.isDestroyed) return;
      if (isStale) {
        isStale = false;
        const next = headingsOf(editor.state.doc);
        latest.current = next;
        setHeadings((before) => (isSame(before, next) ? before : next));
      }
      if (latest.current.length > 0) setCurrent(currentOf(editor, latest.current));
    };
    const soon = () => {
      frame ||= requestAnimationFrame(refresh);
    };
    const changed = ({ transaction }: { transaction: Transaction }) => {
      if (!transaction.docChanged) return;
      isStale = true;
      soon();
    };
    soon();
    editor.on("transaction", changed);
    window.addEventListener("scroll", soon, { capture: true, passive: true });
    window.addEventListener("resize", soon);
    return () => {
      cancelAnimationFrame(frame);
      editor.off("transaction", changed);
      window.removeEventListener("scroll", soon, { capture: true });
      window.removeEventListener("resize", soon);
    };
  }, [editor]);

  const goTo = useCallback(
    (index: number) => {
      const heading = latest.current[index];
      if (!editor || editor.isDestroyed || !heading) return;
      const { tr } = editor.state;
      editor.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, heading.pos + 1)));
      const parent = scrollParentOf(editor.view.dom);
      parent.scrollBy({ top: topOf(editor, heading) - boxOf(parent).top - ABOVE_HEADING_PX });
    },
    [editor],
  );
  return { headings, current: Math.min(current, Math.max(0, headings.length - 1)), goTo };
}

const indent = ["ps-2", "ps-5", "ps-8", "ps-11"] as const;

export function Outline({
  outline,
  onPick,
  className,
}: {
  outline: OutlineState;
  onPick?: (index: number) => void;
  className?: string;
}) {
  const { t } = useLingui();
  const { headings, current, goTo } = outline;
  const highest = Math.min(...headings.map(({ level }) => level));
  return (
    <nav aria-label={t`Contents`} data-document-outline="" className={className}>
      <ul className="flex flex-col gap-0.5">
        {headings.map(({ level, text }, index) => (
          <li key={index}>
            <button
              type="button"
              aria-current={index === current ? "location" : undefined}
              className={cn(
                "block w-full rounded-md py-1 pe-2 text-start text-[0.8125rem] leading-5 text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11 pointer-coarse:text-sm",
                indent[Math.min(level - highest, indent.length - 1)],
                index === current && "font-medium text-foreground",
              )}
              onClick={() => {
                goTo(index);
                onPick?.(index);
              }}
            >
              <span className="line-clamp-2">{text}</span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
