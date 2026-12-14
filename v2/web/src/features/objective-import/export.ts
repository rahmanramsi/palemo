// "Export Excel" (contract-web.md §B7, §D): GET /divisions/{id}/exports/objectives?year= as a file
// download (same .xlsx format as the import). Used by Division › Objectives and the import page.
// Small on purpose (no xlsx code): the server builds the file.
import { useLingui } from "@lingui/react/macro";
import { useState } from "react";

import { getExportObjectivesUrl } from "@/api/generated/endpoints/objectives/objectives";
import { problemMessage } from "@/api/problem-messages";
import { toast } from "@/components/ui/toast-manager";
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
      toast.add({ type: "error", title: i18n._(problemMessage(error)) });
    } finally {
      setPending(false);
    }
  };
  return { run, pending };
}
