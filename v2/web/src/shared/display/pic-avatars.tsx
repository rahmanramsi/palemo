import { Trans, useLingui } from "@lingui/react/macro";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { NameList } from "@/shared/display/name-list";
import { initialsOf } from "@/shared/lib/initials";
import { cn } from "@/shared/lib/utils";

export type PicPerson = { id: string; name: string; is_primary?: boolean };

const MAX_SHOWN = 3;

export function orderedPics<T extends PicPerson>(people: readonly T[]): T[] {
  return [...people].sort((a, b) => Number(b.is_primary === true) - Number(a.is_primary === true));
}

export function PicAvatars({
  people,
  className,
  withName = false,
  kind = "pic",
}: {
  people: readonly PicPerson[];
  className?: string;
  withName?: boolean;
  kind?: "pic" | "reviewer";
}) {
  const { t } = useLingui();
  if (people.length === 0) return null;
  const ordered = orderedPics(people);
  const shown = ordered.slice(0, MAX_SHOWN);
  const extra = ordered.length - shown.length;
  const names = <NameList names={ordered.map((p) => p.name)} />;
  const primary = ordered[0];
  return (
    <Tooltip>
      <TooltipTrigger
        render={<span />}
        className={cn(
          "inline-flex max-w-full min-w-0 items-center gap-1.5 align-middle",
          className,
        )}
        data-pic-avatars=""
      >
        <span aria-hidden="true" className="flex shrink-0 -space-x-1.5">
          {shown.map((p) => (
            <span
              key={p.id}
              className="grid size-6 place-items-center rounded-full bg-accent font-heading text-[0.625rem] font-bold text-accent-foreground ring-2 ring-background"
            >
              {initialsOf(p.name)}
            </span>
          ))}
          {extra > 0 ? (
            <span className="grid size-6 place-items-center rounded-full bg-muted font-numeric text-[0.625rem] font-semibold text-muted-foreground tabular-nums ring-2 ring-background">
              +{extra}
            </span>
          ) : null}
        </span>
        {withName && primary ? (
          <span aria-hidden="true" className="min-w-0 truncate">
            {primary.name}
          </span>
        ) : null}
        <span className="sr-only">
          {kind === "reviewer" ? <Trans>Reviewer: {names}</Trans> : <Trans>PIC: {names}</Trans>}
        </span>
      </TooltipTrigger>
      <TooltipContent className="grid gap-0.5 text-start">
        {ordered.map((p) => (
          <span key={p.id}>
            <bdi>{p.name}</bdi>
            {p.is_primary && ordered.length > 1 ? (
              <span className="text-background/70"> · {t`Primary PIC`}</span>
            ) : null}
          </span>
        ))}
      </TooltipContent>
    </Tooltip>
  );
}

export function PicCell({
  people,
  className,
}: {
  people: readonly PicPerson[];
  className?: string;
}) {
  const { t } = useLingui();
  if (people.length === 0) return <span className="text-muted-foreground">{t`No PIC`}</span>;
  return <PicAvatars people={people} withName className={cn("max-w-full", className)} />;
}
