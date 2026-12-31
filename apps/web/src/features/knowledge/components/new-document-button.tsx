import { useLingui } from "@lingui/react/macro";
import { PlusIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useNewDocument } from "@/features/knowledge/document/use-new-document";
import { BarActionLabel, barActionSizeClass } from "@/shared/components/bar-action";

const placementClass = {
  inline: "pointer-coarse:h-11",
  bar: barActionSizeClass,
  floating: "h-11 px-3 shadow-lg",
} as const;

export function NewDocumentButton({
  placement = "inline",
}: {
  placement?: keyof typeof placementClass;
}) {
  const { t } = useLingui();
  const { create, pending } = useNewDocument();
  return (
    <Button
      type="button"
      className={placementClass[placement]}
      aria-disabled={pending || undefined}
      onClick={() => void create()}
    >
      {placement === "bar" ? (
        <BarActionLabel icon={PlusIcon} label={t`New document`} />
      ) : (
        <>
          <PlusIcon aria-hidden="true" data-icon="inline-start" />
          {t`New document`}
        </>
      )}
    </Button>
  );
}
