import { useLingui } from "@lingui/react/macro";
import { useState } from "react";

import { getExportObjectivesUrl } from "@/api/generated/endpoints/objectives/objectives";
import { showErrorToast } from "@/shared/async/action-error-toast";
import { downloadFile } from "@/shared/lib/download";

export function useExportObjectivesFile(divisionId: string | undefined, year: number) {
  const { i18n } = useLingui();
  const [pending, setPending] = useState(false);
  const run = async () => {
    if (!divisionId || pending) return;
    setPending(true);
    try {
      await downloadFile(getExportObjectivesUrl(divisionId, { year }), `objectives-${year}.xlsx`);
    } catch (error) {
      showErrorToast(i18n, error);
    } finally {
      setPending(false);
    }
  };
  return { run, pending };
}
