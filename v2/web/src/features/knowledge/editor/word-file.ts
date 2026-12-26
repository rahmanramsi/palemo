import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { QueryClient } from "@tanstack/react-query";

import type { KnowledgeConversionLoss } from "@/api/generated/model/knowledgeConversionLoss";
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

const newImportKey = (id: string) => ["knowledge-new-import", id] as const;

export function rememberNewImport(
  queryClient: QueryClient,
  id: string,
  losses: readonly KnowledgeConversionLoss[],
) {
  queryClient.setQueryData(newImportKey(id), losses);
}

export function newImportLosses(
  queryClient: QueryClient,
  id: string,
): readonly KnowledgeConversionLoss[] {
  return queryClient.getQueryData(newImportKey(id)) ?? [];
}

export function forgetNewImport(queryClient: QueryClient, id: string) {
  queryClient.removeQueries({ queryKey: newImportKey(id), exact: true });
}
