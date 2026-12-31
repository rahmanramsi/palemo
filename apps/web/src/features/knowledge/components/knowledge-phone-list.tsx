import { useLingui } from "@lingui/react/macro";
import { useId } from "react";

import type { KnowledgeItem } from "@/api/generated/model/knowledgeItem";
import { KnowledgePhoneRow } from "@/features/knowledge/components/knowledge-phone-row";

type RowProps = { shared: boolean; onPrefetch: (id: string) => void };

function Group({
  label,
  count,
  items,
  ...row
}: RowProps & { label: string; count: number | undefined; items: readonly KnowledgeItem[] }) {
  const headingId = useId();
  if (items.length === 0) return null;
  return (
    <section aria-labelledby={headingId}>
      <h2 className="flex min-h-11 items-center gap-1.5 px-4 pt-3.5 pb-1.5 text-[0.8125rem]/5 font-semibold text-muted-foreground tabular-nums">
        <span id={headingId}>{label}</span>
        {count === undefined ? null : <span className="ms-auto">{count}</span>}
      </h2>
      <ul>
        {items.map((item) => (
          <KnowledgePhoneRow key={item.id} item={item} {...row} />
        ))}
      </ul>
    </section>
  );
}

export function KnowledgePhoneList({
  recents,
  items,
  complete,
  busy,
  ...row
}: RowProps & {
  recents: readonly KnowledgeItem[];
  items: readonly KnowledgeItem[];
  complete: boolean;
  busy: boolean;
}) {
  const { t } = useLingui();
  if (recents.length === 0)
    return (
      <ul aria-label={t`Knowledge`} aria-busy={busy || undefined}>
        {items.map((item) => (
          <KnowledgePhoneRow key={item.id} item={item} {...row} />
        ))}
      </ul>
    );
  const opened = new Set(recents.map(({ id }) => id));
  const others = items.filter(({ id }) => !opened.has(id));
  return (
    <div aria-busy={busy || undefined}>
      <Group label={t`Recently opened`} count={recents.length} items={recents} {...row} />
      <Group
        label={t`Other documents`}
        count={complete ? others.length : undefined}
        items={others}
        {...row}
      />
    </div>
  );
}
