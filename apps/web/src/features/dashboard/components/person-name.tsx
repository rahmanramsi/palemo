import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { initialsOf } from "@/shared/lib/initials";

export function PersonName({ name }: { name: string }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <Avatar size="sm" aria-hidden="true">
        <AvatarFallback className="text-[0.625rem]! font-semibold text-foreground">
          {initialsOf(name)}
        </AvatarFallback>
      </Avatar>
      <bdi className="min-w-0 [overflow-wrap:anywhere]">{name}</bdi>
    </span>
  );
}
