import { useLingui } from "@lingui/react/macro";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";

import { cn } from "@/shared/lib/utils";

const ROWS = 6;
const COLUMNS = 8;
type Size = { rows: number; columns: number };

function moved(size: Size, key: string): Size | null {
  const { rows, columns } = size;
  switch (key) {
    case "ArrowUp":
      return { rows: Math.max(1, rows - 1), columns };
    case "ArrowDown":
      return { rows: Math.min(ROWS, rows + 1), columns };
    case "ArrowLeft":
      return { rows, columns: Math.max(1, columns - 1) };
    case "ArrowRight":
      return { rows, columns: Math.min(COLUMNS, columns + 1) };
    case "Home":
      return { rows, columns: 1 };
    case "End":
      return { rows, columns: COLUMNS };
    default:
      return null;
  }
}

export function TableSize({
  onPick,
  isWide = false,
}: {
  onPick: (rows: number, columns: number) => void;
  isWide?: boolean;
}) {
  const { t } = useLingui();
  const grid = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size>({ rows: 3, columns: 3 });
  const focusCell = ({ rows, columns }: Size) =>
    grid.current
      ?.querySelector<HTMLElement>(`[data-cell="${rows}-${columns}"]`)
      ?.focus({ preventScroll: true });
  useEffect(() => {
    grid.current?.querySelector<HTMLElement>("[data-cell='3-3']")?.focus({ preventScroll: true });
  }, []);
  const onKeyDown = (event: KeyboardEvent) => {
    const next = moved(size, event.key);
    if (!next) return;
    event.preventDefault();
    event.stopPropagation();
    setSize(next);
    focusCell(next);
  };
  const { rows, columns } = size;
  return (
    <div className="flex flex-col gap-2">
      <div
        ref={grid}
        role="grid"
        tabIndex={-1}
        aria-label={t`Table size`}
        className="flex flex-col"
        onKeyDown={onKeyDown}
      >
        {Array.from({ length: ROWS }, (_row, i) => (
          <div key={i} role="row" className="flex">
            {Array.from({ length: COLUMNS }, (_column, j) => {
              const cell = { rows: i + 1, columns: j + 1 };
              const isIn = i < rows && j < columns;
              const row = cell.rows;
              const column = cell.columns;
              return (
                <button
                  key={j}
                  type="button"
                  role="gridcell"
                  data-cell={`${row}-${column}`}
                  aria-label={t`${row} rows, ${column} columns`}
                  tabIndex={row === rows && column === columns ? 0 : -1}
                  className={cn("group/cell p-0.5 outline-none", isWide && "min-h-11 flex-1")}
                  onPointerEnter={(event) => {
                    if (event.pointerType === "mouse") setSize(cell);
                  }}
                  onFocus={() => setSize(cell)}
                  onClick={() => onPick(row, column)}
                >
                  <span
                    className={cn(
                      "block rounded-[3px] border",
                      isWide ? "h-10" : "size-5",
                      isIn ? "border-primary bg-primary/20" : "border-input/60",
                    )}
                  />
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <p aria-hidden="true" className="text-center text-xs text-muted-foreground tabular-nums">
        {rows} × {columns}
      </p>
    </div>
  );
}
