import { useLingui } from "@lingui/react/macro";
import { CheckIcon, CopyIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/shared/lib/utils";

/** Small "Code: <request id>" line with a copy button (UX §8.4.5, PLAN §3). */
export function RequestIdCopy({
  requestId,
  className,
}: {
  requestId: string;
  className?: string | undefined;
}) {
  const { t } = useLingui();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const copy = () => {
    void navigator.clipboard?.writeText(requestId).then(
      () => setCopied(true),
      () => undefined,
    );
  };

  return (
    <p className={cn("flex items-center gap-1 text-xs text-muted-foreground", className)}>
      <span>{t`Request ID`}</span>
      <code className="font-numeric break-all select-all">{requestId}</code>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        onClick={copy}
        aria-label={copied ? t`Copied` : t`Copy request ID`}
        className="pointer-coarse:size-8"
      >
        {copied ? <CheckIcon aria-hidden="true" /> : <CopyIcon aria-hidden="true" />}
      </Button>
      <span role="status" className="sr-only">
        {copied ? t`Copied` : ""}
      </span>
    </p>
  );
}
