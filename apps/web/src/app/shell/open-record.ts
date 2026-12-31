export type RecordTarget =
  { kind: "kpi"; id: string } | { kind: "person"; id: string; divisionId: string };

type RecordOpener = (target: RecordTarget) => boolean;

const openers: RecordOpener[] = [];

function forget(open: RecordOpener) {
  const at = openers.indexOf(open);
  if (at >= 0) openers.splice(at, 1);
}

export function setRecordOpener(open: RecordOpener): () => void {
  openers.unshift(open);
  return () => forget(open);
}

export function setFallbackRecordOpener(open: RecordOpener): () => void {
  openers.push(open);
  return () => forget(open);
}

export function openRecord(target: RecordTarget): boolean {
  return openers.some((open) => open(target));
}
