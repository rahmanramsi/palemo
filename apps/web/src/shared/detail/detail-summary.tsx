import type { ReactNode } from "react";

import { DetailFacts, type DetailFactEntry } from "@/shared/detail/detail-page";

export function DetailSummary({
  status,
  banner,
  facts = [],
  children,
}: {
  status?: ReactNode;
  banner?: ReactNode;
  facts?: readonly DetailFactEntry[];
  children?: ReactNode;
}) {
  return (
    <div className="grid min-w-0 grid-cols-1 content-start gap-5">
      {status ? <div className="flex flex-wrap items-center gap-2">{status}</div> : null}
      {banner}
      <DetailFacts facts={facts} className="border-b pb-4" />
      {children}
    </div>
  );
}
