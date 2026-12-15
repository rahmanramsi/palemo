export const maxInlineFilterFields = 3;

export function inlineFilterCount({
  fields,
  hasSearch,
  primary,
}: {
  fields: number;
  hasSearch: boolean;
  primary?: number | undefined;
}): number {
  const room = Math.max(0, maxInlineFilterFields - (hasSearch ? 1 : 0));
  const total = fields + (hasSearch ? 1 : 0);
  if (primary === undefined) return total <= maxInlineFilterFields ? fields : room;
  return Math.min(fields, room, Math.max(0, Math.floor(primary)));
}
