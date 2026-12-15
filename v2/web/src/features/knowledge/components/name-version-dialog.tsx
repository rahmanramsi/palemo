import { useLingui } from "@lingui/react/macro";
import { useId, useState } from "react";

import { createIdempotencyKey } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { OverlayBody, OverlayFooter } from "@/shared/overlays/overlay-layout";
import { ResponsiveDialog } from "@/shared/overlays/responsive-dialog";

export const VERSION_NAME_MAX = 100;

export default function NameVersionDialog({
  open,
  onClose,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  onSave: (name: string, idempotencyKey: string) => Promise<unknown>;
}) {
  const { t } = useLingui();
  const nameId = useId();
  const [name, setName] = useState("");
  const [key] = useState(createIdempotencyKey);
  const [error, setError] = useState<unknown>(undefined);
  const [pending, setPending] = useState(false);
  const trimmed = name.trim();
  const save = async () => {
    if (pending || !trimmed) return;
    setError(undefined);
    setPending(true);
    try {
      await onSave(trimmed, key);
      onClose();
    } catch (e) {
      setError(e);
    } finally {
      setPending(false);
    }
  };
  return (
    <ResponsiveDialog open={open} onClose={onClose} title={t`Name version`} dirty={trimmed !== ""}>
      <form
        className="contents"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <OverlayBody>
          <FormErrorAlert error={error} />
          <div className="grid gap-2">
            <Label htmlFor={nameId}>{t`Version name`}</Label>
            <Input
              id={nameId}
              autoComplete="off"
              required
              maxLength={VERSION_NAME_MAX}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
        </OverlayBody>
        <OverlayFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {t`Cancel`}
          </Button>
          <Button type="submit" aria-disabled={pending || !trimmed || undefined}>
            {pending ? t`Saving…` : t`Save version`}
          </Button>
        </OverlayFooter>
      </form>
    </ResponsiveDialog>
  );
}
