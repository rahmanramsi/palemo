import { useLingui } from "@lingui/react/macro";
import { ArrowLeftIcon, ImageIcon, LinkIcon, TableIcon, UnlinkIcon } from "lucide-react";
import { useRef, useState, type ComponentProps } from "react";

import { Button } from "@/components/ui/button";
import { DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { TableSizeGrid } from "@/features/knowledge/canvas/choice-grid";
import { linkAddress } from "@/features/knowledge/canvas/document-model";
import { useEditorTools, useEditorValue } from "@/features/knowledge/canvas/editor-state";
import { PICTURE_TYPES } from "@/features/knowledge/canvas/insert-tools";
import { ToolDrawer } from "@/features/knowledge/canvas/phone-editing/tool-drawer";

type Part = "list" | "link" | "table";

function LinkForm({ onDone }: { onDone: () => void }) {
  const { t } = useLingui();
  const { run, editor } = useEditorTools();
  const inLink = useEditorValue((state) => state.inLink);
  const [address, setAddress] = useState(
    () => (inLink ? editor.command.getRangeContext()?.startElement.url : undefined) ?? "",
  );
  const [selected] = useState(() => editor.command.getRangeText());
  const [invalid, setInvalid] = useState(false);
  return (
    <form
      className="flex min-w-0 flex-1 gap-1"
      onSubmit={(event) => {
        event.preventDefault();
        const url = linkAddress(address);
        if (!url) return setInvalid(true);
        run(({ command }) => {
          if (inLink) command.executeEditHyperlink(url);
          else command.executeHyperlink({ url, valueList: [{ value: selected || url }] });
        });
        onDone();
      }}
    >
      <Input
        autoFocus
        aria-label={t`Link address`}
        aria-invalid={invalid || undefined}
        placeholder="https://"
        inputMode="url"
        autoComplete="off"
        autoCapitalize="off"
        className="min-w-0 flex-1"
        value={address}
        onChange={(event) => {
          setAddress(event.target.value);
          setInvalid(false);
        }}
      />
      <Button type="submit" className="h-11">{t`Apply`}</Button>
    </form>
  );
}

export function InsertDrawer({
  onClose,
  ...props
}: Omit<ComponentProps<typeof ToolDrawer>, "heading" | "children">) {
  const { t } = useLingui();
  const { run, insertPicture, insertTable } = useEditorTools();
  const inTable = useEditorValue((state) => state.inTable);
  const inLink = useEditorValue((state) => state.inLink);
  const adding = useEditorValue((state) => state.addingPicture);
  const [part, setPart] = useState<Part>("list");
  const file = useRef<HTMLInputElement>(null);
  const close = () => {
    onClose();
    setPart("list");
  };
  const item = "h-12 w-full justify-start gap-3 px-2 text-base font-normal";
  return (
    <ToolDrawer
      {...props}
      onClose={close}
      heading={
        <>
          <DrawerTitle className={part === "list" ? undefined : "sr-only"}>
            {{ list: t`Insert`, link: t`Link`, table: t`Table size` }[part]}
          </DrawerTitle>
          {part === "list" ? null : (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t`Back`}
              className="-ms-2 size-11"
              onClick={() => setPart("list")}
            >
              <ArrowLeftIcon aria-hidden="true" />
            </Button>
          )}
          {part === "link" ? <LinkForm onDone={close} /> : null}
        </>
      }
    >
      {part === "list" ? (
        <div className="grid">
          <Button
            type="button"
            variant="ghost"
            className={item}
            disabled={adding}
            focusableWhenDisabled
            onClick={() => file.current?.click()}
          >
            <ImageIcon aria-hidden="true" />
            {t`Image`}
          </Button>
          <input
            ref={file}
            type="file"
            accept={PICTURE_TYPES}
            aria-label={t`Image`}
            tabIndex={-1}
            className="hidden"
            onChange={(event) => {
              const picture = event.target.files?.[0];
              event.target.value = "";
              if (!picture) return;
              insertPicture(picture);
              close();
            }}
          />
          <Button type="button" variant="ghost" className={item} onClick={() => setPart("link")}>
            <LinkIcon aria-hidden="true" />
            {t`Link`}
          </Button>
          {inLink ? (
            <Button
              type="button"
              variant="ghost"
              className={item}
              onClick={() => {
                run(({ command }) => command.executeCancelHyperlink());
                close();
              }}
            >
              <UnlinkIcon aria-hidden="true" />
              {t`Remove link`}
            </Button>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            className={item}
            disabled={inTable}
            focusableWhenDisabled
            onClick={() => setPart("table")}
          >
            <TableIcon aria-hidden="true" />
            {t`Table`}
          </Button>
        </div>
      ) : null}
      {part === "table" ? (
        <TableSizeGrid
          large
          onChoose={(rows, columns) => {
            insertTable(rows, columns);
            close();
          }}
        />
      ) : null}
    </ToolDrawer>
  );
}
