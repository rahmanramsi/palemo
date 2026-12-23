import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync } from "node:fs";
import path from "node:path";
import { deflateSync } from "node:zlib";
import type { Locator, Page } from "@playwright/test";
import { FFMPEG, OUT } from "./paths";

type Payload = { name: string; mimeType: string; buffer: Buffer };

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(data: Buffer): number {
  let c = 0xffffffff;
  for (const byte of data) c = CRC_TABLE[(c ^ byte) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

export function pngFile(name: string, size = 48): Payload {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(size * 3, Buffer.from([0x2e, 0x7d, 0x32]))]);
  const raw = Buffer.concat(Array.from({ length: size }, () => row));
  const buffer = Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  return { name, mimeType: "image/png", buffer };
}

export function cameraPhotoFile(name: string): Payload {
  const target = path.join(OUT, "fixtures", "camera-photo-4032x3024.jpg");
  if (!existsSync(target)) {
    mkdirSync(path.dirname(target), { recursive: true });
    const source = "gradients=s=4032x3024:c0=0x5a7d3c:c1=0xd9c9a0:c2=0x3b6ea5:n=3:seed=7,noise=alls=3:allf=t";
    const partial = `${target}.${process.pid}.jpg`;
    execFileSync(FFMPEG, ["-loglevel", "error", "-y", "-f", "lavfi", "-i", source, "-frames:v", "1", "-q:v", "31", partial]);
    renameSync(partial, target);
  }
  return { name, mimeType: "image/jpeg", buffer: readFileSync(target) };
}

export function pdfFile(name: string): Payload {
  return { name, mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n") };
}

export function fakePdfFile(name: string): Payload {
  return { name, mimeType: "application/pdf", buffer: Buffer.from("<html><script>alert(1)</script></html>") };
}

export async function chooseFiles(page: Page, trigger: Locator, files: Payload[]): Promise<void> {
  const chooser = page.waitForEvent("filechooser");
  await trigger.click();
  await (await chooser).setFiles(files);
}
