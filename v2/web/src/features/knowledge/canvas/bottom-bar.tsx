import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { MinusIcon, MoveHorizontalIcon, PlusIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useStoreValue, type EditorStore } from "@/features/knowledge/canvas/editor-state";
import { partOfEditor } from "@/features/knowledge/canvas/toolbar";

const ZOOMS = [0.5, 0.75, 0.9, 1, 1.25, 1.5, 2, 3];

function nextZoom(scale: number, direction: 1 | -1): number | undefined {
  return direction > 0
    ? ZOOMS.find((zoom) => zoom > scale + 0.005)
    : ZOOMS.findLast((zoom) => zoom < scale - 0.005);
}

function ZoomButton({
  label,
  icon: Icon,
  pressed,
  disabled = false,
  onClick,
}: {
  label: string;
  icon: typeof PlusIcon;
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={label}
            aria-pressed={pressed}
            disabled={disabled}
            focusableWhenDisabled
            className="aria-disabled:opacity-50 aria-pressed:bg-accent aria-pressed:text-accent-foreground"
            onClick={onClick}
          />
        }
      >
        <Icon aria-hidden="true" />
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

function Counts({ store }: { store: EditorStore }) {
  const { t } = useLingui();
  const page = useStoreValue(store, (state) => state.page);
  const pages = useStoreValue(store, (state) => state.pages);
  const words = useStoreValue(store, (state) => state.words);
  const shown = Math.min(page, pages);
  return (
    <div className="flex items-center gap-1.5 whitespace-nowrap tabular-nums">
      <span>{t`Page ${shown} of ${pages}`}</span>
      {words === null ? null : (
        <>
          <span aria-hidden="true">·</span>
          <span>{t`${plural(words, { one: "# word", other: "# words" })}`}</span>
        </>
      )}
    </div>
  );
}

export function BottomBar({ store }: { store: EditorStore }) {
  const { t, i18n } = useLingui();
  const scale = useStoreValue(store, (state) => state.scale);
  const zoom = useStoreValue(store, (state) => state.zoom);
  const smaller = nextZoom(scale, -1);
  const larger = nextZoom(scale, 1);
  const percent = i18n.number(scale, { style: "percent" });
  return (
    <footer
      {...partOfEditor}
      data-slot="document-status"
      className="flex h-8 shrink-0 items-center justify-between gap-4 border-t bg-background px-3 text-xs text-muted-foreground"
      onMouseDown={(event) => event.preventDefault()}
    >
      <Counts store={store} />
      <div className="flex items-center">
        <ZoomButton
          label={t`Zoom out`}
          icon={MinusIcon}
          disabled={smaller === undefined}
          onClick={() => {
            if (smaller) store.set({ zoom: smaller });
          }}
        />
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="xs"
                aria-label={t`Zoom ${percent}`}
                className="h-7 w-13 font-normal tabular-nums"
              />
            }
          >
            {percent}
          </DropdownMenuTrigger>
          <DropdownMenuContent {...partOfEditor} side="top" align="center" className="min-w-24">
            <DropdownMenuRadioGroup
              value={typeof zoom === "number" ? zoom : null}
              onValueChange={(next: number) => store.set({ zoom: next })}
            >
              {ZOOMS.toReversed().map((value) => (
                <DropdownMenuRadioItem
                  key={value}
                  value={value}
                  closeOnClick
                  className="tabular-nums"
                >
                  {i18n.number(value, { style: "percent" })}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <ZoomButton
          label={t`Zoom in`}
          icon={PlusIcon}
          disabled={larger === undefined}
          onClick={() => {
            if (larger) store.set({ zoom: larger });
          }}
        />
        <ZoomButton
          label={t`Fit width`}
          icon={MoveHorizontalIcon}
          pressed={zoom === "fit"}
          onClick={() => store.set({ zoom: "fit" })}
        />
      </div>
    </footer>
  );
}
