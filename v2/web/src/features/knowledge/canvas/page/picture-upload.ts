import { createIdempotencyKey } from "@/api/client";
import { addKnowledgeDocumentMedia } from "@/api/generated/endpoints/knowledge/knowledge";

export type StoredPicture = { name: string; width: number; height: number };

const PICTURE_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);

export function isPictureType(type: string): boolean {
  return PICTURE_TYPES.has(type);
}

function pictureSize(file: Blob): Promise<{ width: number; height: number }> {
  return createImageBitmap(file).then((bitmap) => {
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size;
  });
}

export async function storePicture(knowledgeId: string, file: File): Promise<StoredPicture> {
  const size = await pictureSize(file);
  const { name } = await addKnowledgeDocumentMedia(knowledgeId, file, {
    "Idempotency-Key": createIdempotencyKey(),
  });
  return { name, ...size };
}
