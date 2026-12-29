import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { BookOpenIcon, LinkIcon, Trash2Icon, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { KpiEvidence } from "@/api/generated/model/kpiEvidence";
import { Button } from "@/components/ui/button";
import { evidenceFileUrl } from "@/features/objectives/evidence";
import { safeExternalUrl } from "@/shared/lib/safe-url";
import { StoredFileRow } from "@/shared/uploads/stored-file-row";

export function EvidenceLinkRow({
  icon: Icon,
  name,
  children,
  onDelete,
  status,
}: {
  icon: LucideIcon;
  name: string;
  children: ReactNode;
  onDelete?: (() => void) | undefined;
  status?: ReactNode;
}) {
  const { t } = useLingui();
  return (
    <div className="flex min-w-0 items-center gap-3 py-2">
      <span className="grid size-10 shrink-0 place-items-center rounded-lg border bg-muted text-muted-foreground">
        <Icon aria-hidden="true" className="size-5" />
      </span>
      <div className="grid min-w-0 flex-1 gap-0.5 text-sm">
        {children}
        {status}
      </div>
      {onDelete ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="shrink-0 text-muted-foreground pointer-coarse:size-11"
          aria-label={t`Remove ${name}`}
          onClick={onDelete}
        >
          <Trash2Icon aria-hidden="true" />
        </Button>
      ) : null}
    </div>
  );
}

export function ExternalEvidenceLink({ url, title }: { url: string; title: string | null }) {
  const href = safeExternalUrl(url);
  const text = title || url;
  if (!href) {
    return (
      <span className="truncate" title={url}>
        {text}
      </span>
    );
  }
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={url}
      className="truncate font-medium text-tone-text underline-offset-4 hover:underline"
    >
      {text}
    </a>
  );
}

export function KnowledgeEvidenceLink({
  id,
  title,
  readable,
}: {
  id: string;
  title: string | null;
  readable: boolean;
}) {
  const { t } = useLingui();
  if (!readable || !title) {
    return <span className="truncate text-muted-foreground">{t`Not accessible`}</span>;
  }
  return (
    <Link
      to="/knowledge/$id"
      params={{ id }}
      title={title}
      className="truncate font-medium text-tone-text underline-offset-4 hover:underline"
    >
      {title}
    </Link>
  );
}

export function EvidenceItem({
  kpiId,
  evidence,
  onDelete,
}: {
  kpiId: string;
  evidence: KpiEvidence;
  onDelete?: ((evidence: KpiEvidence) => void) | undefined;
}) {
  const { t } = useLingui();
  const remove = evidence.can_delete && onDelete ? () => onDelete(evidence) : undefined;
  if (evidence.kind === "file" && evidence.file) {
    const fileName = evidence.file.name;
    return (
      <StoredFileRow
        file={evidence.file}
        fileUrl={evidenceFileUrl(kpiId, evidence.checkin_id, evidence.id)}
        onDelete={remove}
        deleteLabel={t`Remove ${fileName}`}
      />
    );
  }
  if (evidence.kind === "url" && evidence.url) {
    return (
      <EvidenceLinkRow icon={LinkIcon} name={evidence.title || evidence.url} onDelete={remove}>
        <ExternalEvidenceLink url={evidence.url} title={evidence.title} />
      </EvidenceLinkRow>
    );
  }
  if (evidence.kind === "knowledge" && evidence.knowledge) {
    const knowledge = evidence.knowledge;
    return (
      <EvidenceLinkRow icon={BookOpenIcon} name={knowledge.title ?? t`Knowledge`} onDelete={remove}>
        <KnowledgeEvidenceLink
          id={knowledge.id}
          title={knowledge.title}
          readable={knowledge.readable}
        />
      </EvidenceLinkRow>
    );
  }
  return null;
}
