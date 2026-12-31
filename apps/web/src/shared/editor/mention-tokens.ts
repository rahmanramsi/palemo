export type MentionPerson = { id: string; name: string };

const uuid = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const token = new RegExp(`@\\[user:(${uuid})\\]`, "gi");
const wholeId = new RegExp(`^${uuid}$`, "i");
const wordCharacter = /[\p{L}\p{N}_]/u;
const maxQueryLength = 40;

export function isMentionId(value: string): boolean {
  return wholeId.test(value);
}

export function mentionToken(id: string): string {
  return `@[user:${id.toLowerCase()}]`;
}

export function mentionLabel(name: string): string {
  return `@${name.replace(/\s+/g, " ").trim()}`;
}

const maskStart = "\ue000";
const maskEnd = "\ue001";
const masked = new RegExp(`${maskStart}{2}user:(${uuid})${maskEnd}`, "gi");

export function hasMask(source: string): boolean {
  return source.search(masked) >= 0;
}

export function maskMentions(source: string): string {
  return source.replace(token, (raw) => `${maskStart}${maskStart}${raw.slice(2, -1)}${maskEnd}`);
}

export function unmaskMentions(text: string): string {
  return text.replace(masked, (raw) => `@[${raw.slice(2, -1)}]`);
}

export type MentionPart = { text: string } | { id: string };

export function splitMasked(text: string): MentionPart[] {
  const parts: MentionPart[] = [];
  let from = 0;
  for (const match of text.matchAll(masked)) {
    if (match.index > from) parts.push({ text: text.slice(from, match.index) });
    parts.push({ id: (match[1] ?? "").toLowerCase() });
    from = match.index + match[0].length;
  }
  if (from < text.length) parts.push({ text: text.slice(from) });
  return parts;
}

function withUniqueLabel(people: readonly MentionPerson[]): MentionPerson[] {
  const byId = new Map(people.map((person) => [person.id.toLowerCase(), person]));
  const counts = new Map<string, number>();
  for (const { name } of byId.values()) {
    counts.set(mentionLabel(name), (counts.get(mentionLabel(name)) ?? 0) + 1);
  }
  return [...byId.values()].filter(({ name }) => counts.get(mentionLabel(name)) === 1);
}

export function tokensToLabels(source: string, people: readonly MentionPerson[]): string {
  const names = new Map(withUniqueLabel(people).map((p) => [p.id.toLowerCase(), p.name]));
  return source.replace(token, (raw, id: string) => {
    const name = names.get(id.toLowerCase());
    return name === undefined ? raw : mentionLabel(name);
  });
}

export function labelsToTokens(text: string, people: readonly MentionPerson[]): string {
  const labels = withUniqueLabel(people)
    .map(({ id, name }) => ({ label: mentionLabel(name), token: mentionToken(id) }))
    .sort((a, b) => b.label.length - a.label.length);
  let result = "";
  let at = 0;
  while (at < text.length) {
    const hit =
      text[at] === "@"
        ? labels.find(
            ({ label }) =>
              text.startsWith(label, at) && !wordCharacter.test(text[at + label.length] ?? ""),
          )
        : undefined;
    result += hit ? hit.token : text[at];
    at += hit ? hit.label.length : 1;
  }
  return result;
}

export function mentionQueryBefore(text: string): { start: number; query: string } | null {
  const start = text.lastIndexOf("@");
  if (start < 0 || wordCharacter.test(text[start - 1] ?? "")) return null;
  const query = text.slice(start + 1);
  const isQuery = query.length <= maxQueryLength && !/[\n\ufffc]|\s{2}|^\s/.test(query);
  return isQuery ? { start, query } : null;
}
