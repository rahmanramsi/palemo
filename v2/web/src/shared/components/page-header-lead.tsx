import { createContext, use, useLayoutEffect, type ReactNode } from "react";

export interface PageHeaderLeadValue {
  node: ReactNode;
  register: () => () => void;
}

const PageHeaderLeadContext = createContext<PageHeaderLeadValue | null>(null);

export const PageHeaderLeadProvider = PageHeaderLeadContext;

export function PageHeaderLead() {
  const lead = use(PageHeaderLeadContext);
  const register = lead?.register;
  useLayoutEffect(() => register?.(), [register]);
  return lead ? lead.node : null;
}

export function PageTitleRow({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-w-0 items-start gap-2">
      <PageHeaderLead />
      {children}
    </div>
  );
}
