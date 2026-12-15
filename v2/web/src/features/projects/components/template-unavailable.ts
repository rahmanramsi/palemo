import { useLingui } from "@lingui/react/macro";

import type { UnavailableCopy } from "@/shared/detail/detail-states";

export function useTemplateUnavailable(): UnavailableCopy {
  const { t } = useLingui();
  return {
    title: t`Template not available`,
    list: { label: t`Go to Project templates`, link: { to: "/projects/templates" } },
  };
}
