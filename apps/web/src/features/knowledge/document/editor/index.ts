export { BlockTools } from "@/features/knowledge/document/editor/block-tools";
export { emptyDocument } from "@/features/knowledge/document/editor/canonical";
export {
  cancelDraft,
  commentAtCaret,
  commentIds,
  commentTop,
  commitDraft,
  draftPassage,
  goToComment,
  onCommentClick,
  placeWaitingComments,
  removeComment,
  setHiddenComments,
  setShownComment,
  setWaitingComments,
  startDraft,
} from "@/features/knowledge/document/editor/comment-mark";
export { DocumentEditor } from "@/features/knowledge/document/editor/document-editor";
export { DocumentToolbar } from "@/features/knowledge/document/editor/document-toolbar";
export { FindBar } from "@/features/knowledge/document/editor/find-bar";
export {
  Outline,
  useOutline,
  type OutlineState,
} from "@/features/knowledge/document/editor/outline";
export { PhoneTools } from "@/features/knowledge/document/editor/phone-tools";
export {
  hasWaitingPictures,
  insertPictures,
  whenPicturesSettled,
} from "@/features/knowledge/document/editor/pictures";
export { SelectionBubble } from "@/features/knowledge/document/editor/selection-bubble";
export { SlashMenu } from "@/features/knowledge/document/editor/slash-menu";
export type {
  AddedPicture,
  DocumentEditorHandle,
  DocumentEditorProps,
  Heading,
  StoredDocument,
} from "@/features/knowledge/document/editor/types";
