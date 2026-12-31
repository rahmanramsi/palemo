export type PersonRef = { id: string; divisionId: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SEPARATOR = ".";

export function personRefText({ id, divisionId }: PersonRef): string {
  return `${id}${SEPARATOR}${divisionId}`;
}

export function parsePersonRef(value: string | undefined): PersonRef | null {
  const [id = "", divisionId = "", ...rest] = value?.split(SEPARATOR) ?? [];
  return rest.length === 0 && UUID.test(id) && UUID.test(divisionId) ? { id, divisionId } : null;
}
