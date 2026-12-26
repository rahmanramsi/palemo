import { useLingui } from "@lingui/react/macro";
import {
  FileIcon,
  FrameIcon,
  RectangleHorizontalIcon,
  RectangleVerticalIcon,
  RotateCwSquareIcon,
} from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Popover, PopoverTrigger } from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import type { Margins, PaperDirection } from "@/features/knowledge/canvas/editor-library";
import { useEditorTools, useEditorValue } from "@/features/knowledge/canvas/editor-state";
import {
  MARGIN_PRESETS,
  marginsFit,
  namedPaper,
  PAPERS,
  shownMargins,
  storedMargins,
  type MarginPresetId,
  type PaperId,
} from "@/features/knowledge/canvas/paper";
import {
  partOfEditor,
  ToolButton,
  ToolPanel,
  type ToolUnit,
} from "@/features/knowledge/canvas/toolbar";

function PaperSize() {
  const { t, i18n } = useLingui();
  const { changePaper, textInput } = useEditorTools();
  const paper = useEditorValue((state) => state.paper);
  const names: Record<PaperId, string> = {
    a4: "A4",
    f4: t`F4 (Folio)`,
    letter: "Letter",
    legal: "Legal",
    a5: "A5",
    a3: "A3",
  };
  return (
    <DropdownMenu>
      <ToolButton
        id="paper-size"
        label={t`Paper size`}
        icon={FileIcon}
        text
        menu
        trigger={(button) => <DropdownMenuTrigger render={button} />}
      />
      <DropdownMenuContent {...partOfEditor} finalFocus={textInput} align="start" className="w-64">
        <DropdownMenuRadioGroup
          value={namedPaper(paper)?.id ?? null}
          onValueChange={(next: PaperId) => {
            const chosen = PAPERS.find(({ id }) => id === next);
            if (chosen) changePaper({ width: chosen.width, height: chosen.height });
          }}
        >
          {PAPERS.map(({ id, size: [width, height] }) => (
            <DropdownMenuRadioItem
              key={id}
              value={id}
              closeOnClick
              disabled={
                !marginsFit(paper.margins, PAPERS.find((other) => other.id === id) ?? paper)
              }
            >
              {names[id]}
              <span className="ml-auto text-muted-foreground tabular-nums">
                {i18n.number(width)} × {i18n.number(height)} cm
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Orientation() {
  const { t } = useLingui();
  const { changePaper, textInput } = useEditorTools();
  const landscape = useEditorValue((state) => state.landscape);
  const choices: { value: PaperDirection; label: string; icon: typeof FileIcon }[] = [
    { value: "vertical", label: t`Portrait`, icon: RectangleVerticalIcon },
    { value: "horizontal", label: t`Landscape`, icon: RectangleHorizontalIcon },
  ];
  return (
    <DropdownMenu>
      <ToolButton
        id="orientation"
        label={t`Orientation`}
        icon={RotateCwSquareIcon}
        text
        menu
        trigger={(button) => <DropdownMenuTrigger render={button} />}
      />
      <DropdownMenuContent {...partOfEditor} finalFocus={textInput} align="start" className="w-44">
        <DropdownMenuRadioGroup
          value={landscape ? "horizontal" : "vertical"}
          onValueChange={(paperDirection: PaperDirection) => changePaper({ paperDirection })}
        >
          {choices.map(({ value, label, icon: Icon }) => (
            <DropdownMenuRadioItem key={value} value={value} closeOnClick>
              <Icon aria-hidden="true" />
              {label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function sameMargins(a: Margins, b: Margins): boolean {
  return a.every((value, index) => Math.abs(value - (b[index] ?? 0)) < 0.03);
}

function MarginFields({ onDone }: { onDone: () => void }) {
  const { t, i18n } = useLingui();
  const { changePaper } = useEditorTools();
  const paper = useEditorValue((state) => state.paper);
  const direction: PaperDirection = useEditorValue((state) => state.landscape)
    ? "horizontal"
    : "vertical";
  const current = shownMargins(paper.margins, direction);
  const [fields, setFields] = useState(() =>
    current.map((value) => i18n.number(value, { useGrouping: false })),
  );
  const names: Record<MarginPresetId, string> = {
    normal: t`Normal`,
    narrow: t`Narrow`,
    moderate: t`Moderate`,
    wide: t`Wide`,
  };
  const labels = [t`Top`, t`Right`, t`Bottom`, t`Left`];
  const typed = fields.map((value) =>
    value.trim() === "" ? NaN : Number(value.replace(",", ".")),
  );
  const margins = storedMargins(typed as Margins, direction);
  const fits = marginsFit(margins, paper);
  const apply = (next: Margins) => {
    changePaper({ margins: next });
    onDone();
  };
  return (
    <>
      <div className="grid">
        {MARGIN_PRESETS.map(({ id, centimetres }) => {
          const stored = storedMargins(centimetres, direction);
          const [vertical, horizontal] = centimetres;
          return (
            <Button
              key={id}
              type="button"
              variant="ghost"
              aria-pressed={sameMargins(current, centimetres)}
              disabled={!marginsFit(stored, paper)}
              className="justify-between px-2 font-normal aria-pressed:bg-accent aria-pressed:text-accent-foreground"
              onClick={() => apply(stored)}
            >
              {names[id]}
              <span className="text-muted-foreground tabular-nums">
                {vertical === horizontal
                  ? i18n.number(vertical)
                  : `${i18n.number(vertical)} × ${i18n.number(horizontal)}`}{" "}
                cm
              </span>
            </Button>
          );
        })}
      </div>
      <Separator />
      <form
        className="grid grid-cols-2 gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (fits) apply(margins);
        }}
      >
        {labels.map((label, index) => (
          <Field key={label} className="gap-1" data-invalid={!fits || undefined}>
            <FieldLabel htmlFor={`margin-${index}`} className="text-xs text-muted-foreground">
              {label} (cm)
            </FieldLabel>
            <Input
              id={`margin-${index}`}
              inputMode="decimal"
              autoComplete="off"
              aria-invalid={!fits || undefined}
              value={fields[index] ?? ""}
              onChange={(event) => {
                const { value } = event.target;
                setFields((now) => now.map((field, at) => (at === index ? value : field)));
              }}
            />
          </Field>
        ))}
        <Button type="submit" disabled={!fits} className="col-span-2">
          {t`Apply`}
        </Button>
      </form>
    </>
  );
}

function MarginPicker() {
  const { t } = useLingui();
  const { textInput } = useEditorTools();
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <ToolButton
        id="margins"
        label={t`Margins`}
        icon={FrameIcon}
        text
        menu
        trigger={(button) => <PopoverTrigger render={button} />}
      />
      <ToolPanel className="w-64">
        <MarginFields onDone={() => setOpen(false)} />
      </ToolPanel>
    </Popover>
  );
}

export const LAYOUT_TOOLS: ToolUnit[][] = [
  [
    { id: "margins", priority: 1, content: <MarginPicker /> },
    { id: "orientation", priority: 2, content: <Orientation /> },
    { id: "paper-size", priority: 3, content: <PaperSize /> },
  ],
];
