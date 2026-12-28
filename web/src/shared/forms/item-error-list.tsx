import { useLingui } from "@lingui/react";

import { fieldErrorMessage } from "@/api/field-messages";

export function ItemErrorList({ items }: { items: readonly { label: string; code: string }[] }) {
  const { i18n } = useLingui();
  if (items.length === 0) return null;
  return (
    <ul role="alert" className="grid gap-0.5 text-sm text-destructive">
      {items.map((item, i) => (
        <li key={`${item.label}-${i}`}>
          {item.label}: {i18n._(fieldErrorMessage(item.code))}
        </li>
      ))}
    </ul>
  );
}
