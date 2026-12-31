import { createIdempotencyKey } from "@/api/client";
import { addKnowledgeDocumentMedia } from "@/api/generated/endpoints/knowledge/knowledge";
import type { AddedPicture } from "@/features/knowledge/document/editor/types";

function pictureSize(file: Blob): Promise<{ width: number; height: number }> {
  return createImageBitmap(file).then((bitmap) => {
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size;
  });
}

export async function storePicture(
  knowledgeId: string,
  file: File,
): Promise<Required<AddedPicture>> {
  const size = await pictureSize(file);
  const { name } = await addKnowledgeDocumentMedia(knowledgeId, file, {
    "Idempotency-Key": createIdempotencyKey(),
  });
  return { name, ...size };
}
