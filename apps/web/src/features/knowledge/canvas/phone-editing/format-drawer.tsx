import { Tabs } from "@base-ui/react/tabs";
import { useLingui } from "@lingui/react/macro";
import { useState, type ComponentProps } from "react";

import { DrawerTitle } from "@/components/ui/drawer";
import { useEditorValue } from "@/features/knowledge/canvas/editor-state";
import { ToolTab } from "@/features/knowledge/canvas/editor-tabs";
import { HOME_TOOLS } from "@/features/knowledge/canvas/home-tools";
import { ToolDrawer } from "@/features/knowledge/canvas/phone-editing/tool-drawer";
import { TABLE_TOOLS } from "@/features/knowledge/canvas/table-tools";
import { WrappedTools } from "@/features/knowledge/canvas/toolbar";

const IN_BAR = "history";
const TEXT_TOOLS = HOME_TOOLS.flat().filter((unit) => unit.id !== IN_BAR);
const CELL_TOOLS = TABLE_TOOLS.flat();

export function FormatDrawer(
  props: Omit<ComponentProps<typeof ToolDrawer>, "heading" | "children">,
) {
  const { t } = useLingui();
  const inTable = useEditorValue((state) => state.inTable);
  const [chosen, setChosen] = useState<"text" | "table">("text");
  const shown = inTable ? chosen : "text";
  return (
    <Tabs.Root value={shown} onValueChange={(next: "text" | "table") => setChosen(next)}>
      <ToolDrawer
        {...props}
        heading={
          <>
            <DrawerTitle className={inTable ? "sr-only" : undefined}>{t`Format`}</DrawerTitle>
            {inTable ? (
              <Tabs.List aria-label={t`Format`} className="-ms-3 flex h-14 items-stretch">
                <ToolTab value="text" label={t`Text`} />
                <ToolTab value="table" label={t`Table`} />
              </Tabs.List>
            ) : null}
          </>
        }
      >
        {shown === "table" ? (
          <WrappedTools key="table" label={t`Table`} units={CELL_TOOLS} />
        ) : (
          <WrappedTools key="text" label={t`Text`} units={TEXT_TOOLS} />
        )}
      </ToolDrawer>
    </Tabs.Root>
  );
}
