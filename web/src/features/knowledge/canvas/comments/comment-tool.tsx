import { useLingui } from "@lingui/react/macro";
import { MessageSquarePlusIcon } from "lucide-react";
import { use } from "react";

import { CommentToolContext } from "@/features/knowledge/canvas/comments/comment-context";
import { useEditorValue } from "@/features/knowledge/canvas/editor-state";
import { COMMENT_KEYS } from "@/features/knowledge/canvas/shortcuts";
import { ToolButton } from "@/features/knowledge/canvas/toolbar";

export function CommentButton() {
  const { t } = useLingui();
  const tool = use(CommentToolContext);
  const selected = useEditorValue((state) => state.textSelected);
  const groupsAtCaret = useEditorValue((state) => state.groupsAtCaret);
  if (!tool) return null;
  const onComment = groupsAtCaret.split(" ").some((groupId) => tool.groups.has(groupId));
  return (
    <ToolButton
      id="comment"
      label={t`Comment`}
      icon={MessageSquarePlusIcon}
      text
      shortcut={COMMENT_KEYS}
      pressed={onComment && !selected}
      unavailable={!selected && !onComment}
      onClick={tool.comment}
    />
  );
}
