// Copyable record ID of a detail header (D-1): the last 8 hex characters (F-r6-018: the head of a
// UUIDv7 is its timestamp, so records created together share it; the tail is random), the full ID
// in `title` and on the clipboard.
import { useLingui } from "@lingui/react/macro";
import { CheckIcon, CopyIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";

export function DetailRecordId({ id }: { id: string }) {
  const { t } = useLingui();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);
  const copy = () => {
    void navigator.clipboard?.writeText(id).then(
      () => setCopied(true),
      () => undefined,
    );
  };
  return (
    <span className="inline-flex items-center gap-0.5 text-xs">
      <span>{t`ID`}</span>
      <code title={id} className="font-numeric ms-1 tabular-nums">
        {shortRecordId(id)}
      </code>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        onClick={copy}
        aria-label={copied ? t`Copied` : t`Copy ID`}
        className="pointer-coarse:size-8"
      >
        {copied ? <CheckIcon aria-hidden="true" /> : <CopyIcon aria-hidden="true" />}
      </Button>
      <span role="status" className="sr-only">
        {copied ? t`Copied` : ""}
      </span>
    </span>
  );
}

/** "…6f5d1c2a": the random tail of a UUID (hyphens removed), for display only. */
export function shortRecordId(id: string): string {
  const hex = id.replaceAll("-", "");
  return hex.length > 8 ? `…${hex.slice(-8)}` : hex;
}
