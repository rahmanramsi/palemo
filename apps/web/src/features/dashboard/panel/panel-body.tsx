import type { ReactNode } from "react";

import { PanelHost } from "@/features/dashboard/panel/panel-host";
import { PanelScroller } from "@/features/dashboard/panel/side-panel";

export function PanelBody({
  name,
  toolbar,
  children,
}: {
  name: string;
  toolbar?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      {toolbar ? (
        <div className="flex min-h-12 shrink-0 flex-wrap items-center gap-x-4 gap-y-2 px-4 py-1.5">
          {toolbar}
        </div>
      ) : null}
      <PanelHost>
        <PanelScroller name={name} {...(toolbar ? { className: "pt-1" } : {})}>
          {children}
        </PanelScroller>
      </PanelHost>
    </>
  );
}
