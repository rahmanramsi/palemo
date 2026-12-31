import { useLingui } from "@lingui/react/macro";
import { posToDOMRect, type Editor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import {
  BoldIcon,
  CheckIcon,
  CodeIcon,
  ItalicIcon,
  LinkIcon,
  ListIcon,
  ListOrderedIcon,
  StrikethroughIcon,
  UnlinkIcon,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { safeUrl } from "@/shared/lib/safe-markdown-url";

const formatNames = [
  "bold",
  "italic",
  "strike",
  "code",
  "link",
  "bulletList",
  "orderedList",
] as const;
type FormatName = (typeof formatNames)[number];

function withProtocol(value: string): string {
  const url = value.trim();
  if (url === "" || /^(?:[a-z][a-z0-9+.-]*:|\/|#)/i.test(url)) return safeUrl(url);
  return safeUrl(/^[^\s@/]+@[^\s@/]+$/.test(url) ? `mailto:${url}` : `https://${url}`);
}

function LinkField({ editor, onDone }: { editor: Editor; onDone: () => void }) {
  const { t } = useLingui();
  const current = (editor.getAttributes("link") as { href?: string }).href ?? "";
  const [value, setValue] = useState(current);
  const [invalid, setInvalid] = useState(false);
  const finish = () => {
    onDone();
    editor.commands.focus();
  };
  const apply = () => {
    const href = withProtocol(value);
    if (value.trim() !== "" && href === "") return setInvalid(true);
    const chain = editor.chain().focus().extendMarkRange("link");
    if (href === "") chain.unsetLink().run();
    else chain.setLink({ href }).run();
    onDone();
  };
  return (
    <div className="flex items-center gap-1">
      <Input
        autoFocus
        aria-label={t`Link address`}
        aria-invalid={invalid || undefined}
        placeholder="https://"
        inputMode="url"
        autoComplete="off"
        className="w-52"
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
          setInvalid(false);
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== "Escape") return;
          event.preventDefault();
          event.stopPropagation();
          if (event.key === "Enter") apply();
          else finish();
        }}
      />
      <ToolbarButton label={t`Apply link`} icon={CheckIcon} onPress={apply} />
      {current ? (
        <ToolbarButton
          label={t`Remove link`}
          icon={UnlinkIcon}
          onPress={() => {
            editor.chain().focus().extendMarkRange("link").unsetLink().run();
            onDone();
          }}
        />
      ) : null}
    </div>
  );
}

function ToolbarButton({
  label,
  icon: Icon,
  pressed,
  onPress,
}: {
  label: string;
  icon: LucideIcon;
  pressed?: boolean;
  onPress: () => void;
}) {
  return (
    <Button
      type="button"
      variant={pressed ? "secondary" : "ghost"}
      size="icon-sm"
      className="pointer-coarse:size-11"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onPress}
    >
      <Icon aria-hidden="true" />
    </Button>
  );
}

function scrollerOf(element: HTMLElement): HTMLElement | null {
  for (let node = element.parentElement; node; node = node.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(node).overflowY)) return node;
  }
  return null;
}

function visibleSelection(editor: Editor) {
  const { from, to } = editor.state.selection;
  const contextElement = editor.view.dom;
  const getBoundingClientRect = () => {
    const rect = posToDOMRect(editor.view, from, to);
    const box = scrollerOf(contextElement)?.getBoundingClientRect();
    if (!box) return rect;
    const top = Math.min(Math.max(rect.top, box.top), box.bottom);
    const bottom = Math.max(Math.min(rect.bottom, box.bottom), top);
    return new DOMRect(rect.left, top, rect.width, bottom - top);
  };
  return { getBoundingClientRect, contextElement };
}

export function FormatToolbar({
  editor,
  container,
  withLists,
}: {
  editor: Editor;
  container: HTMLElement;
  withLists: boolean;
}) {
  const { t } = useLingui();
  const [linking, setLinking] = useState(false);
  const active = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      Object.fromEntries(formatNames.map((name) => [name, e.isActive(name)])) as Record<
        FormatName,
        boolean
      >,
  });
  const toggles: { name: FormatName; label: string; icon: LucideIcon; press: () => void }[] = [
    {
      name: "bold",
      label: t`Bold`,
      icon: BoldIcon,
      press: () => editor.chain().focus().toggleBold().run(),
    },
    {
      name: "italic",
      label: t`Italic`,
      icon: ItalicIcon,
      press: () => editor.chain().focus().toggleItalic().run(),
    },
    {
      name: "strike",
      label: t`Strikethrough`,
      icon: StrikethroughIcon,
      press: () => editor.chain().focus().toggleStrike().run(),
    },
    {
      name: "code",
      label: t`Code`,
      icon: CodeIcon,
      press: () => editor.chain().focus().toggleCode().run(),
    },
    { name: "link", label: t`Link`, icon: LinkIcon, press: () => setLinking(true) },
  ];
  if (withLists) {
    toggles.push(
      {
        name: "bulletList",
        label: t`Bulleted list`,
        icon: ListIcon,
        press: () => editor.chain().focus().toggleBulletList().run(),
      },
      {
        name: "orderedList",
        label: t`Numbered list`,
        icon: ListOrderedIcon,
        press: () => editor.chain().focus().toggleOrderedList().run(),
      },
    );
  }
  return (
    <BubbleMenu
      editor={editor}
      appendTo={container}
      updateDelay={100}
      getReferencedVirtualElement={() => visibleSelection(editor)}
      options={{
        placement: "top",
        offset: 8,
        flip: true,
        shift: true,
        onHide: () => setLinking(false),
      }}
      shouldShow={({ editor: e, state, element }) =>
        element.contains(document.activeElement) ||
        (e.isFocused &&
          !state.selection.empty &&
          !e.isActive("codeBlock") &&
          !e.isActive("detailsSummary") &&
          state.doc.textBetween(state.selection.from, state.selection.to).trim() !== "")
      }
      role="toolbar"
      aria-label={t`Text format`}
      className="z-40 flex items-center gap-0.5 rounded-xl bg-popover p-1 shadow-md ring-1 ring-foreground/10"
      data-editor-toolbar=""
    >
      {linking ? (
        <LinkField editor={editor} onDone={() => setLinking(false)} />
      ) : (
        toggles.map((toggle) => (
          <ToolbarButton
            key={toggle.name}
            label={toggle.label}
            icon={toggle.icon}
            pressed={active[toggle.name]}
            onPress={toggle.press}
          />
        ))
      )}
    </BubbleMenu>
  );
}
