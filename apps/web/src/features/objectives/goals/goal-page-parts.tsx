import { useLingui } from "@lingui/react/macro";

import { useActiveDivisionId } from "@/app/active-division";
import { useObjectiveAccess } from "@/features/objectives/access";
import { currentYear } from "@/features/objectives/year";
import type { DetailCrumb } from "@/shared/detail/crumb";
import { ClampedText } from "@/shared/display/clamped-text";
import { ReaderTitle } from "@/shared/list-reader/reader-parts";
import { useIsMobile } from "@/shared/overlays/use-media-query";

const BAR_TITLE_MAX = 60;
const PHONE_BAR_TITLE_MAX = 16;

export function useLongTitle(name: string): boolean {
  return name.length > (useIsMobile() ? PHONE_BAR_TITLE_MAX : BAR_TITLE_MAX);
}

export function LongTitle({ name }: { name: string }) {
  return useLongTitle(name) ? (
    <ClampedText lines={3}>
      <ReaderTitle dir="auto">{name}</ReaderTitle>
    </ClampedText>
  ) : null;
}

export function useGoalCrumb(
  record: { division_id: string; year: number } | undefined,
): DetailCrumb {
  const { t } = useLingui();
  const seesAll = useObjectiveAccess().ownDivisionIds === null;
  const activeId = useActiveDivisionId();
  const elsewhere = record && !seesAll && record.division_id !== activeId;
  return {
    label: t`Goals`,
    link: {
      to: "/division",
      search: {
        year: record && record.year !== currentYear() ? record.year : undefined,
        division: elsewhere ? record.division_id : undefined,
      },
    },
  };
}
