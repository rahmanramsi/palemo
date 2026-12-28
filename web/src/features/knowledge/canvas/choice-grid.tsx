import { useLingui } from "@lingui/react/macro";
import { BanIcon, CheckIcon } from "lucide-react";
import { useState, type KeyboardEvent } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/shared/lib/utils";

function moveInGrid(event: KeyboardEvent<HTMLElement>, columns: number) {
  const items = [...event.currentTarget.querySelectorAll<HTMLElement>("[data-choice]")];
  const at = items.findIndex((item) => item === event.target);
  const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: columns, ArrowUp: -columns }[event.key];
  if (at < 0) return;
  const next =
    event.key === "Home"
      ? items[0]
      : event.key === "End"
        ? items.at(-1)
        : step === undefined
          ? undefined
          : items[at + step];
  if (step === undefined && !next) return;
  event.preventDefault();
  next?.focus();
}

export type Swatch = { color: string; name: string };

const SWATCH_COLUMNS = 6;

export function SwatchGrid({
  label,
  swatches,
  value,
  none,
  onChoose,
}: {
  label: string;
  swatches: readonly Swatch[];
  value: string | null;
  none: string;
  onChoose: (color: string | null) => void;
}) {
  const current = value?.toUpperCase() ?? null;
  const known = swatches.some((swatch) => swatch.color === current);
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="grid gap-1"
      onKeyDown={(event) => moveInGrid(event, SWATCH_COLUMNS)}
    >
      <Button
        type="button"
        variant="ghost"
        role="radio"
        data-choice
        aria-checked={current === null}
        tabIndex={current === null || !known ? 0 : -1}
        className="justify-start px-2 font-normal"
        onClick={() => onChoose(null)}
      >
        <BanIcon aria-hidden="true" className="text-muted-foreground" />
        {none}
        {current === null ? <CheckIcon aria-hidden="true" className="ml-auto" /> : null}
      </Button>
      <div className="grid grid-cols-6">
        {swatches.map(({ color, name }) => (
          <Button
            key={color}
            type="button"
            variant="ghost"
            size="icon"
            role="radio"
            data-choice
            aria-label={name}
            title={name}
            aria-checked={current === color}
            tabIndex={current === color ? 0 : -1}
            onClick={() => onChoose(color)}
          >
            <span
              className="grid size-6 place-items-center rounded-full ring-1 ring-foreground/15 ring-inset"
              style={{ backgroundColor: color }}
            >
              {current === color ? (
                <CheckIcon
                  aria-hidden="true"
                  className={cn("size-3.5", isLight(color) ? "text-black" : "text-white")}
                />
              ) : null}
            </span>
          </Button>
        ))}
      </div>
    </div>
  );
}

function isLight(color: string): boolean {
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((at) =>
    parseInt(color.slice(at, at + 2), 16),
  );
  return red * 0.299 + green * 0.587 + blue * 0.114 > 150;
}

const TABLE_COLUMNS = 10;
const TABLE_ROWS = 8;
const TOUCH_TABLE_COLUMNS = 6;
const TOUCH_TABLE_ROWS = 5;

export function TableSizeGrid({
  large = false,
  onChoose,
}: {
  large?: boolean;
  onChoose: (rows: number, columns: number) => void;
}) {
  const across = large ? TOUCH_TABLE_COLUMNS : TABLE_COLUMNS;
  const down = large ? TOUCH_TABLE_ROWS : TABLE_ROWS;
  const cells = Array.from({ length: down * across }, (_, index) => ({
    row: Math.floor(index / across) + 1,
    column: (index % across) + 1,
  }));
  const { t } = useLingui();
  const [size, setSize] = useState({ row: 1, column: 1 });
  const { row: rows, column: columns } = size;
  return (
    <div className="grid gap-2">
      <div aria-hidden="true" className="text-center text-sm tabular-nums">
        {rows} × {columns}
      </div>
      <div
        role="group"
        aria-label={t`Table size`}
        className={cn("grid", large ? "mx-auto grid-cols-6" : "grid-cols-10")}
        onKeyDown={(event) => moveInGrid(event, across)}
      >
        {cells.map(({ row, column }) => (
          <button
            key={`${row}-${column}`}
            type="button"
            data-choice
            tabIndex={row === rows && column === columns ? 0 : -1}
            aria-label={t`${row} rows, ${column} columns`}
            className={cn(
              "group/cell p-0.5 outline-none",
              large ? "size-11" : "size-6 pointer-coarse:size-8",
            )}
            onFocus={() => setSize({ row, column })}
            onPointerEnter={() => setSize({ row, column })}
            onClick={() => onChoose(row, column)}
          >
            <span
              className={cn(
                "block size-full rounded-xs border group-focus-visible/cell:ring-2 group-focus-visible/cell:ring-ring",
                row <= rows && column <= columns
                  ? "border-primary bg-accent"
                  : "border-input/60 bg-card",
              )}
            />
          </button>
        ))}
      </div>
    </div>
  );
}
