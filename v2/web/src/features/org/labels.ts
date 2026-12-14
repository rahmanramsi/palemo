import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

import { Tone } from "@/api/generated/model/tone";

export const toneOptions = Object.values(Tone);

export const toneLabels: Record<Tone, MessageDescriptor> = {
  forest: msg`Forest`,
  ocean: msg`Ocean`,
  indigo: msg`Indigo`,
  terracotta: msg`Terracotta`,
  slate: msg`Slate`,
  gradient_aurora: msg`Aurora gradient`,
  gradient_ocean: msg`Ocean gradient`,
  gradient_sunset: msg`Sunset gradient`,
};
