import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";

import type { ImportIssue } from "@/api/generated/model/importIssue";
import type { ImportIssueCode } from "@/api/generated/model/importIssueCode";
import { importIssueTexts, unknownIssueText } from "@/features/objective-import/issue-texts";
import { HelpPopover } from "@/shared/display/help-popover";
import { useFormat } from "@/shared/lib/format";

const DECIMAL_WITH_OPTIONAL_PERCENT = /^(-?\d+(?:\.\d+)?)(%?)$/u;
const NO_DETAIL = "–";

const codesWithTextFromFile: ReadonlySet<ImportIssueCode> = new Set<ImportIssueCode>([
  "year_mismatch",
  "unknown_mission",
  "unknown_objective",
  "invalid_number",
  "number_too_large",
  "weight_invalid",
  "direction_invalid",
  "frequency_invalid",
  "aggregation_invalid",
  "tracking_only_invalid",
  "source_invalid",
  "pic_not_found",
  "pic_ambiguous",
  "pic_not_imported",
  "sheet_ignored",
  "section_ignored",
  "unit_from_percent",
]);

function useIssueDetail(issue: ImportIssue): string {
  const format = useFormat();
  const value = issue.value ?? NO_DETAIL;
  if (codesWithTextFromFile.has(issue.code)) return value;
  const [, number, percent] = DECIMAL_WITH_OPTIONAL_PERCENT.exec(value) ?? [];
  return number === undefined ? value : format.number(Number(number)) + (percent ?? "");
}

export function IssueText({ issue }: { issue: ImportIssue }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const detail = useIssueDetail(issue);
  const text = importIssueTexts[issue.code]?.(detail) ?? unknownIssueText;
  const label = i18n._(text.label);
  if (!text.help) return <span>{label}</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <span>{label}</span>
      <HelpPopover label={t`About this warning`}>{i18n._(text.help)}</HelpPopover>
    </span>
  );
}
