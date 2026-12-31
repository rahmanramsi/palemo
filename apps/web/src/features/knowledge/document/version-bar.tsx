import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";

import type { KnowledgeDocumentVersion } from "@/api/generated/model/knowledgeDocumentVersion";
import { Button, buttonVariants } from "@/components/ui/button";
import { SkeletonText } from "@/shared/async/skeletons";
import { PersonTime } from "@/shared/display/person-time";

export function VersionBar({
  id,
  version,
  current,
  onRestore,
}: {
  id: string;
  version: KnowledgeDocumentVersion | undefined;
  current: boolean;
  onRestore: (() => void) | undefined;
}) {
  const { t } = useLingui();
  const number = version?.number;
  const name = version?.name;
  return (
    <div
      data-slot="version-bar"
      className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b bg-card px-4 py-2"
    >
      <div className="min-w-0 flex-1 basis-52">
        <p className="truncate font-medium" title={name ?? undefined}>
          {number === undefined
            ? t`Older version`
            : name
              ? t`Version ${number} · ${name}`
              : t`Version ${number}`}
        </p>
        <div className="text-[0.8125rem] text-muted-foreground">
          {version ? (
            <PersonTime name={version.created_by.name} at={version.created_at} />
          ) : (
            <SkeletonText width="9rem" />
          )}
        </div>
      </div>
      <div className="flex flex-wrap gap-2 max-md:w-full max-md:*:flex-1">
        <Link
          to="/knowledge/$id"
          params={{ id }}
          search={{}}
          replace
          className={buttonVariants({ variant: "outline", className: "pointer-coarse:h-11" })}
        >
          {t`Back to current version`}
        </Link>
        {onRestore && number !== undefined && !current ? (
          <Button type="button" className="pointer-coarse:h-11" onClick={onRestore}>
            {t`Restore version ${number}`}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
