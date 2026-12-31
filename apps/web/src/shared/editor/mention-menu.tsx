import { useLingui } from "@lingui/react/macro";

import { PersonInitials } from "@/shared/display/person-initials";
import type { MentionPerson } from "@/shared/editor/mention-tokens";
import { optionId } from "@/shared/editor/popup-list";
import { cn } from "@/shared/lib/utils";

export function MentionMenu({
  id,
  people,
  active,
  onActive,
  onPick,
}: {
  id: string;
  people: readonly MentionPerson[];
  active: string | undefined;
  onActive: (id: string) => void;
  onPick: (person: MentionPerson) => void;
}) {
  const { t } = useLingui();
  return (
    <div
      id={id}
      role="listbox"
      aria-label={t`People`}
      data-editor-mention-menu=""
      className="max-h-64 w-60 max-w-full overflow-y-auto overscroll-contain rounded-xl bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10"
    >
      {people.map((person) => (
        <div
          key={person.id}
          id={optionId(id, person.id)}
          role="option"
          aria-selected={person.id === active}
          ref={(element) => {
            if (person.id === active) element?.scrollIntoView({ block: "nearest" });
          }}
          className={cn(
            "flex min-h-8 cursor-default items-center gap-2 rounded-md px-2 text-sm select-none pointer-coarse:min-h-11",
            person.id === active && "bg-accent text-accent-foreground",
          )}
          onPointerMove={() => {
            if (person.id !== active) onActive(person.id);
          }}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onPick(person)}
        >
          <PersonInitials name={person.name} />
          <span className="min-w-0 truncate" dir="auto">
            {person.name}
          </span>
        </div>
      ))}
    </div>
  );
}
