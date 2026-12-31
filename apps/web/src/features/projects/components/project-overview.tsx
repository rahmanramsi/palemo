import { useLingui } from "@lingui/react/macro";
import { XCircleIcon } from "lucide-react";
import { useLayoutEffect, useState } from "react";

import type { ProjectDetail } from "@/api/generated/model/projectDetail";
import { ClampedText } from "@/shared/display/clamped-text";
import { PAGE_HEADING_ID } from "@/shared/components/page-heading-id";
import { PersonTime } from "@/shared/display/person-time";
import { LazySafeMarkdown } from "@/shared/lib/lazy-safe-markdown";

const DESCRIPTION_LINES = 3;

export function ProjectFullName({ name }: { name: string }) {
  const [cut, setCut] = useState(false);
  useLayoutEffect(() => {
    const heading = document.getElementById(PAGE_HEADING_ID);
    if (!heading) return;
    const measure = () => setCut(heading.scrollWidth > heading.clientWidth + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(heading);
    return () => observer.disconnect();
  }, [name]);
  if (!cut) return null;
  return (
    <p
      aria-hidden="true"
      dir="auto"
      data-slot="project-full-name"
      className="max-w-[65ch] text-lg/6 font-semibold [overflow-wrap:anywhere]"
    >
      {name}
    </p>
  );
}

export function ProjectDescription({ project }: { project: ProjectDetail }) {
  const { t } = useLingui();
  if (!project.description) return null;
  return (
    <section aria-label={t`Description`}>
      <ClampedText lines={3} className="text-sm">
        <LazySafeMarkdown
          className="text-sm/5 md:text-sm/5 [&_li+li]:mt-1 [&_ol]:block [&_:is(p,li:not(:has(>:is(p,ul,ol))))]:whitespace-pre-line [&_:is(p,li:not(:has(>:is(p,ul,ol))))_br]:hidden [&_ul]:block"
          fallbackLines={DESCRIPTION_LINES}
        >
          {project.description}
        </LazySafeMarkdown>
      </ClampedText>
    </section>
  );
}

export function ProjectBanner({ project }: { project: ProjectDetail }) {
  const { t } = useLingui();
  if (project.status !== "cancelled") return null;
  return (
    <div
      data-slot="project-banner"
      className="flex items-start gap-2 rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground"
    >
      <XCircleIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <div className="grid min-w-0 flex-1 gap-1">
        <p className="flex min-w-0 flex-wrap items-center gap-x-2">
          <span className="font-medium text-foreground">{t`Cancelled`}</span>
          <PersonTime name={project.status_changed_by?.name} at={project.status_changed_at} />
        </p>
        {project.status_reason ? (
          <ClampedText lines={3} className="text-sm">
            {project.status_reason}
          </ClampedText>
        ) : null}
      </div>
    </div>
  );
}
