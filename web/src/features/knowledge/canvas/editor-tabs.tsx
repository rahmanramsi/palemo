import { Tabs } from "@base-ui/react/tabs";
import { useLingui } from "@lingui/react/macro";

import { partOfEditor } from "@/features/knowledge/canvas/toolbar";
import { cn } from "@/shared/lib/utils";

export type EditorTab = "home" | "insert" | "layout" | "table";

export function ToolTab({ value, label }: { value: string; label: string }) {
  return (
    <Tabs.Tab
      value={value}
      className={cn(
        "relative flex items-center rounded-lg px-3 text-sm font-medium whitespace-nowrap text-muted-foreground outline-none select-none hover:text-foreground",
        "focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-ring",
        "data-active:text-foreground data-active:after:absolute data-active:after:inset-x-3 data-active:after:bottom-0 data-active:after:h-0.5 data-active:after:rounded-full data-active:after:bg-primary",
        value === "table" && "text-tone-text data-active:text-tone-text",
      )}
    >
      {label}
    </Tabs.Tab>
  );
}

export function EditorTabList({ inTable }: { inTable: boolean }) {
  const { t } = useLingui();
  const tabs: { value: EditorTab; label: string }[] = [
    { value: "home", label: t`Home` },
    { value: "insert", label: t`Insert` },
    { value: "layout", label: t`Layout` },
    ...(inTable ? [{ value: "table" as const, label: t`Table` }] : []),
  ];
  return (
    <Tabs.List
      {...partOfEditor}
      aria-label={t`Editor tools`}
      className="flex h-full shrink-0 items-stretch"
      onMouseDown={(event) => event.preventDefault()}
    >
      {tabs.map(({ value, label }) => (
        <ToolTab key={value} value={value} label={label} />
      ))}
    </Tabs.List>
  );
}
