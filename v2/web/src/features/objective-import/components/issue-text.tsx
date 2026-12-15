import { useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";

import type { ImportIssue } from "@/api/generated/model/importIssue";
import { HelpPopover } from "@/shared/display/help-popover";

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
