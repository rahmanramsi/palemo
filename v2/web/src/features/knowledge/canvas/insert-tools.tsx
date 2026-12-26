import { useLingui } from "@lingui/react/macro";
import {
  HashIcon,
  ImageIcon,
  LinkIcon,
  LoaderCircleIcon,
  PanelTopIcon,
  SeparatorHorizontalIcon,
  TableIcon,
} from "lucide-react";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Popover, PopoverTrigger } from "@/components/ui/popover";
import { TableSizeGrid } from "@/features/knowledge/canvas/choice-grid";
import { CommentButton } from "@/features/knowledge/canvas/comments/comment-tool";
import { LINK_KEYS } from "@/features/knowledge/canvas/shortcuts";
import { linkAddress } from "@/features/knowledge/canvas/document-model";
import type { Zone } from "@/features/knowledge/canvas/editor-library";
import { useEditorTools, useEditorValue } from "@/features/knowledge/canvas/editor-state";
import {
  partOfEditor,
  ToolButton,
  ToolPanel,
  type ToolUnit,
} from "@/features/knowledge/canvas/toolbar";

export const PICTURE_TYPES = "image/png,image/jpeg,image/gif,image/webp";

function SpinningIcon(props: React.ComponentProps<typeof LoaderCircleIcon>) {
  return <LoaderCircleIcon {...props} className="motion-safe:animate-spin" />;
}

function Picture() {
  const { t } = useLingui();
  const { insertPicture, focusText } = useEditorTools();
  const adding = useEditorValue((state) => state.addingPicture);
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <ToolButton
        id="picture"
        label={t`Image`}
        icon={adding ? (SpinningIcon as typeof ImageIcon) : ImageIcon}
        text
        unavailable={adding}
        onClick={() => input.current?.click()}
      />
      <input
        ref={input}
        type="file"
        accept={PICTURE_TYPES}
        aria-label={t`Image`}
        tabIndex={-1}
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) insertPicture(file);
          focusText();
        }}
      />
    </>
  );
}

function Link() {
  const { t } = useLingui();
  const { run, editor, textInput } = useEditorTools();
  const inLink = useEditorValue((state) => state.inLink);
  const [open, setOpen] = useState(false);
  const [address, setAddress] = useState("");
  const [invalid, setInvalid] = useState(false);
  const selected = useRef("");
  const opening = () => {
    selected.current = editor.command.getRangeText();
    const url = inLink ? editor.command.getRangeContext()?.startElement.url : undefined;
    setAddress(url ?? "");
    setInvalid(false);
  };
  const apply = () => {
    const url = linkAddress(address);
    if (!url) return setInvalid(true);
    run(({ command }) => {
      if (inLink) command.executeEditHyperlink(url);
      else command.executeHyperlink({ url, valueList: [{ value: selected.current || url }] });
    });
    setOpen(false);
  };
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) opening();
        setOpen(next);
      }}
    >
      <ToolButton
        id="link"
        label={t`Link`}
        icon={LinkIcon}
        text
        shortcut={LINK_KEYS}
        pressed={inLink}
        trigger={(button) => <PopoverTrigger render={button} />}
      />
      <ToolPanel initialFocus className="w-96">
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            event.stopPropagation();
            apply();
          }}
        >
          <Input
            aria-label={t`Link address`}
            aria-invalid={invalid || undefined}
            placeholder="https://"
            inputMode="url"
            autoComplete="off"
            value={address}
            onChange={(event) => {
              setAddress(event.target.value);
              setInvalid(false);
            }}
          />
          <Button type="submit">{t`Apply`}</Button>
        </form>
        {inLink ? (
          <Button
            type="button"
            variant="ghost"
            className="self-start"
            onClick={() => {
              run(({ command }) => command.executeCancelHyperlink());
              setOpen(false);
            }}
          >
            {t`Remove link`}
          </Button>
        ) : null}
      </ToolPanel>
    </Popover>
  );
}

function NewTable() {
  const { t } = useLingui();
  const { insertTable, textInput } = useEditorTools();
  const inTable = useEditorValue((state) => state.inTable);
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <ToolButton
        id="table"
        label={t`Table`}
        icon={TableIcon}
        text
        menu
        unavailable={inTable}
        trigger={(button) => <PopoverTrigger render={button} />}
      />
      <ToolPanel className="w-auto">
        <TableSizeGrid
          onChoose={(rows, columns) => {
            insertTable(rows, columns);
            setOpen(false);
          }}
        />
      </ToolPanel>
    </Popover>
  );
}

function PageBreak() {
  const { t } = useLingui();
  const { run } = useEditorTools();
  const outsideText = useEditorValue((state) => state.inTable || state.zone !== "main");
  return (
    <ToolButton
      id="page-break"
      label={t`Page break`}
      icon={SeparatorHorizontalIcon}
      text
      unavailable={outsideText}
      onClick={() => run(({ command }) => command.executePageBreak())}
    />
  );
}

function Bands() {
  const { t } = useLingui();
  const { run, textInput } = useEditorTools();
  const zone = useEditorValue((state) => state.zone);
  const zones: { value: Zone; label: string }[] = [
    { value: "main", label: t`Body` },
    { value: "header", label: t`Header` },
    { value: "footer", label: t`Footer` },
  ];
  return (
    <DropdownMenu>
      <ToolButton
        id="bands"
        label={t`Header and footer`}
        icon={PanelTopIcon}
        text
        menu
        className={zone === "main" ? undefined : "bg-accent text-accent-foreground"}
        trigger={(button) => <DropdownMenuTrigger render={button} />}
      />
      <DropdownMenuContent {...partOfEditor} finalFocus={textInput} align="start" className="w-48">
        <DropdownMenuRadioGroup
          value={zone}
          onValueChange={(next: Zone) =>
            run(({ command }) => {
              command.executeSetZone(next);
              if (next !== "main") command.executeFocus({ range: { startIndex: 0, endIndex: 0 } });
            })
          }
        >
          {zones.map(({ value, label }) => (
            <DropdownMenuRadioItem key={value} value={value} closeOnClick>
              {label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function PageNumber() {
  const { t } = useLingui();
  const { insertPageNumber, textInput } = useEditorTools();
  return (
    <DropdownMenu>
      <ToolButton
        id="page-number"
        label={t`Page number`}
        icon={HashIcon}
        text
        menu
        trigger={(button) => <DropdownMenuTrigger render={button} />}
      />
      <DropdownMenuContent {...partOfEditor} finalFocus={textInput} align="start" className="w-48">
        <DropdownMenuItem onClick={() => insertPageNumber("header")}>{t`Header`}</DropdownMenuItem>
        <DropdownMenuItem onClick={() => insertPageNumber("footer")}>{t`Footer`}</DropdownMenuItem>
        <DropdownMenuItem onClick={() => insertPageNumber("caret")}>
          {t`Cursor position`}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export const INSERT_TOOLS: ToolUnit[][] = [
  [
    { id: "picture", priority: 1, content: <Picture /> },
    { id: "link", priority: 2, content: <Link /> },
    { id: "table", priority: 3, content: <NewTable /> },
  ],
  [{ id: "comment", priority: 4, content: <CommentButton /> }],
  [{ id: "page-break", priority: 5, content: <PageBreak /> }],
  [
    { id: "bands", priority: 6, content: <Bands /> },
    { id: "page-number", priority: 7, content: <PageNumber /> },
  ],
];
