// The one route-form frame (IA-26, IA-28, F-r5-040): every create/edit page (project, knowledge,
// KPI) keeps its single-line fields in one column of the same maximum width, so a form never
// stretches a title or a select across the screen. Only content that needs room may be wider: a
// long-text editor with a side-by-side preview (Knowledge body), a repeated-row plan (template
// tasks), or a preview column beside the form (template preview on a new project).

/** Max width of the column of single-line fields on a form page. */
export const FORM_COLUMN_MAX_W = "max-w-2xl";

/** The form column: fields one under the other, the shared width and gap. */
export const formColumnClass = `grid w-full ${FORM_COLUMN_MAX_W} content-start gap-6`;
