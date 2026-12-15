import { useLingui } from "@lingui/react/macro";
import { useId, useState } from "react";

import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import type { KnowledgeShareInput } from "@/api/generated/model/knowledgeShareInput";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { ShareTargetPicker } from "@/features/knowledge/components/share-target-picker";
import type { KnowledgeChanges } from "@/features/knowledge/mutations";
import { SHARES_MAX, sameShares } from "@/features/knowledge/schemas";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { HelpPopover } from "@/shared/display/help-popover";
import { OverlayBody, OverlayFooter } from "@/shared/overlays/overlay-layout";
import { ResponsiveDialog } from "@/shared/overlays/responsive-dialog";

export default function ShareDialog({
  item,
  open,
  onClose,
  onSave,
}: {
  item: KnowledgeDetail;
  open: boolean;
  onClose: () => void;
  onSave: (changes: KnowledgeChanges) => Promise<unknown>;
}) {
  const { t } = useLingui();
  const pickerId = useId();
  const current = item.shares.map((s) => ({ type: s.type, id: s.id }));
  const [shares, setShares] = useState<KnowledgeShareInput[]>(current);
  const [error, setError] = useState<unknown>(undefined);
  const [pending, setPending] = useState(false);
  const draft = item.status === "draft";
  const changed = !sameShares(shares, current);
  const count = shares.length;
  const save = async () => {
    if (pending) return;
    setError(undefined);
    const changes: KnowledgeChanges = {};
    if (changed) changes.shares = shares;
    if (draft) changes.status = "published";
    if (Object.keys(changes).length === 0) {
      onClose();
      return;
    }
    setPending(true);
    try {
      await onSave(changes);
      onClose();
    } catch (e) {
      setError(e);
    } finally {
      setPending(false);
    }
  };
  return (
    <ResponsiveDialog open={open} onClose={onClose} title={t`Share`} dirty={changed}>
      <form
        className="contents"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <OverlayBody>
          <FormErrorAlert error={error} />
          <div className="grid gap-1.5 text-sm">
            <span className="flex items-center gap-1 font-medium">
              {t`Visible to`}
              <HelpPopover label={t`Visible to`}>
                {t`Drafts are visible only to you. Published documents are visible to the owning division and everyone it is shared with.`}
              </HelpPopover>
            </span>
            <span className="flex flex-wrap gap-1.5">
              {draft ? (
                <Badge variant="outline">{t`Draft · Only you`}</Badge>
              ) : (
                <Badge variant="secondary" className="max-w-full">
                  <span className="truncate">{t`Division ${item.division_name}`}</span>
                </Badge>
              )}
            </span>
          </div>
          <div className="grid gap-2">
            <Label htmlFor={pickerId}>{t`Share with`}</Label>
            <ShareTargetPicker
              control={{ id: pickerId }}
              value={shares}
              onValueChange={setShares}
              owningDivisionId={item.division_id}
              known={item.shares}
            />
            <span className="text-xs text-muted-foreground">{t`${count} of ${SHARES_MAX} selected`}</span>
          </div>
        </OverlayBody>
        <OverlayFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {t`Cancel`}
          </Button>
          <Button type="submit" aria-disabled={pending || undefined}>
            {pending ? t`Saving…` : draft ? t`Publish` : t`Save`}
          </Button>
        </OverlayFooter>
      </form>
    </ResponsiveDialog>
  );
}
