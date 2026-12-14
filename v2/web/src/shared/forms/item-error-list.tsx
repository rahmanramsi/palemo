// Server (422) errors on list items that have no input of their own (e.g. a person chosen in a
// PeoplePicker: `people[3].user_id` not_found). Each line names the item, then the field message.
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
