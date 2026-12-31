import { useLingui } from "@lingui/react/macro";
import { SlidersHorizontalIcon } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { FilterLabels } from "@/shared/forms/filter-labels";
import { OverlayBody, OverlayFooter } from "@/shared/overlays/overlay-layout";
import { ResponsiveDialog } from "@/shared/overlays/responsive-dialog";
import { useMediaQuery } from "@/shared/overlays/use-media-query";

const NARROW_QUERY = "(max-width: 1023px), (max-width: 63.9375rem)";

export type FilterBarField = {
  key: string;
  active: boolean;
  width: string;
  control: (inline: boolean) => ReactNode;
};

export function FilterBar({
  label,
  search,
  fields,
  chips,
  onClear,
}: {
  label: string;
  search?: ReactNode;
  fields: readonly FilterBarField[];
  chips?: ReactNode;
  onClear: () => void;
}) {
  const { t } = useLingui();
  const narrow = useMediaQuery(NARROW_QUERY);
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const count = fields.filter((field) => field.active).length;
  const canClear = count > 0 || Boolean(chips);
  return (
    <div
      role="search"
      aria-label={label}
      data-list-toolbar=""
      className="flex min-w-0 flex-wrap items-start gap-2"
    >
      {search ? <div className="min-w-0 flex-1 basis-40 lg:max-w-64">{search}</div> : null}
      {narrow ? (
        <Button
          ref={triggerRef}
          type="button"
          variant="outline"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={count > 0 ? t`Filter, ${count} active` : undefined}
          onClick={() => setOpen(true)}
        >
          <SlidersHorizontalIcon aria-hidden="true" data-icon="inline-start" />
          {t`Filter`}
          <span className="min-w-[1ch] text-center font-numeric text-mark tabular-nums">
            {count > 0 ? count : null}
          </span>
        </Button>
      ) : (
        <FilterLabels hidden>
          {fields.map((field) => (
            <div key={field.key} className={field.width}>
              {field.control(true)}
            </div>
          ))}
          <Button
            type="button"
            variant="ghost"
            className="text-muted-foreground"
            disabled={!canClear}
            onClick={onClear}
          >
            {t`Clear filters`}
          </Button>
        </FilterLabels>
      )}
      {chips}
      {narrow ? (
        <ResponsiveDialog
          open={open}
          onClose={() => setOpen(false)}
          title={t`Filter`}
          finalFocus={triggerRef}
        >
          <OverlayBody>
            {fields.map((field) => (
              <div key={field.key} className="min-w-0">
                {field.control(false)}
              </div>
            ))}
          </OverlayBody>
          <OverlayFooter>
            <Button type="button" variant="outline" disabled={!canClear} onClick={onClear}>
              {t`Clear filters`}
            </Button>
            <Button type="button" onClick={() => setOpen(false)}>
              {t`Close`}
            </Button>
          </OverlayFooter>
        </ResponsiveDialog>
      ) : null}
    </div>
  );
}
