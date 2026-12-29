import type { UserSummary } from "@/api/generated/model/userSummary";

export function hasPerson(people: readonly UserSummary[], id: string): boolean {
  return people.some((p) => p.id === id);
}

export function samePeople(a: readonly UserSummary[], b: readonly UserSummary[]): boolean {
  return a.length === b.length && a.every((person) => hasPerson(b, person.id));
}

export function togglePerson(
  people: readonly UserSummary[],
  person: UserSummary,
  max: number,
): UserSummary[] {
  if (hasPerson(people, person.id)) return people.filter((p) => p.id !== person.id);
  return people.length >= max ? [...people] : [...people, person];
}

export function matchesTyped(name: string, typed: string): boolean {
  const lower = name.toLocaleLowerCase();
  return typed
    .toLocaleLowerCase()
    .split(/\s+/)
    .every((word) => lower.includes(word));
}

export function listedPeople(input: {
  pinned: readonly UserSummary[];
  found: readonly UserSummary[];
  hidden: readonly string[];
  searching: boolean;
}): UserSummary[] {
  const shown = (person: UserSummary) => !input.hidden.includes(person.id);
  if (input.searching) return input.found.filter(shown);
  const pinned = input.pinned.filter(shown);
  return [...pinned, ...input.found.filter((p) => shown(p) && !hasPerson(pinned, p.id))];
}
