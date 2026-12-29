import { useLingui } from "@lingui/react/macro";
import {
  AlignVerticalJustifyCenterIcon,
  AlignVerticalJustifyEndIcon,
  AlignVerticalJustifyStartIcon,
  BetweenHorizontalEndIcon,
  BetweenHorizontalStartIcon,
  BetweenVerticalEndIcon,
  BetweenVerticalStartIcon,
  Grid2X2Icon,
  PaintBucketIcon,
  PanelTopIcon,
  PlusIcon,
  SquareIcon,
  SquareDashedIcon,
  TableCellsMergeIcon,
  TableCellsSplitIcon,
  Trash2Icon,
  PlusSquareIcon,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverTrigger } from "@/components/ui/popover";
import { SwatchGrid } from "@/features/knowledge/canvas/choice-grid";
import { toggleHeaderRow } from "@/features/knowledge/canvas/editor-actions";
import type { CanvasCommand, VerticalAlign } from "@/features/knowledge/canvas/editor-library";
import { useEditorTools, useEditorValue } from "@/features/knowledge/canvas/editor-state";
import {
  partOfEditor,
  ToolButton,
  ToolPanel,
  type ToolUnit,
} from "@/features/knowledge/canvas/toolbar";

type Action = { label: string; icon?: LucideIcon; run: (command: CanvasCommand) => void };

function ActionItems({ actions }: { actions: Action[] }) {
  const { run } = useEditorTools();
  return actions.map(({ label, icon: Icon, run: act }) => (
    <DropdownMenuItem key={label} onClick={() => run(({ command }) => act(command))}>
      {Icon ? <Icon aria-hidden="true" /> : null}
      {label}
    </DropdownMenuItem>
  ));
}

function InsertCells() {
  const { t } = useLingui();
  const { textInput } = useEditorTools();
  return (
    <DropdownMenu>
      <ToolButton
        id="insert-cells"
        label={t`Insert`}
        icon={PlusIcon}
        text
        menu
        trigger={(button) => <DropdownMenuTrigger render={button} />}
      />
      <DropdownMenuContent {...partOfEditor} finalFocus={textInput} align="start" className="w-52">
        <ActionItems
          actions={[
            {
              label: t`Insert row above`,
              icon: BetweenHorizontalStartIcon,
              run: (command) => command.executeInsertTableTopRow(),
            },
            {
              label: t`Insert row below`,
              icon: BetweenHorizontalEndIcon,
              run: (command) => command.executeInsertTableBottomRow(),
            },
            {
              label: t`Insert column left`,
              icon: BetweenVerticalStartIcon,
              run: (command) => command.executeInsertTableLeftCol(),
            },
            {
              label: t`Insert column right`,
              icon: BetweenVerticalEndIcon,
              run: (command) => command.executeInsertTableRightCol(),
            },
          ]}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function DeleteCells() {
  const { t } = useLingui();
  const { run, textInput } = useEditorTools();
  return (
    <DropdownMenu>
      <ToolButton
        id="delete-cells"
        label={t`Delete`}
        icon={Trash2Icon}
        text
        menu
        trigger={(button) => <DropdownMenuTrigger render={button} />}
      />
      <DropdownMenuContent {...partOfEditor} finalFocus={textInput} align="start" className="w-48">
        <ActionItems
          actions={[
            { label: t`Delete row`, run: (command) => command.executeDeleteTableRow() },
            { label: t`Delete column`, run: (command) => command.executeDeleteTableCol() },
          ]}
        />
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          onClick={() => run(({ command }) => command.executeDeleteTable())}
        >
          {t`Delete table`}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function MergeAndSplit() {
  const { t } = useLingui();
  const { run } = useEditorTools();
  const several = useEditorValue((state) => state.cellsSelected);
  const merged = useEditorValue((state) => state.cellMerged);
  return (
    <>
      <ToolButton
        id="merge"
        label={t`Merge cells`}
        icon={TableCellsMergeIcon}
        unavailable={!several}
        onClick={() => run(({ command }) => command.executeMergeTableCell())}
      />
      <ToolButton
        id="split"
        label={t`Split merged cell`}
        icon={TableCellsSplitIcon}
        unavailable={!merged || several}
        onClick={() => run(({ command }) => command.executeCancelMergeTableCell())}
      />
    </>
  );
}

function Borders() {
  const { t } = useLingui();
  const { textInput } = useEditorTools();
  return (
    <DropdownMenu>
      <ToolButton
        id="borders"
        label={t`Borders`}
        icon={Grid2X2Icon}
        menu
        trigger={(button) => <DropdownMenuTrigger render={button} />}
      />
      <DropdownMenuContent {...partOfEditor} finalFocus={textInput} align="start" className="w-48">
        <ActionItems
          actions={[
            {
              label: t`All borders`,
              icon: Grid2X2Icon,
              run: (command) => command.executeTableBorderType("all"),
            },
            {
              label: t`Outside borders`,
              icon: SquareIcon,
              run: (command) => command.executeTableBorderType("external"),
            },
            {
              label: t`Inside borders`,
              icon: PlusSquareIcon,
              run: (command) => command.executeTableBorderType("internal"),
            },
            {
              label: t`No borders`,
              icon: SquareDashedIcon,
              run: (command) => command.executeTableBorderType("empty"),
            },
          ]}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function CellColor() {
  const { t } = useLingui();
  const { run, textInput } = useEditorTools();
  const [open, setOpen] = useState(false);
  const color = useEditorValue((state) => state.cellColor);
  const swatches = [
    { color: "#F2F2F2", name: t`Light grey` },
    { color: "#D9E2F3", name: t`Light blue` },
    { color: "#E2EFD9", name: t`Light green` },
    { color: "#FFF2CC", name: t`Light yellow` },
    { color: "#FBE4D5", name: t`Light orange` },
    { color: "#F8D7DA", name: t`Light red` },
    { color: "#A6A6A6", name: t`Grey` },
    { color: "#1F3864", name: t`Navy` },
    { color: "#1E7B4F", name: t`Green` },
    { color: "#FFC000", name: t`Yellow` },
    { color: "#C55A11", name: t`Orange` },
    { color: "#C00000", name: t`Red` },
  ];
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <ToolButton
        id="cell-color"
        label={t`Cell colour`}
        icon={PaintBucketIcon}
        mark={color}
        trigger={(button) => <PopoverTrigger render={button} />}
      />
      <ToolPanel className="w-auto p-1.5">
        <SwatchGrid
          label={t`Cell colour`}
          none={t`No colour`}
          swatches={swatches}
          value={color}
          onChoose={(next) => {
            run(({ command }) => command.executeTableTdBackgroundColor(next ?? ""));
            setOpen(false);
          }}
        />
      </ToolPanel>
    </Popover>
  );
}

function CellAlignment() {
  const { t } = useLingui();
  const { run } = useEditorTools();
  const current = useEditorValue((state) => state.cellAlign);
  const choices: { value: VerticalAlign; label: string; icon: LucideIcon }[] = [
    { value: "top", label: t`Align top`, icon: AlignVerticalJustifyStartIcon },
    { value: "middle", label: t`Align middle`, icon: AlignVerticalJustifyCenterIcon },
    { value: "bottom", label: t`Align bottom`, icon: AlignVerticalJustifyEndIcon },
  ];
  return choices.map(({ value, ...choice }) => (
    <ToolButton
      key={value}
      id={`cell-${value}`}
      {...choice}
      pressed={current === value}
      onClick={() => run(({ command }) => command.executeTableTdVerticalAlign(value))}
    />
  ));
}

function HeaderRow() {
  const { t } = useLingui();
  const { run } = useEditorTools();
  const pressed = useEditorValue((state) => state.headerRow);
  return (
    <ToolButton
      id="header-row"
      label={t`Repeat header row`}
      icon={PanelTopIcon}
      text
      pressed={pressed}
      onClick={() => run(toggleHeaderRow)}
    />
  );
}

export const TABLE_TOOLS: ToolUnit[][] = [
  [
    { id: "insert-cells", priority: 1, content: <InsertCells /> },
    { id: "delete-cells", priority: 2, content: <DeleteCells /> },
  ],
  [{ id: "merge", priority: 3, content: <MergeAndSplit /> }],
  [
    { id: "borders", priority: 4, content: <Borders /> },
    { id: "cell-color", priority: 5, content: <CellColor /> },
  ],
  [{ id: "cell-alignment", priority: 6, content: <CellAlignment /> }],
  [{ id: "header-row", priority: 7, content: <HeaderRow /> }],
];
