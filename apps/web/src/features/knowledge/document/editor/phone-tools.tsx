import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import type { Editor } from "@tiptap/core";
import { ImageIcon, LinkIcon, TableIcon, XIcon, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { hooksOf } from "@/features/knowledge/document/editor/editor-hooks";
import type { Formatting } from "@/features/knowledge/document/editor/formatting";
import {
  columnChanges,
  rowChanges,
  tableRemoval,
} from "@/features/knowledge/document/editor/insert-parts";
import { LinkForm } from "@/features/knowledge/document/editor/link-form";
import { FormatPanel } from "@/features/knowledge/document/editor/phone-format";
import { insertTable } from "@/features/knowledge/document/editor/table-commands";
import { TableSize } from "@/features/knowledge/document/editor/table-size";
import { holdSelection, useFormatting } from "@/features/knowledge/document/editor/toolbar-state";

function Tile({
  icon: Icon,
  label,
  disabled,
  onPress,
}: {
  icon: LucideIcon;
  label: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      className="h-16 flex-col gap-1.5 text-[0.8125rem] font-normal whitespace-normal pointer-coarse:h-16"
      disabled={disabled}
      onClick={onPress}
    >
      <Icon aria-hidden="true" />
      {label}
    </Button>
  );
}

function TablePanel({ editor }: { editor: Editor }) {
  const { i18n } = useLinguiRuntime();
  return (
    <div className="grid grid-cols-2 gap-2">
      {[...rowChanges, ...columnChanges, tableRemoval].map((part) => (
        <Tile
          key={part.id}
          icon={part.icon}
          label={i18n._(part.label)}
          onPress={() => part.run(editor)}
        />
      ))}
    </div>
  );
}

type Step = "link" | "table" | null;

function InsertPanel({
  editor,
  formatting,
  step,
  onStep,
  onClose,
  onPicture,
}: {
  editor: Editor;
  formatting: Formatting;
  step: Step;
  onStep: (step: Step) => void;
  onClose: () => void;
  onPicture?: (() => void) | undefined;
}) {
  const { t } = useLingui();
  if (step === "link") {
    return <LinkForm editor={editor} href={formatting.href} onDone={onClose} className="px-1" />;
  }
  if (step === "table") {
    return (
      <TableSize
        isWide
        onPick={(rows, columns) => {
          insertTable(editor, rows, columns);
          onClose();
        }}
      />
    );
  }
  return (
    <div className="grid grid-cols-2 gap-2">
      {formatting.takesPictures ? (
        <Tile
          icon={ImageIcon}
          label={t`Image`}
          onPress={() => {
            if (onPicture) onPicture();
            else hooksOf(editor).choosePicture?.();
            onClose();
          }}
        />
      ) : null}
      <Tile
        icon={LinkIcon}
        label={t`Link`}
        disabled={formatting.isPlain}
        onPress={() => onStep("link")}
      />
      <Tile
        icon={TableIcon}
        label={t`Table`}
        disabled={formatting.inTable}
        onPress={() => onStep("table")}
      />
    </div>
  );
}

export function PhoneTools({
  editor,
  kind,
  onClose,
  onPicture,
}: {
  editor: Editor;
  kind: "format" | "insert";
  onClose: () => void;
  onPicture?: () => void;
}) {
  const { t } = useLingui();
  const formatting = useFormatting(editor);
  const [part, setPart] = useState<"text" | "table">("text");
  const [step, setStep] = useState<Step>(null);
  const hasTabs = kind === "format" && formatting.inTable;
  const insertTitle = { link: t`Link`, table: t`Table` };
  const title = kind === "format" ? t`Format` : step ? insertTitle[step] : t`Insert`;
  let panel: ReactNode;
  if (kind === "insert") {
    panel = (
      <InsertPanel
        editor={editor}
        formatting={formatting}
        step={step}
        onStep={setStep}
        onClose={onClose}
        onPicture={onPicture}
      />
    );
  } else if (hasTabs && part === "table") panel = <TablePanel editor={editor} />;
  else panel = <FormatPanel editor={editor} formatting={formatting} />;
  return (
    <section
      aria-label={title}
      data-document-phone-tools={kind}
      className="max-h-[50dvh] shrink-0 overflow-y-auto overscroll-contain border-t bg-card pb-[max(12px,env(safe-area-inset-bottom))]"
      onMouseDown={(event) => {
        if (!(event.target instanceof HTMLInputElement)) holdSelection(event);
      }}
    >
      <div className="flex h-13 items-center gap-2 pr-1.5 pl-4">
        {hasTabs ? (
          <Tabs value={part} onValueChange={(next) => setPart(next as "text" | "table")}>
            <TabsList aria-label={title} className="h-11!">
              <TabsTrigger value="text" className="px-4">{t`Text`}</TabsTrigger>
              <TabsTrigger value="table" className="px-4">{t`Table`}</TabsTrigger>
            </TabsList>
          </Tabs>
        ) : (
          <h2 className="font-medium">{title}</h2>
        )}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t`Close`}
          className="ml-auto size-11"
          onClick={onClose}
        >
          <XIcon aria-hidden="true" />
        </Button>
      </div>
      <div className="px-3">{panel}</div>
    </section>
  );
}
