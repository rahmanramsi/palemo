import type { LucideIcon } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { ReviewNote } from "@/features/reviews/components/review-note";
import { PersonTime } from "@/shared/display/person-time";

export function EventBanner({
  icon: Icon,
  title,
  name,
  at,
  note,
}: {
  icon: LucideIcon;
  title: string;
  name?: string | null | undefined;
  at: string;
  note?: string | null | undefined;
}) {
  return (
    <Alert role="note">
      <Icon aria-hidden="true" />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription className="grid gap-1">
        <PersonTime name={name} at={at} />
        {note ? <ReviewNote text={note} className="text-foreground" /> : null}
      </AlertDescription>
    </Alert>
  );
}
