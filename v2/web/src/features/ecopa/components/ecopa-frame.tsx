import { useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";

import { PageFrame } from "@/shared/components/page-frame";
import { SectionNav, SectionNavLink } from "@/shared/components/section-nav";

export function EcopaFrame({
  actions,
  width = "full",
  children,
}: {
  actions?: ReactNode;
  width?: "full" | "form";
  children: ReactNode;
}) {
  const { t } = useLingui();
  return (
    <PageFrame
      title={t`Ecopa integration`}
      width={width}
      leading={<span className="shrink-0 text-sm text-muted-foreground">{t`Installation`}</span>}
      actions={actions}
      tabs={
        <SectionNav
          label={t`Ecopa integration`}
          className="px-4 md:[&_a]:min-h-10 md:pointer-coarse:[&_a]:min-h-11"
        >
          <SectionNavLink to="/platform/ecopa" activeOptions={{ exact: true }}>
            {t`Configuration`}
          </SectionNavLink>
          <SectionNavLink to="/platform/ecopa/sync">{t`Account sync`}</SectionNavLink>
        </SectionNav>
      }
    >
      {children}
    </PageFrame>
  );
}
