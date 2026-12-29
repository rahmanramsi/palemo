import { useLingui } from "@lingui/react/macro";

import type { KnowledgeReading as KnowledgeReadingData } from "@/api/generated/model/knowledgeReading";
import { Button } from "@/components/ui/button";
import { KnowledgeReading } from "@/features/knowledge/components/knowledge-reading";

export default function ReadingFallback({
  reading,
  onDownload,
}: {
  reading: KnowledgeReadingData;
  onDownload: () => void;
}) {
  const { t } = useLingui();
  return (
    <div className="h-full overflow-y-auto" data-slot="reading-fallback">
      <article className="mx-auto grid max-w-[72ch] min-w-0 content-start gap-3 p-4">
        <KnowledgeReading blocks={reading.blocks} />
        {reading.truncated ? (
          <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
            {t`Preview shortened`}
            <Button type="button" variant="link" className="h-auto p-0" onClick={onDownload}>
              {t`Download DOCX`}
            </Button>
          </p>
        ) : null}
      </article>
    </div>
  );
}
