import { useState } from "react";

import { DATA_MODES, type DataMode } from "@/dev/mode";

const LABELS: Record<DataMode, string> = {
  demo: "Demo data",
  worst: "Worst case",
  empty: "Empty",
  one: "One",
  huge: "Huge",
};

export function DataToggle({
  initial,
  onChange,
}: {
  initial: DataMode;
  onChange: (mode: DataMode) => void;
}) {
  const [mode, setMode] = useState(initial);
  return (
    <div
      role="radiogroup"
      aria-label="Dev data"
      data-dev-data-toggle=""
      style={{
        position: "fixed",
        left: "50%",
        bottom: 12,
        transform: "translateX(-50%)",
        zIndex: 2147483647,
        display: "flex",
        gap: 2,
        padding: 3,
        borderRadius: 999,
        background: "#e5e5e5",
        boxShadow: "0 1px 3px rgb(0 0 0 / 0.2)",
        font: "11px/1 system-ui, sans-serif",
        color: "#171717",
      }}
    >
      {DATA_MODES.map((value) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={mode === value}
          onClick={() => {
            setMode(value);
            onChange(value);
          }}
          style={{
            border: 0,
            borderRadius: 999,
            padding: "5px 7px",
            cursor: "pointer",
            font: "inherit",
            color: "inherit",
            whiteSpace: "nowrap",
            background: mode === value ? "#ffffff" : "transparent",
            boxShadow: mode === value ? "0 1px 2px rgb(0 0 0 / 0.15)" : "none",
          }}
        >
          {LABELS[value]}
        </button>
      ))}
    </div>
  );
}
