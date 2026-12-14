// The one "not available" copy of a project template (404, 403, malformed id; D-26), shared by the
// detail and edit routes.
import { useLingui } from "@lingui/react/macro";

import type { UnavailableCopy } from "@/shared/detail/detail-states";

export function useTemplateUnavailable(): UnavailableCopy {
  const { t } = useLingui();
  return {
    title: t`Template not available`,
    list: { label: t`Go to Project templates`, link: { to: "/projects/templates" } },
  };
}
