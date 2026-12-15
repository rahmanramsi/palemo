const LOCAL_SIGNATURE = 0x04034b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const END_SIGNATURE = 0x06054b50;
const END_MIN_LENGTH = 22;
const MAX_COMMENT = 0xffff;
const ZIP64_MARK = 0xffffffff;
const DATA_DESCRIPTOR_FLAG = 0x0008;
const STORED = 0;
const DEFLATED = 8;
const MAX_PART_BYTES = 8 << 20;

type Entry = {
  name: string;
  central: Uint8Array;
  flags: number;
  method: number;
  crc: number;
  compressedSize: number;
  size: number;
  data: Uint8Array;
};

let crcTable: Uint32Array | null = null;

function crc32(bytes: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crcTable[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

async function transform(bytes: Uint8Array, stream: CompressionStream | DecompressionStream) {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const out = await new Response(new Blob([copy]).stream().pipeThrough(stream)).arrayBuffer();
  return new Uint8Array(out);
}

function findEnd(view: DataView): number {
  const start = Math.max(0, view.byteLength - END_MIN_LENGTH - MAX_COMMENT);
  for (let i = view.byteLength - END_MIN_LENGTH; i >= start; i--) {
    if (view.getUint32(i, true) === END_SIGNATURE) return i;
  }
  return -1;
}

function readEntries(bytes: Uint8Array): Entry[] | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = findEnd(view);
  if (end < 0) return null;
  const count = view.getUint16(end + 10, true);
  const cdOffset = view.getUint32(end + 16, true);
  if (count === 0xffff || cdOffset === ZIP64_MARK) return null;
  const decoder = new TextDecoder();
  const entries: Entry[] = [];
  let at = cdOffset;
  for (let i = 0; i < count; i++) {
    if (at + 46 > bytes.byteLength || view.getUint32(at, true) !== CENTRAL_SIGNATURE) return null;
    const flags = view.getUint16(at + 8, true);
    const method = view.getUint16(at + 10, true);
    const crc = view.getUint32(at + 16, true);
    const compressedSize = view.getUint32(at + 20, true);
    const size = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const extraLength = view.getUint16(at + 30, true);
    const commentLength = view.getUint16(at + 32, true);
    const localOffset = view.getUint32(at + 42, true);
    if ([compressedSize, size, localOffset].includes(ZIP64_MARK)) return null;
    const recordLength = 46 + nameLength + extraLength + commentLength;
    if (at + recordLength > bytes.byteLength) return null;
    const name = decoder.decode(bytes.subarray(at + 46, at + 46 + nameLength));
    if (
      localOffset + 30 > bytes.byteLength ||
      view.getUint32(localOffset, true) !== LOCAL_SIGNATURE
    ) {
      return null;
    }
    const dataStart =
      localOffset +
      30 +
      view.getUint16(localOffset + 26, true) +
      view.getUint16(localOffset + 28, true);
    if (dataStart + compressedSize > bytes.byteLength) return null;
    entries.push({
      name,
      central: bytes.subarray(at, at + recordLength),
      flags,
      method,
      crc,
      compressedSize,
      size,
      data: bytes.subarray(dataStart, dataStart + compressedSize),
    });
    at += recordLength;
  }
  return entries;
}

async function readText(entry: Entry): Promise<string | null> {
  if (entry.size > MAX_PART_BYTES) return null;
  if (entry.method === STORED) return new TextDecoder().decode(entry.data);
  if (entry.method !== DEFLATED) return null;
  const raw = await transform(entry.data, new DecompressionStream("deflate-raw"));
  return new TextDecoder().decode(raw);
}

function writeZip(entries: Entry[]): Uint8Array {
  const encoder = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = encoder.encode(entry.name);
    const flags = entry.flags & ~DATA_DESCRIPTOR_FLAG;
    const central = entry.central.slice();
    const source = new DataView(central.buffer);
    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, LOCAL_SIGNATURE, true);
    lv.setUint16(4, source.getUint16(6, true), true);
    lv.setUint16(6, flags, true);
    lv.setUint16(8, entry.method, true);
    lv.setUint16(10, source.getUint16(12, true), true);
    lv.setUint16(12, source.getUint16(14, true), true);
    lv.setUint32(14, entry.crc, true);
    lv.setUint32(18, entry.compressedSize, true);
    lv.setUint32(22, entry.size, true);
    lv.setUint16(26, name.length, true);
    lv.setUint16(28, 0, true);
    local.set(name, 30);
    source.setUint16(8, flags, true);
    source.setUint16(10, entry.method, true);
    source.setUint32(16, entry.crc, true);
    source.setUint32(20, entry.compressedSize, true);
    source.setUint32(24, entry.size, true);
    source.setUint32(42, offset, true);
    locals.push(local, entry.data);
    centrals.push(central);
    offset += local.length + entry.data.length;
  }
  const cdSize = centrals.reduce((n, c) => n + c.length, 0);
  const end = new Uint8Array(END_MIN_LENGTH);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, END_SIGNATURE, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  const out = new Uint8Array(offset + cdSize + END_MIN_LENGTH);
  let at = 0;
  for (const part of [...locals, ...centrals, end]) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

export type PartRewrite = (name: string, xml: string) => string | null;

export async function rewriteParts(
  bytes: Uint8Array,
  match: (name: string) => boolean,
  rewrite: PartRewrite,
): Promise<Uint8Array | null> {
  const entries = readEntries(bytes);
  if (!entries) return null;
  let changed = false;
  const next: Entry[] = [];
  for (const entry of entries) {
    if (!match(entry.name)) {
      next.push(entry);
      continue;
    }
    const xml = await readText(entry);
    const replaced = xml === null ? null : rewrite(entry.name, xml);
    if (replaced === null || replaced === xml) {
      next.push(entry);
      continue;
    }
    const raw = new TextEncoder().encode(replaced);
    const data = await transform(raw, new CompressionStream("deflate-raw"));
    next.push({
      ...entry,
      method: DEFLATED,
      crc: crc32(raw),
      size: raw.length,
      compressedSize: data.length,
      data,
    });
    changed = true;
  }
  return changed ? writeZip(next) : bytes;
}

export async function someParts(
  bytes: Uint8Array,
  match: (name: string) => boolean,
  test: (xml: string) => boolean,
): Promise<boolean> {
  const entries = readEntries(bytes);
  if (!entries) return false;
  for (const entry of entries) {
    if (!match(entry.name)) continue;
    const xml = await readText(entry);
    if (xml !== null && test(xml)) return true;
  }
  return false;
}
