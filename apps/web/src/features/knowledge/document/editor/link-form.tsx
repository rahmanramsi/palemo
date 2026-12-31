import { useLingui } from "@lingui/react/macro";
import type { Editor } from "@tiptap/core";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { applyLink, removeLink } from "@/features/knowledge/document/editor/formatting";
import { cn } from "@/shared/lib/utils";

export function LinkForm({
  editor,
  href,
  onDone,
  className,
}: {
  editor: Editor;
  href: string | null;
  onDone: () => void;
  className?: string;
}) {
  const { t } = useLingui();
  const errorId = useId();
  const [address, setAddress] = useState(href ?? "");
  const [isInvalid, setIsInvalid] = useState(false);
  const apply = () => {
    if (address.trim() === "" && href !== null) removeLink(editor);
    else if (!applyLink(editor, address)) {
      setIsInvalid(true);
      return;
    }
    onDone();
  };
  return (
    <form
      className={cn("flex flex-col gap-2", className)}
      onSubmit={(event) => {
        event.preventDefault();
        event.stopPropagation();
        apply();
      }}
    >
      <Input
        autoFocus
        aria-label={t`Link address`}
        aria-invalid={isInvalid || undefined}
        aria-describedby={isInvalid ? errorId : undefined}
        placeholder="https://"
        inputMode="url"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        value={address}
        onChange={(event) => {
          setAddress(event.target.value);
          setIsInvalid(false);
        }}
      />
      {isInvalid ? (
        <p id={errorId} role="alert" className="text-xs text-destructive">
          {t`Enter a link starting with http:// or https://`}
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        {href === null ? null : (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              removeLink(editor);
              onDone();
            }}
          >
            {t`Remove link`}
          </Button>
        )}
        <Button type="submit">{t`Apply`}</Button>
      </div>
    </form>
  );
}
