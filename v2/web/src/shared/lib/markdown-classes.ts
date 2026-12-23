import { cn } from "@/shared/lib/utils";

const heading = "font-heading text-foreground text-pretty";
const headings = [
  cn(heading, "mt-8 mb-3 text-xl font-bold tracking-[-0.01em]"),
  cn(heading, "mt-6 mb-2 text-lg font-semibold"),
  cn(heading, "mt-5 mb-2 text-base font-semibold"),
  cn(heading, "mt-4 mb-2 text-sm font-semibold"),
] as const;

export function headingTag(level: number, offset: number): "h1" | "h2" | "h3" | "h4" | "h5" | "h6" {
  return `h${Math.min(6, level + offset)}` as "h2";
}

export function headingClass(level: number, offset: number): string {
  const shifted = Math.min(6, level + offset);
  return headings[Math.min(headings.length - 1, Math.max(0, shifted - 2))] ?? headings[0];
}

export const markdownClass = {
  root: "max-w-[65ch] text-sm/6 [overflow-wrap:anywhere] text-foreground md:text-base/7 [&>:first-child]:mt-0 [&>:last-child]:mb-0",
  link: "font-medium text-primary underline underline-offset-4 hover:no-underline",
  paragraph: "my-3",
  bulletList: "my-3 grid list-disc gap-1 ps-6",
  taskList: "list-none ps-1",
  orderedList: "my-3 grid list-decimal gap-1 ps-6 marker:font-numeric",
  listItem: "ps-1",
  taskItem: "relative ps-7",
  checkbox: "absolute start-1 mt-[calc((1lh-1rem)/2)] size-4 accent-primary",
  blockquote: "my-4 border-s-4 ps-4 text-muted-foreground",
  callout:
    "group/callout my-4 rounded-lg bg-info-bg px-4 py-3 data-[callout=caution]:bg-status-late-bg data-[callout=tip]:bg-status-on-track-bg data-[callout=warning]:bg-status-at-risk-bg",
  calloutLabel:
    "flex w-fit items-center gap-2 text-sm font-semibold text-info group-data-[callout=caution]/callout:text-status-late group-data-[callout=tip]/callout:text-status-on-track group-data-[callout=warning]/callout:text-status-at-risk",
  calloutBody: "mt-1 [&>:first-child]:mt-0 [&>:last-child]:mb-0",
  toggle: "group/toggle my-3",
  toggleSummary:
    "flex w-full cursor-pointer list-none items-start gap-1 rounded-sm font-medium [&::-webkit-details-marker]:hidden",
  toggleContent: "flow-root ps-5",
  toggleIcon:
    "mt-[calc((1lh-1rem)/2)] size-4 shrink-0 text-muted-foreground transition-transform group-open/toggle:rotate-90 motion-reduce:transition-none",
  rule: "my-6",
  codeBlock:
    "my-4 max-w-full overflow-x-auto rounded-lg bg-muted p-4 font-mono text-[0.8125rem]/6 [&>code]:bg-transparent [&>code]:p-0",
  code: "rounded bg-muted px-1.5 py-0.5 font-mono text-[0.875em]",
} as const;
