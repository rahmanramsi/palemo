import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { useNow } from "@/shared/display/relative-time";
import { useFormat } from "@/shared/lib/format";
import { initialsOf } from "@/shared/lib/initials";
import { cn } from "@/shared/lib/utils";

export interface PersonTimeProps {
  name?: string | null | undefined;
  at?: string | null | undefined;
  avatar?: boolean;
  className?: string;
}

export function PersonTime({ name, at, avatar = false, className }: PersonTimeProps) {
  const format = useFormat();
  const now = useNow();
  if (!name && !at) return null;
  return (
    <span
      data-slot="person-time"
      className={cn("inline-flex max-w-full min-w-0 items-center gap-1 align-middle", className)}
    >
      {name && avatar ? (
        <Avatar size="sm" aria-hidden="true" title={name} className="me-0.5">
          <AvatarFallback className="text-[0.625rem]! font-semibold text-foreground">
            {initialsOf(name)}
          </AvatarFallback>
        </Avatar>
      ) : null}
      {name ? (
        <bdi title={avatar ? undefined : name} className={avatar ? "sr-only" : "truncate"}>
          {name}
        </bdi>
      ) : null}
      {name && at ? (
        <>
          <span className="sr-only">, </span>
          {avatar ? null : <span aria-hidden="true">·</span>}
        </>
      ) : null}
      {at ? (
        <time dateTime={at} className="shrink-0 whitespace-nowrap tabular-nums">
          {format.moment(at, new Date(now))}
        </time>
      ) : null}
    </span>
  );
}
