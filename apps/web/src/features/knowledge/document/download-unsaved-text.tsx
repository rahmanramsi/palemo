import { useLingui } from "@lingui/react/macro";
import { DownloadIcon } from "lucide-react";

import { Button } from "@/components/ui/button";

export function DownloadUnsavedText({ onClick }: { onClick: () => void }) {
  const { t } = useLingui();
  return (
    <Button
      type="button"
      variant="ghost"
      className="justify-self-start pointer-coarse:h-11"
      onClick={onClick}
    >
      <DownloadIcon aria-hidden="true" data-icon="inline-start" />
      {t`Download unsaved text`}
    </Button>
  );
}
