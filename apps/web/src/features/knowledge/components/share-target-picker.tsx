import { useIsMobile } from "@/shared/overlays/use-media-query";
import { ChipsDrawer } from "@/shared/pickers/chips-drawer";
import { OptionLabel } from "@/shared/pickers/option-label";
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { keepPreviousData } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";

import { useListShareTargets } from "@/api/generated/endpoints/knowledge/knowledge";
import type { KnowledgeShare } from "@/api/generated/model/knowledgeShare";
import type { KnowledgeShareInput } from "@/api/generated/model/knowledgeShareInput";
import type { KnowledgeShareType } from "@/api/generated/model/knowledgeShareType";
import type { ListShareTargetsParams } from "@/api/generated/model/listShareTargetsParams";
import type { ShareTarget } from "@/api/generated/model/shareTarget";
import { problemMessage } from "@/api/problem-messages";
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from "@/components/ui/combobox";
import type { FieldControlProps } from "@/shared/forms/form-field";
import { SelectControl } from "@/shared/forms/select-field";
import { useDivisionLookup } from "@/shared/lookups/divisions";
import { useDebouncedValue } from "@/shared/lib/use-debounced-value";

const Q_MAX = 100;
const SUGGESTION_LIMIT = 20;

type Option = { key: string; type: KnowledgeShareType; id: string; name: string; hint?: string };

const keyOf = (s: { type: KnowledgeShareType; id: string }) => `${s.type}:${s.id}`;

const keepBelow = { side: "none", align: "shift", fallbackAxisSide: "none" } as const;

function scrollRoomBelow(el: HTMLElement | null) {
  if (!el) return;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
}

export function ShareTargetPicker({
  value,
  onValueChange,
  owningDivisionId,
  known,
  below,
  control,
  onBlur,
}: {
  value: readonly KnowledgeShareInput[];
  onValueChange: (next: KnowledgeShareInput[]) => void;
  owningDivisionId: string;
  known: readonly KnowledgeShare[];
  below: ReactNode;
  control?: Partial<FieldControlProps>;
  onBlur?: () => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const anchor = useComboboxAnchor();
  const [input, setInput] = useState("");
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<KnowledgeShareType | "">("");
  const [picked, setPicked] = useState<ReadonlyMap<string, Option>>(() => new Map());
  const divisions = useDivisionLookup();
  const drawer = useIsMobile();

  const q = useDebouncedValue(input.trim().slice(0, Q_MAX));
  const params: ListShareTargetsParams = {
    limit: SUGGESTION_LIMIT,
    ...(q ? { q } : {}),
    ...(type ? { type } : {}),
  };
  const suggestions = useListShareTargets(params, {
    query: { enabled: open, placeholderData: keepPreviousData },
  });

  const page = suggestions.data?.items ?? [];
  const divisionName = (id: string | null) =>
    id
      ? (page.find((p) => p.type === "division" && p.id === id)?.name ??
        divisions.data?.byId.get(id)?.name)
      : undefined;
  const toOption = (s: ShareTarget): Option => {
    const division = s.type === "team" ? divisionName(s.division_id) : undefined;
    return {
      key: keyOf(s),
      type: s.type,
      id: s.id,
      name: s.name,
      hint: s.type === "division" ? t`Division` : division ? t`Team · ${division}` : t`Team`,
    };
  };
  const items = page
    .filter((s) => !(s.type === "division" && s.id === owningDivisionId))
    .map(toOption);

  const names = new Map<string, Option>();
  for (const s of known)
    names.set(keyOf(s), { key: keyOf(s), type: s.type, id: s.id, name: s.name });
  for (const [k, o] of picked) names.set(k, o);
  const selected: Option[] = value.map(
    (s) => names.get(keyOf(s)) ?? { key: keyOf(s), type: s.type, id: s.id, name: "…" },
  );

  const more = Boolean(suggestions.data?.next_cursor);
  const emptyText = suggestions.error
    ? i18n._(problemMessage(suggestions.error))
    : suggestions.isFetching
      ? t`Searching…`
      : q
        ? t`No divisions or teams match “${q}”`
        : t`No divisions or teams found`;

  const change = (next: Option[]) => {
    setPicked((prev) => {
      const map = new Map(prev);
      for (const o of next) map.set(o.key, o);
      return map;
    });
    onValueChange(next.map((o) => ({ type: o.type, id: o.id })));
  };
  const list = (
    <>
      <ComboboxEmpty className={drawer ? "flex empty:hidden" : undefined}>
        {emptyText}
      </ComboboxEmpty>
      <ComboboxList aria-label={t`Share with`} aria-busy={suggestions.isFetching || undefined}>
        {(o: Option) => (
          <ComboboxItem key={o.key} value={o} className="min-h-10 md:min-h-8">
            <OptionLabel label={o.name} detail={o.hint} />
          </ComboboxItem>
        )}
      </ComboboxList>
      {more && items.length > 0 ? (
        <p className="px-2 py-1.5 text-xs text-muted-foreground">
          {t`More results · Search to narrow the list`}
        </p>
      ) : null}
    </>
  );

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
      {drawer ? (
        <ChipsDrawer<Option>
          id={control?.id}
          name={control?.name}
          value={selected}
          onValueChange={change}
          items={items}
          itemToStringLabel={(o) => o.name}
          itemToStringValue={(o) => o.key}
          isItemEqualToValue={(a, b) => a.key === b.key}
          renderChip={(o) => (
            <span className="max-w-[20ch] truncate" title={o.name}>
              {o.name}
            </span>
          )}
          removeLabel={(o) => {
            const name = o.name;
            return t`Remove ${name}`;
          }}
          search={input}
          onSearchChange={setInput}
          open={open}
          onOpenChange={setOpen}
          list={list}
          fallbackTitle={t`Share with`}
          placeholder={t`Search divisions and teams`}
          searchPlaceholder={t`Search divisions and teams`}
          maxLength={Q_MAX}
          onBlur={onBlur}
          aria-describedby={control?.["aria-describedby"]}
          aria-invalid={control?.["aria-invalid"]}
        />
      ) : (
        <Combobox
          multiple
          items={items}
          value={selected}
          onValueChange={change}
          inputValue={input}
          onInputValueChange={setInput}
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            if (next) scrollRoomBelow(anchor.current);
          }}
          filter={null}
          itemToStringLabel={(o: Option) => o.name}
          itemToStringValue={(o: Option) => o.key}
          isItemEqualToValue={(a: Option, b: Option) => a.key === b.key}
          {...(control?.name ? { name: control.name } : {})}
        >
          <ComboboxChips ref={anchor} className="scroll-mt-4 scroll-mb-72">
            <ComboboxValue>
              {(chips: Option[]) =>
                chips.map((o) => {
                  const name = o.name;
                  return (
                    <ComboboxChip key={o.key} removeLabel={t`Remove ${name}`}>
                      <span className="max-w-[20ch] truncate" title={name}>
                        {name}
                      </span>
                    </ComboboxChip>
                  );
                })
              }
            </ComboboxValue>
            <ComboboxChipsInput
              id={control?.id}
              aria-label={t`Share with`}
              aria-describedby={control?.["aria-describedby"]}
              aria-invalid={control?.["aria-invalid"]}
              placeholder={t`Search divisions and teams`}
              maxLength={Q_MAX}
              autoComplete="off"
              onBlur={onBlur}
              className="bg-transparent"
            />
          </ComboboxChips>
          <ComboboxContent anchor={anchor} collisionAvoidance={keepBelow}>
            {list}
          </ComboboxContent>
        </Combobox>
      )}
      <div className="flex items-center justify-between gap-2">
        {below}
        <SelectControl<KnowledgeShareType>
          aria-label={t`Show divisions, teams or both`}
          className="w-40"
          value={type}
          allLabel={t`Divisions and teams`}
          options={[
            { value: "division", label: t`Divisions only` },
            { value: "team", label: t`Teams only` },
          ]}
          onValueChange={(next) => setType(next ?? "")}
        />
      </div>
    </div>
  );
}
