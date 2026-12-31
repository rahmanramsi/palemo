import { useLingui } from "@lingui/react/macro";
import { useQueries } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { XIcon } from "lucide-react";
import { useState } from "react";

import { useSession } from "@/app/session";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button, buttonVariants } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { PersonDivision } from "@/features/people/components/person-division";
import { parsePersonRef, type PersonRef } from "@/features/people/person-ref";
import { EmptyState } from "@/shared/async/empty-state";
import { initialsOf } from "@/shared/lib/initials";
import { ReaderBody, ReaderError, ReaderTitle } from "@/shared/list-reader/reader-parts";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { divisionMembersOptions } from "@/shared/lookups/division-members";
import { divisionNames, useDivisionLookup } from "@/shared/lookups/divisions";

function usePerson({ id, divisionId }: PersonRef) {
  const { me } = useSession();
  const activeId = me?.active_division_id;
  const lookup = useDivisionLookup();
  const [first] = useQueries({ queries: [divisionMembersOptions(divisionId)] });
  const person = first.data?.members.find((member) => member.id === id);
  const shared = person?.division_ids ?? [];
  const divisionIds = shared.toSorted(
    (a, b) =>
      Number(b === divisionId) - Number(a === divisionId) ||
      Number(b === activeId) - Number(a === activeId),
  );
  const lists = useQueries({ queries: divisionIds.map(divisionMembersOptions) });
  return {
    person,
    error: first.data ? null : first.error,
    retry: () => void first.refetch(),
    isPending: first.isPending,
    names: divisionNames(lookup.data, divisionIds),
    divisions: divisionIds.map((division, index) => ({
      id: division,
      name: lookup.data?.byId.get(division)?.name,
      showsMedian: lookup.data?.byId.get(division)?.permissions?.can_view_dashboard === true,
      members: lists[index]?.data?.members,
      membersPending: lists[index]?.isPending === true,
    })),
  };
}

export function PersonContent({ target }: { target: PersonRef }) {
  const { t } = useLingui();
  const { person, error, retry, isPending, names, divisions } = usePerson(target);
  if (isPending)
    return (
      <ReaderBody>
        <div aria-hidden="true" className="grid gap-5">
          <SkeletonBlock className="h-12 w-3/4 rounded-md" />
          <SkeletonBlock className="h-16 rounded-lg" />
          <SkeletonBlock className="h-40 rounded-lg" />
        </div>
        <LoadingStatus />
      </ReaderBody>
    );
  if (error)
    return (
      <ReaderError
        error={error}
        errorTitle={t`People couldn’t be loaded`}
        unavailableTitle={t`Person not available`}
        onRetry={retry}
      />
    );
  if (!person)
    return (
      <ReaderBody>
        <EmptyState title={t`Person not available`} />
      </ReaderBody>
    );
  return (
    <ReaderBody className="grid grid-cols-1 gap-6">
      <div className="flex min-w-0 items-start gap-3">
        <Avatar aria-hidden="true">
          <AvatarFallback className="text-xs font-semibold text-foreground">
            {initialsOf(person.name)}
          </AvatarFallback>
        </Avatar>
        <div className="grid min-w-0 gap-0.5">
          <ReaderTitle dir="auto">{person.name}</ReaderTitle>
          <p className="min-h-5 text-sm [overflow-wrap:anywhere] text-muted-foreground">
            {names.join(", ")}
          </p>
        </div>
      </div>
      {divisions.map((division) => (
        <PersonDivision
          key={division.id}
          personId={person.id}
          divisionId={division.id}
          divisionName={divisions.length > 1 ? division.name : undefined}
          members={division.members}
          membersPending={division.membersPending}
          showsMedian={division.showsMedian}
        />
      ))}
    </ReaderBody>
  );
}

export function PersonSheet({
  value,
  open,
  onClose,
}: {
  value: string | undefined;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const { me } = useSession();
  const [shown, setShown] = useState(value);
  if (value && value !== shown) setShown(value);
  const target = parsePersonRef(shown);
  const showsScore =
    target !== null && (target.id === me?.user.id || me?.permissions.view_dashboard === true);
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <SheetContent
        side="right"
        showCloseButton={false}
        className="@container/reader w-full gap-0 bg-card pt-[env(safe-area-inset-top,0px)] data-[side=right]:w-full data-[side=right]:md:w-[max(50%,34rem)] data-[side=right]:sm:max-w-[60rem]"
      >
        <SheetTitle className="sr-only">{t`Person`}</SheetTitle>
        <div className="flex h-14 flex-none items-center justify-end gap-1 pe-4 max-md:pe-1.5">
          {showsScore ? (
            <Link
              to="/scores/$userId"
              params={{ userId: target.id }}
              className={buttonVariants({ variant: "ghost", className: "text-muted-foreground" })}
            >
              {t`Final score`}
            </Link>
          ) : null}
          <SheetClose
            render={
              <Button
                variant="ghost"
                size="icon"
                className="text-muted-foreground"
                aria-label={t`Close`}
              />
            }
          >
            <XIcon aria-hidden="true" />
          </SheetClose>
        </div>
        {target ? (
          <PersonContent key={shown} target={target} />
        ) : (
          <ReaderBody>
            <EmptyState title={t`Person not available`} />
          </ReaderBody>
        )}
      </SheetContent>
    </Sheet>
  );
}

export default PersonSheet;
