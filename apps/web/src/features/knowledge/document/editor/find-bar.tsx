import { useLingui } from "@lingui/react/macro";
import type { Editor } from "@tiptap/core";
import { TextSelection, type Transaction } from "@tiptap/pm/state";
import { ChevronDownIcon, ChevronUpIcon, XIcon } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  canHighlight,
  clearMatches,
  paintMatches,
  scrollToMatch,
} from "@/features/knowledge/document/editor/find-highlight";
import { matchFinder, type Match } from "@/features/knowledge/document/editor/find-matches";
import { cn } from "@/shared/lib/utils";

const TYPING_SETTLES_MS = 120;
const LONGEST_SELECTED = 100;

function selectedLine(editor: Editor): string {
  const { selection, doc } = editor.state;
  if (selection.empty || !selection.$from.sameParent(selection.$to)) return "";
  const text = doc.textBetween(selection.from, selection.to, " ", " ").trim();
  return text.length <= LONGEST_SELECTED ? text : "";
}

export function FindBar({
  editor,
  onClose,
  className,
}: {
  editor: Editor;
  onClose: () => void;
  className?: string;
}) {
  const { t } = useLingui();
  const [query, setQuery] = useState(() => selectedLine(editor));
  const [finder, setFinder] = useState(() => matchFinder(query));
  const [matches, setMatches] = useState<readonly Match[]>(() => finder(editor.state.doc));
  const [current, setCurrent] = useState(0);
  const [hasMoved, setHasMoved] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const now = matches[current];

  const show = (index: number, all: readonly Match[]) => {
    setCurrent(index);
    setHasMoved(true);
    const match = all[index];
    if (!match) return;
    scrollToMatch(editor.view, match);
    if (canHighlight()) return;
    const { tr } = editor.state;
    editor.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, match.from, match.to)));
  };
  const search = (text: string) => {
    setQuery(text);
    const find = matchFinder(text);
    const all = find(editor.state.doc);
    setFinder(() => find);
    setMatches(all);
    show(0, all);
  };
  const step = (by: 1 | -1) => {
    if (matches.length > 0) show((current + by + matches.length) % matches.length, matches);
  };
  const close = () => {
    clearMatches();
    if (hasMoved && now && now.to <= editor.state.doc.content.size) {
      const { tr } = editor.state;
      editor.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, now.from, now.to)));
    }
    onClose();
    editor.view.focus();
  };

  const refresh = useEffectEvent(() => {
    const all = finder(editor.state.doc);
    setMatches(all);
    setCurrent((index) => Math.min(index, Math.max(0, all.length - 1)));
  });
  const paint = useEffectEvent(() => paintMatches(editor.view, matches, current));

  const showFirst = useEffectEvent(() => {
    if (now) scrollToMatch(editor.view, now);
  });

  useEffect(() => {
    showFirst();
    field.current?.focus({ preventScroll: true });
    field.current?.select();
  }, []);
  useEffect(() => paint(), [matches, current]);
  useEffect(() => {
    let frame = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const scrolled = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => paint());
    };
    const changed = ({ transaction }: { transaction: Transaction }) => {
      if (!transaction.docChanged) return;
      clearTimeout(timer);
      timer = setTimeout(() => refresh(), TYPING_SETTLES_MS);
    };
    window.addEventListener("scroll", scrolled, { capture: true, passive: true });
    window.addEventListener("resize", scrolled);
    editor.on("transaction", changed);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", scrolled, { capture: true });
      window.removeEventListener("resize", scrolled);
      editor.off("transaction", changed);
      clearMatches();
    };
  }, [editor]);

  const total = matches.length;
  const position = total === 0 ? 0 : current + 1;
  return (
    <div
      role="search"
      aria-label={t`Find in document`}
      data-document-find=""
      className={cn(
        "absolute top-3 right-4 z-30 flex w-80 max-w-[calc(100%-2rem)] items-center gap-0.5 rounded-lg bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10",
        className,
      )}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        close();
      }}
    >
      <Input
        ref={field}
        aria-label={t`Find in document`}
        placeholder={t`Find in document`}
        autoComplete="off"
        spellCheck={false}
        className="h-8 flex-1 border-0 focus-visible:outline-none dark:bg-transparent"
        value={query}
        onChange={(event) => search(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
          event.preventDefault();
          step(event.shiftKey ? -1 : 1);
        }}
      />
      <span
        role="status"
        className="shrink-0 px-1 text-right text-xs text-muted-foreground tabular-nums"
      >
        {query.trim() === "" ? "" : `${position} / ${total}`}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="pointer-coarse:size-11"
        aria-label={t`Previous`}
        disabled={total === 0}
        onClick={() => step(-1)}
      >
        <ChevronUpIcon aria-hidden="true" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="pointer-coarse:size-11"
        aria-label={t`Next`}
        disabled={total === 0}
        onClick={() => step(1)}
      >
        <ChevronDownIcon aria-hidden="true" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="pointer-coarse:size-11"
        aria-label={t`Close`}
        onClick={close}
      >
        <XIcon aria-hidden="true" />
      </Button>
    </div>
  );
}
