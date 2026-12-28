import { Trans } from "@lingui/react/macro";
import { CircleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export function TextConflictNotice({ children }: { children: ReactNode }) {
  return (
    <Alert variant="destructive" data-task-text-conflict="">
      <CircleAlertIcon aria-hidden="true" />
      <AlertTitle>
        <Trans>This was changed by someone else</Trans>
      </AlertTitle>
      <AlertDescription className="max-h-48 overflow-y-auto overscroll-contain text-foreground!">
        {children}
      </AlertDescription>
    </Alert>
  );
}
