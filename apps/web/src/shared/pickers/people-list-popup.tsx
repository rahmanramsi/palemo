import { useLingui } from "@lingui/react/macro";
import { keepPreviousData } from "@tanstack/react-query";
import { UsersIcon } from "lucide-react";
import { useEffect, useRef, useState, type RefObject } from "react";

import { useListPeople } from "@/api/generated/endpoints/users/users";
import type { UserSummary } from "@/api/generated/model/userSummary";
import { Button } from "@/components/ui/button";
import { Combobox, ComboboxInput, ComboboxItem, ComboboxList } from "@/components/ui/combobox";
import { PersonInitials } from "@/shared/display/person-initials";
import { useDebouncedValue } from "@/shared/lib/use-debounced-value";
import { useOpenTaskCount } from "@/shared/lookups/division-members";
import { useDivisionLookup } from "@/shared/lookups/divisions";
import { useIsMobile } from "@/shared/overlays/use-media-query";
import { ListPopup, ListPopupStatus, typedReasons } from "@/shared/pickers/list-popup";
import { OptionLabel } from "@/shared/pickers/option-label";
import {
  hasPerson,
  listedPeople,
  matchesTyped,
  samePeople,
  togglePerson,
} from "@/shared/pickers/people-list-model";
import { PersonOption } from "@/shared/pickers/person-option";
import { reviewerCandidates } from "@/shared/pickers/reviewer-candidates";

const Q_MAX = 100;
const SUGGESTION_LIMIT = 20;
const TOP_ID = "";

type Option = { id: string; name: string; person: UserSummary | null };

export type PeopleListSeveral = {
  label: string;
  title: string;
  value: readonly UserSummary[];
  max: number;
  hidden?: readonly string[];
  counted?: number;
  startOpen?: boolean;
  topOption?: boolean;
  onSave: (people: UserSummary[]) => void;
};

export type PeopleListPopupProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  divisionId: string;
  topOption: string;
  value: UserSummary | null;
  hidden?: readonly string[];
  showOpenTasks?: boolean;
  onPick: (person: UserSummary | null) => void;
  several?: PeopleListSeveral | undefined;
  triggerRef: RefObject<HTMLElement | null>;
};

const toOption = (person: UserSummary): Option => ({ id: person.id, name: person.name, person });
const noIds: readonly string[] = [];

function changedOption(
  selected: readonly Option[],
  next: Option | Option[] | null,
): Option | undefined {
  if (!Array.isArray(next)) return next ?? undefined;
  const added = next.find((o) => !selected.some((s) => s.id === o.id));
  return added ?? selected.find((s) => !next.some((o) => o.id === s.id));
}

function PeopleListBody({
  title,
  divisionId,
  topOption,
  value,
  hidden = noIds,
  showOpenTasks = false,
  several,
  severalMode,
  onSeveral,
  draft,
  onDraftChange,
  onChoose,
  onDismiss,
  inputRef,
  mobile,
}: Omit<PeopleListPopupProps, "open" | "onOpenChange" | "onPick" | "triggerRef"> & {
  severalMode: boolean;
  onSeveral: () => void;
  draft: readonly UserSummary[];
  onDraftChange: (next: UserSummary[]) => void;
  onChoose: (person: UserSummary | null) => void;
  onDismiss: () => void;
  inputRef: RefObject<HTMLInputElement | null>;
  mobile: boolean;
}) {
  const { t } = useLingui();
  const [input, setInput] = useState("");
  const typed = input.trim().slice(0, Q_MAX);
  const q = useDebouncedValue(typed);
  const people = useListPeople(
    {
      limit: SUGGESTION_LIMIT,
      ...reviewerCandidates(divisionId),
      ...(q ? { q } : {}),
    },
    { query: { placeholderData: keepPreviousData, select: (page) => page.items } },
  );
  const divisions = useDivisionLookup();
  const openTasksOf = useOpenTaskCount(showOpenTasks ? divisionId : undefined);
  const searching = typed !== "";
  const settling = typed !== q || people.isPlaceholderData;
  const pinned = severalMode ? (several?.value ?? []) : value ? [value] : [];
  const pending = !people.isError && (people.isPending || divisions.isPending);
  const known = listedPeople({
    pinned,
    found: pending ? [] : (people.data ?? []),
    hidden: severalMode ? (several?.hidden ?? noIds) : hidden,
    searching,
  });
  const listed = settling ? known.filter((p) => matchesTyped(p.name, typed)) : known;
  const loading = pending || (settling && !people.isError && listed.length === 0);
  const top: Option = { id: TOP_ID, name: topOption, person: null };
  const hasTop = !severalMode || several?.topOption === true;
  const options = [...(hasTop && !searching ? [top] : []), ...listed.map(toOption)];
  const counted = several?.counted ?? 0;
  const max = several?.max ?? 0;
  const atMax = severalMode && draft.length + counted >= max;
  const chosen = severalMode ? draft : value ? [value] : [];
  const selected = chosen.length > 0 ? chosen.map(toOption) : hasTop ? [top] : [];

  const choose = (option: Option | undefined) => {
    if (!option) return;
    if (!option.person) return onChoose(null);
    if (severalMode) return onDraftChange(togglePerson(draft, option.person, max - counted));
    onChoose(option.person);
  };

  return (
    <div
      data-base-ui-swipe-ignore=""
      className="flex min-h-0 flex-1 flex-col gap-2"
      data-people-list={severalMode ? "several" : "one"}
    >
      <Combobox<Option, boolean>
        key={String(severalMode)}
        inline
        open
        multiple={severalMode}
        filter={null}
        items={options}
        value={severalMode ? selected : (selected[0] ?? null)}
        onValueChange={(next) => choose(changedOption(selected, next))}
        onOpenChange={(next) => {
          if (!next) onDismiss();
        }}
        inputValue={input}
        onInputValueChange={(next, details) => {
          if (typedReasons.includes(details.reason)) setInput(next);
        }}
        itemToStringLabel={(o) => o.name}
        itemToStringValue={(o) => o.id}
        isItemEqualToValue={(a, b) => a.id === b.id}
      >
        <ComboboxInput
          ref={inputRef}
          aria-label={title}
          placeholder={t`Search by name`}
          maxLength={Q_MAX}
          autoComplete="off"
          enterKeyHint="search"
          showTrigger={false}
          className="w-full shrink-0"
        />
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <ComboboxList
            aria-busy={people.isFetching || undefined}
            className="max-h-none overflow-visible p-0"
          >
            {options.map((option) => (
              <ComboboxItem
                key={option.id}
                value={option}
                disabled={atMax && option.person !== null && !hasPerson(draft, option.person.id)}
                className={mobile ? "min-h-11 pointer-coarse:min-h-11" : undefined}
                data-people-option={option.id || "top"}
              >
                {option.person ? (
                  <PersonOption
                    person={option.person}
                    lookup={divisions.data}
                    openTasks={openTasksOf(option.person.id)}
                  />
                ) : (
                  <>
                    <PersonInitials name={null} />
                    <OptionLabel label={option.name} />
                  </>
                )}
              </ComboboxItem>
            ))}
          </ComboboxList>
          <ListPopupStatus
            loading={loading}
            error={people.error}
            onRetry={() => void people.refetch()}
            emptyText={
              listed.length > 0
                ? null
                : searching
                  ? t`No people match “${typed}”`
                  : t`No people found`
            }
          />
        </div>
      </Combobox>
      {several && !severalMode ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="w-full shrink-0 justify-start pointer-coarse:h-11"
          onClick={() => {
            setInput("");
            onSeveral();
          }}
          data-people-several=""
        >
          <UsersIcon aria-hidden="true" data-icon="inline-start" />
          {several.label}
        </Button>
      ) : null}
      {severalMode && mobile ? (
        <Button type="button" className="shrink-0" onClick={onDismiss}>
          {t`Done`}
        </Button>
      ) : null}
    </div>
  );
}

export default function PeopleListPopup(props: PeopleListPopupProps) {
  const { open, onOpenChange, onPick, triggerRef, ...body } = props;
  const { several } = body;
  const mobile = useIsMobile();
  const inputRef = useRef<HTMLInputElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [severalMode, setSeveralMode] = useState(several?.startOpen === true);
  const [draft, setDraft] = useState<readonly UserSummary[]>(several?.value ?? []);

  const wasSeveral = useRef(severalMode);
  useEffect(() => {
    if (severalMode === wasSeveral.current) return;
    wasSeveral.current = severalMode;
    if (mobile) contentRef.current?.closest<HTMLElement>("[role=dialog]")?.focus();
    else inputRef.current?.focus();
  }, [severalMode, mobile]);

  const dismiss = () => {
    if (!open) return;
    if (severalMode && several && !samePeople(draft, several.value)) {
      several.onSave([...draft]);
    }
    onOpenChange(false);
  };
  const choose = (person: UserSummary | null) => {
    if (!open) return;
    onPick(person);
    onOpenChange(false);
  };

  const title = severalMode && several ? several.title : body.title;
  const count = severalMode && several ? draft.length + (several.counted ?? 0) : null;
  const max = several?.max;
  const counter =
    count === null ? null : (
      <span className="shrink-0 font-numeric text-xs text-muted-foreground tabular-nums">
        {`${count} / ${max}`}
      </span>
    );

  return (
    <ListPopup
      open={open}
      onDismiss={dismiss}
      title={title}
      counter={counter}
      triggerRef={triggerRef}
      inputRef={inputRef}
      contentRef={contentRef}
    >
      <PeopleListBody
        {...body}
        title={title}
        severalMode={severalMode}
        onSeveral={() => setSeveralMode(true)}
        draft={draft}
        onDraftChange={setDraft}
        onChoose={choose}
        onDismiss={dismiss}
        inputRef={inputRef}
        mobile={mobile}
      />
    </ListPopup>
  );
}
