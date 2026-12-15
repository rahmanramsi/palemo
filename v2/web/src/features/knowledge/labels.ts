import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";

import type { KnowledgeKind } from "@/api/generated/model/knowledgeKind";

export const knowledgeKindOptions = [
  "sop",
  "guide",
  "reference",
  "note",
] as const satisfies readonly KnowledgeKind[];

export const knowledgeKindLabels: Record<KnowledgeKind, MessageDescriptor> = {
  sop: msg`SOP`,
  guide: msg`Guide`,
  reference: msg`Reference`,
  note: msg`Note`,
};

export const knowledgeKindDescriptions: Record<KnowledgeKind, MessageDescriptor> = {
  sop: msg`Standard operating procedure`,
  guide: msg`Step-by-step instructions`,
  reference: msg`Reference material`,
  note: msg`Anything else`,
};

export const DRAFT_WATERMARK = msg`DRAFT`;
