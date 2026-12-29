import { useLingui } from "@lingui/react/macro";
import type { RefObject } from "react";

import type { OutlineEntry } from "@/features/knowledge/components/knowledge-reading";
import { PanelSheet } from "@/shared/overlays/panel-sheet";

const DEEPEST_INDENT = 3;

export function ContentsSheet({
  title,
  outline,
  open,
  finalFocus,
  onClose,
  onSelect,
}: {
  title: string;
  outline: readonly OutlineEntry[];
  open: boolean;
  finalFocus: RefObject<HTMLElement | null>;
  onClose: () => void;
  onSelect: (id: string) => void;
}) {
  const { t } = useLingui();
  const topLevel = Math.min(...outline.map((entry) => entry.level));
  return (
    <PanelSheet
      open={open}
      onClose={onClose}
      title={t`Contents`}
      description={title}
      finalFocus={finalFocus}
    >
      <nav aria-label={t`Contents`}>
        <ul className="grid">
          {outline.map((entry) => (
            <li
              key={entry.id}
              style={{
                paddingInlineStart: `${Math.min(entry.level - topLevel, DEEPEST_INDENT)}rem`,
              }}
            >
              <button
                type="button"
                className="flex min-h-11 w-full items-center rounded-md px-2 py-2 text-start text-base [overflow-wrap:anywhere] hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                onClick={() => onSelect(entry.id)}
              >
                {entry.text}
              </button>
            </li>
          ))}
        </ul>
      </nav>
    </PanelSheet>
  );
}
