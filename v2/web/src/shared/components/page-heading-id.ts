/**
 * id of the page <h1>; the app shell focuses it after client-side navigation (UX §5.2). Its own
 * module so the shell (entry chunk) can import it without pulling PageHeader into the entry.
 */
export const PAGE_HEADING_ID = "page-heading";
