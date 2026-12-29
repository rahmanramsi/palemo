export type MentionPerson = { id: string; name: string };

export const MAX_COMMENT_LENGTH = 4000;
export const MAX_MENTIONS = 20;

const TOKEN = /@\[user:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\]/gi;
const MARKDOWN_SPECIAL = /[\\`*_{}[\]()#+\-.!|<>~]/g;

export function mentionToken(id: string): string {
  return `@[user:${id.toLowerCase()}]`;
}

export function mentionLabel(name: string): string {
  return `@${name.replace(/\s+/g, " ").trim()}`;
}

function escapeMarkdown(text: string): string {
  return text.replace(MARKDOWN_SPECIAL, (c) => `\\${c}`);
}

function byId(people: readonly MentionPerson[]): Map<string, MentionPerson> {
  return new Map(people.map((p) => [p.id.toLowerCase(), p]));
}

export function mentionMarkdown(
  body: string,
  people: readonly MentionPerson[],
  unknownName: string,
): string {
  const known = byId(people);
  return body.replace(TOKEN, (_match, id: string) => {
    const person = known.get(id.toLowerCase());
    return `**${escapeMarkdown(mentionLabel(person?.name ?? unknownName))}**`;
  });
}

export function bodyToDraft(
  body: string,
  people: readonly MentionPerson[],
  unknownName: string,
): { text: string; picked: MentionPerson[] } {
  const known = byId(people);
  const picked = new Map<string, MentionPerson>();
  const text = body.replace(TOKEN, (_match, id: string) => {
    const person = known.get(id.toLowerCase());
    if (!person) return mentionLabel(unknownName);
    picked.set(person.id, person);
    return mentionLabel(person.name);
  });
  return { text, picked: [...picked.values()] };
}

export function draftToBody(text: string, picked: readonly MentionPerson[]): string {
  const labels = picked
    .map((p) => ({ label: mentionLabel(p.name), token: mentionToken(p.id) }))
    .sort((a, b) => b.label.length - a.label.length);
  let out = "";
  let i = 0;
  while (i < text.length) {
    const hit =
      text[i] === "@"
        ? labels.find(({ label }) => {
            if (!text.startsWith(label, i)) return false;
            const after = text[i + label.length];
            return after === undefined || !/[\p{L}\p{N}_]/u.test(after);
          })
        : undefined;
    if (hit) {
      out += hit.token;
      i += hit.label.length;
    } else {
      out += text[i];
      i += 1;
    }
  }
  return out;
}

export type MentionQuery = { start: number; query: string };

export function activeMentionQuery(text: string, caret: number): MentionQuery | null {
  const before = text.slice(0, caret);
  const at = before.lastIndexOf("@");
  if (at < 0) return null;
  if (at > 0 && /[\p{L}\p{N}_]/u.test(before[at - 1] ?? "")) return null;
  const query = before.slice(at + 1);
  if (query.length > 40 || /[\n@]/.test(query) || /\s{2}/.test(query) || /^\s/.test(query))
    return null;
  return { start: at, query };
}

export function insertMention(
  text: string,
  mention: MentionQuery,
  caret: number,
  person: MentionPerson,
): { text: string; caret: number } {
  const label = `${mentionLabel(person.name)} `;
  const next = text.slice(0, mention.start) + label + text.slice(caret);
  return { text: next, caret: mention.start + label.length };
}
