import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

import { precheckUpload, type UploadIssue } from "@/shared/lib/upload";

export const WORD_EXTENSIONS = [".docx", ".docm"];
const MAX_WORD_BYTES = 52_428_800;

const issues: Record<UploadIssue["kind"], MessageDescriptor> = {
  size: msg`Word file is larger than 50 MB`,
  empty: msg`Word file is empty`,
  type: msg`Not a Word file (.docx)`,
  limit: msg`Not a Word file (.docx)`,
};

export function wordFileIssue(file: Pick<File, "name" | "size">): MessageDescriptor | null {
  const issue = precheckUpload(file, { max_bytes: MAX_WORD_BYTES, extensions: WORD_EXTENSIONS });
  return issue ? issues[issue.kind] : null;
}

export function titleOfFile(name: string): string {
  return name
    .replace(/\.doc[xm]$/iu, "")
    .replace(/\s+/gu, " ")
    .trim();
}
