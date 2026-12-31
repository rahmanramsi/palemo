import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

import type { ImportIssueCode } from "@/api/generated/model/importIssueCode";

type IssueText = { label: MessageDescriptor; help?: MessageDescriptor };

export const importIssueTexts: Record<ImportIssueCode, (detail: string) => IssueText> = {
  sheet_missing: (sheet) => ({ label: msg`Sheet not found: ${sheet}` }),
  sheets_missing: () => ({
    label: msg`No sheet “Visi Misi Objective”, “KPI Detail” or “KPI Utama”`,
  }),
  header_missing: () => ({ label: msg`No header row with “Objective” and “KPI”` }),
  months_header_missing: () => ({ label: msg`No header row with “Jan” to “Des”` }),
  sheet_too_many_rows: (limit) => ({ label: msg`More than ${limit} rows in the sheet` }),
  file_too_many_records: (limit) => ({ label: msg`More than ${limit} records in the file` }),
  too_many_activities: (limit) => ({ label: msg`More than ${limit} tasks in one KPI or project` }),

  vision_too_long: (limit) => ({ label: msg`Vision exceeds ${limit} characters` }),
  mission_too_long: (limit) => ({ label: msg`Mission exceeds ${limit} characters` }),
  objective_name_too_long: (limit) => ({ label: msg`Objective exceeds ${limit} characters` }),
  objective_statement_too_long: (limit) => ({
    label: msg`Objective statement exceeds ${limit} characters`,
  }),
  project_name_too_long: (limit) => ({ label: msg`Project name exceeds ${limit} characters` }),
  project_description_too_long: (limit) => ({
    label: msg`Project description exceeds ${limit} characters`,
  }),
  kpi_name_too_long: (limit) => ({ label: msg`KPI name exceeds ${limit} characters` }),
  task_too_long: (limit) => ({ label: msg`Task exceeds ${limit} characters` }),
  unit_too_long: (limit) => ({ label: msg`Unit exceeds ${limit} characters` }),
  definition_too_long: (limit) => ({ label: msg`Definition exceeds ${limit} characters` }),

  mission_empty: () => ({ label: msg`Mission is empty` }),
  objective_empty: () => ({ label: msg`Objective is empty` }),
  kpi_empty: () => ({ label: msg`KPI is empty` }),
  mission_missing: () => ({ label: msg`No mission in the file or the division` }),

  mission_number_duplicate: (number) => ({ label: msg`Duplicate mission number: ${number}` }),
  objective_duplicate: () => ({ label: msg`Duplicate objective` }),
  project_duplicate: () => ({ label: msg`Duplicate project` }),
  kpi_duplicate: () => ({ label: msg`Duplicate KPI in this objective` }),
  kpi_row_duplicate: (row) => ({ label: msg`Same KPI as row ${row}` }),

  mission_limit_reached: (limit) => ({ label: msg`More than ${limit} active missions` }),
  kpi_limit_reached: (limit) => ({ label: msg`More than ${limit} KPIs in this objective` }),
  monitoring_objective_missing: (number) => ({
    label: msg`KPI isn’t in “KPI Detail” and the file has no objective number ${number}`,
  }),
  period_not_started: (period) => ({ label: msg`Period hasn’t started: ${period}` }),
  baseline_not_percent: (number) => ({ label: msg`Starting value outside 0–100: ${number}` }),
  target_not_percent: (number) => ({ label: msg`Target outside 0–100: ${number}` }),

  unknown_mission: (mission) => ({ label: msg`Mission not found: ${mission}` }),
  unknown_objective: (objective) => ({ label: msg`Objective not found: ${objective}` }),
  unknown_kpi: (row) => ({ label: msg`This KPI has an error in sheet “KPI Detail”, row ${row}` }),

  invalid_number: (text) => ({ label: msg`Not a number: ${text}` }),
  number_too_large: (text) => ({ label: msg`Number too large: ${text}` }),
  weight_invalid: (text) => ({ label: msg`Bobot isn’t a whole number from 1 to 100: ${text}` }),
  direction_invalid: (text) => ({ label: msg`Arah isn’t “Min” or “Maks”: ${text}` }),
  frequency_invalid: (text) => ({
    label: msg`Frekuensi isn’t “Bulanan”, “Kuartal” or “Tahunan”: ${text}`,
  }),
  aggregation_invalid: (text) => ({
    label: msg`Agregasi isn’t “Total”, “Rata-rata” or “Terakhir”: ${text}`,
  }),
  tracking_only_invalid: (text) => ({
    label: msg`“Hanya dipantau” isn’t “Ya” or “Tidak”: ${text}`,
  }),
  source_invalid: (text) => ({
    label: msg`Sumber aktual isn’t “Realisasi”, “Task selesai” or “Task selesai (%)”: ${text}`,
  }),
  value_outside_period_start: (month) => ({
    label: msg`${month} isn’t the first month of a KPI period`,
  }),
  source_conflicts_with_values: () => ({
    label: msg`Sheet “KPI Utama” has monthly values, but Sumber aktual isn’t “Realisasi”`,
  }),

  kpi_frequency_locked: () => ({ label: msg`Frequency locked · Actuals already recorded` }),
  target_equals_baseline: (baseline) => ({
    label: msg`Target equals the starting value: ${baseline}`,
  }),
  target_below_baseline: (baseline) => ({
    label: msg`Arah Min, but the target is below the starting value: ${baseline}`,
  }),
  target_above_baseline: (baseline) => ({
    label: msg`Arah Maks, but the target is above the starting value: ${baseline}`,
  }),
  maximum_without_baseline: () => ({ label: msg`Arah Maks without a starting value` }),
  sum_baseline_not_zero: () => ({ label: msg`Starting value of a Total KPI isn’t 0` }),
  weights_not_100: (total) => ({ label: msg`Bobot total in this objective is ${total}, not 100` }),
  kpi_rule_broken: () => ({ label: msg`Invalid KPI data` }),

  kpi_matched_by_words: (name) => ({
    label: msg`Matched by similar name: ${name}`,
    help: msg`Column “No KPI Detail” is empty or doesn’t match`,
  }),
  kpi_matched_by_code: (name) => ({ label: msg`Matched by code: ${name}` }),
  objective_matched_by_code: (objective) => ({
    label: msg`Objective matched by code: ${objective}`,
  }),
  mission_defaulted: (mission) => ({
    label: msg`Mission used: ${mission}`,
    help: msg`No mission named for this objective in the file`,
  }),
  actual_not_imported: (actual) => ({
    label: msg`Actual not imported: ${actual}`,
    help: msg`Actuals come from the months in sheet “KPI Utama” or are recorded per period in Palemo`,
  }),
  actual_differs_from_months: (actual) => ({
    label: msg`Actual not used: ${actual}`,
    help: msg`Values differ · Used: “KPI Utama”`,
  }),
  weights_ignored: () => ({
    label: msg`Bobot ignored`,
    help: msg`Applies only when every scored KPI in the objective has a Bobot and the total is 100`,
  }),
  percent_scaled: (percent) => ({ label: msg`Read as ${percent}%` }),
  frequency_as_monthly: (frequency) => ({ label: msg`Read as monthly: ${frequency}` }),
  baseline_in_definition: (baseline) => ({
    label: msg`Starting value moved to definition: ${baseline}`,
    help: msg`A Total KPI starts every year at 0`,
  }),
  target_in_definition: (maximum) => ({
    label: msg`Maximum moved to definition: ${maximum}`,
    help: msg`No starting value`,
  }),
  definition_shortened: () => ({ label: msg`Definition shortened` }),
  unit_from_percent: (unit) => ({ label: msg`Unit is %, not ${unit}` }),

  sheet_ignored: (sheet) => ({
    label: msg`Sheet not imported: ${sheet}`,
    help: msg`The file has a sheet “KPI Detail”`,
  }),
  section_ignored: (section) => ({
    label: msg`Section not imported: ${section}`,
    help: msg`No “KPI Detail” sheet with this name`,
  }),
  project_not_allowed: () => ({ label: msg`No permission to create projects` }),
  project_closed: () => ({ label: msg`Project is already closed` }),
  pic_not_imported: (pic) => ({ label: msg`PIC not imported: ${pic}` }),
  pic_not_found: (pic) => ({
    label: msg`PIC not found: ${pic}`,
    help: msg`Email or name of an active division member`,
  }),
  pic_ambiguous: (pic) => ({ label: msg`Several members with this name: ${pic}` }),
  pic_too_many: (limit) => ({ label: msg`More than ${limit} PICs in one cell` }),
  year_mismatch: (year) => ({ label: msg`Year in file: ${year}` }),
  division_mismatch: (division) => ({ label: msg`Division in file: ${division}` }),
};

export const unknownIssueText: IssueText = { label: msg`Unknown problem in the file` };
