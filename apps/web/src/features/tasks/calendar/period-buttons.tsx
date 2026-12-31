import { useLingui } from "@lingui/react/macro";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";

import { Button } from "@/components/ui/button";

export function PeriodButtons({
  previous,
  next,
  onTurn,
  onToday,
}: {
  previous: string;
  next: string;
  onTurn: (by: 1 | -1) => void;
  onToday: () => void;
}) {
  const { t } = useLingui();
  return (
    <div className="flex shrink-0 items-center gap-1">
      <Button
        type="button"
        variant="outline"
        size="icon"
        data-turn={-1}
        aria-label={previous}
        onClick={() => onTurn(-1)}
      >
        <ChevronLeftIcon aria-hidden="true" />
      </Button>
      <Button type="button" variant="outline" onClick={onToday}>
        {t`Today`}
      </Button>
      <Button
        type="button"
        variant="outline"
        size="icon"
        data-turn={1}
        aria-label={next}
        onClick={() => onTurn(1)}
      >
        <ChevronRightIcon aria-hidden="true" />
      </Button>
    </div>
  );
}
