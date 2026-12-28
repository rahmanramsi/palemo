import { Trans } from "@lingui/react/macro";
import { RefreshCwIcon } from "lucide-react";

import { Button } from "@/components/ui/button";

export function ReloadButton() {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="w-fit text-foreground pointer-coarse:h-11"
      onClick={() => window.location.reload()}
    >
      <RefreshCwIcon aria-hidden="true" data-icon="inline-start" />
      <Trans>Reload</Trans>
    </Button>
  );
}
