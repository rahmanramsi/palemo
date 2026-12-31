import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";

import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import type { RestoreTarget } from "@/features/knowledge/components/restore-version-dialog";
import { CommentsPanel } from "@/features/knowledge/document/comments/comments-panel";
import type { CommentWriting } from "@/features/knowledge/document/comments/use-comment-writing";
import type { DocumentComments } from "@/features/knowledge/document/comments/use-document-comments";
import { Outline, type OutlineState } from "@/features/knowledge/document/editor";
import { ActivityPanel } from "@/features/knowledge/document/panels/activity-panel";
import { InfoPanel } from "@/features/knowledge/document/panels/info-panel";
import { DocumentPanel, type PanelName } from "@/features/knowledge/document/panels/side-panel";
import { VersionsPanel } from "@/features/knowledge/document/panels/versions-panel";
import { downloadKnowledgeVersion } from "@/features/knowledge/versions";
import { showErrorToast } from "@/shared/async/action-error-toast";

export function DocumentPanels({
  item,
  panel,
  phone,
  versionId,
  showsCurrent,
  canReply,
  comments,
  writing,
  outline,
  onPanel,
  onClose,
  onEditDetails,
  onRestore,
  onGoToText,
  onDraftDone,
}: {
  item: KnowledgeDetail;
  panel: PanelName | null;
  phone: boolean;
  versionId: string | undefined;
  showsCurrent: boolean;
  canReply: boolean;
  comments: DocumentComments;
  writing: CommentWriting;
  outline: OutlineState;
  onPanel: (panel: PanelName) => void;
  onClose: () => void;
  onEditDetails: (() => void) | undefined;
  onRestore: (target: RestoreTarget) => void;
  onGoToText: (id: string) => void;
  onDraftDone: (id: string | null) => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const titles: Record<PanelName, string> = {
    comments: t`Comments`,
    history: t`Version history`,
    info: t`Info`,
    activity: t`Activity`,
    contents: t`Contents`,
  };
  return (
    <DocumentPanel panel={panel} title={panel ? titles[panel] : ""} phone={phone} onClose={onClose}>
      {panel === "comments" ? (
        <CommentsPanel
          comments={comments}
          writing={writing}
          canReply={canReply}
          marksKnown={showsCurrent && comments.editorReady}
          onGoToText={onGoToText}
          onDraftDone={onDraftDone}
        />
      ) : null}
      {panel === "history" ? (
        <VersionsPanel
          item={item}
          viewedVersionId={versionId}
          editable={item.can_edit}
          onOpen={phone ? onClose : undefined}
          onDownload={(version) => {
            downloadKnowledgeVersion(item, version).catch((error: unknown) =>
              showErrorToast(i18n, error),
            );
          }}
          onRestore={onRestore}
        />
      ) : null}
      {panel === "info" ? (
        <InfoPanel
          item={item}
          onEditDetails={onEditDetails}
          onOpenComments={() => onPanel("comments")}
        />
      ) : null}
      {panel === "activity" ? <ActivityPanel item={item} /> : null}
      {panel === "contents" ? <Outline outline={outline} onPick={onClose} /> : null}
    </DocumentPanel>
  );
}
