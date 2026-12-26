import { useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";

import type { ImportIssue } from "@/api/generated/model/importIssue";
import { HelpPopover } from "@/shared/display/help-popover";
import { useFormat } from "@/shared/lib/format";

const QUOTED_VALUE = /"([^"]*)"/u;
const PERCENT_VALUE = /(-?[\d.,]+)%\.?$/u;
const FOUR_DIGIT_YEAR = /\b(\d{4})\b/u;

function firstMatch(pattern: RegExp, text: string): string | undefined {
  return pattern.exec(text)?.[1];
}

function LabelWithHelp({ label, help }: { label: ReactNode; help: string }) {
  const { t } = useLingui();
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <span>{label}</span>
      <HelpPopover label={t`About this warning`}>{help}</HelpPopover>
    </span>
  );
}

export function IssueText({ issue }: { issue: ImportIssue }) {
  const { t } = useLingui();
  const format = useFormat();
  const message = issue.message;
  switch (issue.code) {
    case "kpi_matched_by_words": {
      const matchedName = firstMatch(QUOTED_VALUE, message);
      if (matchedName === undefined) break;
      return (
        <LabelWithHelp
          label={t`Matched by similar name: ${matchedName}`}
          help={t`For an exact match, fill in column “No KPI Detail” with the No of the KPI in sheet “KPI Detail”.`}
        />
      );
    }
    case "pic_not_found": {
      const picText = firstMatch(QUOTED_VALUE, message);
      if (picText === undefined) break;
      return (
        <LabelWithHelp
          label={t`PIC not found: ${picText}`}
          help={t`Use the email or the exact name of an active member of the division. The person in charge stays unchanged.`}
        />
      );
    }
    case "actual_not_imported": {
      if (issue.value === null) break;
      const actual = format.number(Number(issue.value));
      return (
        <LabelWithHelp
          label={t`Actual not imported: ${actual}`}
          help={t`Fill in the months of the KPI in sheet “KPI Utama”, or record the actual per period in Palemo.`}
        />
      );
    }
    case "actual_differs_from_months": {
      if (issue.value === null) break;
      const actual = format.number(Number(issue.value));
      return (
        <LabelWithHelp
          label={t`Actual not used: ${actual}`}
          help={t`The value in sheet “KPI Utama” is different and is the one imported.`}
        />
      );
    }
    case "percent_scaled": {
      const percent = firstMatch(PERCENT_VALUE, message);
      if (percent === undefined) break;
      return <span>{t`Read as ${percent}%`}</span>;
    }
    case "weights_ignored":
      return (
        <LabelWithHelp
          label={t`Bobot ignored`}
          help={t`Bobot is used only when every scored KPI of the objective has one and they total 100.`}
        />
      );
    case "year_mismatch": {
      const fileYear = firstMatch(FOUR_DIGIT_YEAR, message);
      if (fileYear === undefined) break;
      return (
        <span>
          {t`Year in file`} <span className="font-numeric tabular-nums">{fileYear}</span>
        </span>
      );
    }
    case "sheet_missing": {
      if (issue.severity !== "warning" || !issue.sheet) break;
      const sheet = issue.sheet;
      return <span>{t`Sheet not found: ${sheet}`}</span>;
    }
  }
  return <span>{message}</span>;
}
