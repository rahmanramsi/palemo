import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { ChevronDownIcon, FileTextIcon, FileUpIcon, PlusIcon } from "lucide-react";
import { useRef } from "react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { documentTemplates, templateLabels } from "@/features/knowledge/editor/templates";
import { useNewDocument } from "@/features/knowledge/editor/use-new-document";
import { WORD_EXTENSIONS } from "@/features/knowledge/editor/word-file";
import { LoadingStatus } from "@/shared/async/skeletons";
import { BarActionLabel, barActionSizeClass } from "@/shared/components/bar-action";
import { cn } from "@/shared/lib/utils";

const placementClass = {
  inline: "pointer-coarse:h-11",
  bar: barActionSizeClass,
  floating: "h-12 rounded-full px-5 shadow-lg",
} as const;

export function NewDocumentButton({
  placement = "inline",
}: {
  placement?: keyof typeof placementClass;
}) {
  const inBar = placement === "bar";
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const { start, importWord, cancelImport, pending } = useNewDocument();
  const trigger = useRef<HTMLButtonElement>(null);
  const wordFile = useRef<HTMLInputElement>(null);
  const importing = pending === "word";
  const label = importing ? t`Importing…` : pending ? t`Creating…` : t`New document`;
  return (
    <>
      {importing ? (
        <Button
          type="button"
          variant="outline"
          className="pointer-coarse:h-11"
          onClick={() => {
            trigger.current?.focus();
            cancelImport();
          }}
        >
          {t`Cancel`}
        </Button>
      ) : null}
      <DropdownMenu>
        <DropdownMenuTrigger
          ref={trigger}
          render={
            <Button
              className={placementClass[placement]}
              aria-disabled={pending !== null || undefined}
            />
          }
        >
          {inBar ? (
            <BarActionLabel icon={PlusIcon} label={label} />
          ) : (
            <>
              <PlusIcon aria-hidden="true" data-icon="inline-start" />
              {label}
            </>
          )}
          <ChevronDownIcon
            aria-hidden="true"
            data-icon="inline-end"
            className={cn(inBar && "max-sm:hidden")}
          />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          {documentTemplates.map((template) => (
            <DropdownMenuItem key={template} onClick={() => void start(template)}>
              <FileTextIcon aria-hidden="true" />
              {i18n._(templateLabels[template])}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => wordFile.current?.click()}>
            <FileUpIcon aria-hidden="true" />
            {t`Import Word file`}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <input
        ref={wordFile}
        type="file"
        hidden
        aria-hidden="true"
        tabIndex={-1}
        accept={WORD_EXTENSIONS.join(",")}
        data-slot="word-file"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void importWord(file);
        }}
      />
      {importing ? <LoadingStatus label={t`Importing…`} /> : null}
    </>
  );
}
