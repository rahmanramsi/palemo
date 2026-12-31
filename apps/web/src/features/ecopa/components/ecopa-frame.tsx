import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageFrame } from "@/shared/components/page-frame";

export function EcopaFrame({
  page,
  actions,
  beside,
  width = "full",
  children,
}: {
  page: "configuration" | "sync";
  actions?: ReactNode;
  beside?: ReactNode;
  width?: "full" | "form";
  children: ReactNode;
}) {
  const { t } = useLingui();
  return (
    <PageFrame
      title={t`Ecopa integration`}
      width={width}
      leading={
        <span className="ms-1.5 shrink-0 text-sm text-muted-foreground">{t`Installation`}</span>
      }
      actions={actions}
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <nav aria-label={t`Ecopa integration`} className="max-w-full max-sm:w-full">
          <Tabs value={page}>
            <TabsList className="max-w-full justify-start overflow-x-auto [scrollbar-width:none] max-sm:w-full">
              <TabsTrigger
                value="configuration"
                nativeButton={false}
                className="px-3"
                render={<Link to="/platform/ecopa" />}
              >
                {t`Configuration`}
              </TabsTrigger>
              <TabsTrigger
                value="sync"
                nativeButton={false}
                className="px-3"
                render={<Link to="/platform/ecopa/sync" />}
              >
                {t`Account sync`}
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </nav>
        {beside}
      </div>
      {children}
    </PageFrame>
  );
}
