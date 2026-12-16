import { useLingui } from "@lingui/react/macro";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { UploadIcon } from "lucide-react";
import { useId, useState } from "react";

import {
  deleteTaskAttachment,
  getGetTaskAttachmentFileUrl,
  getListTaskAttachmentsQueryKey,
  getListTaskAttachmentsUrl,
  useListTaskAttachments,
} from "@/api/generated/endpoints/tasks/tasks";
import type { TaskAttachment } from "@/api/generated/model/taskAttachment";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { taskQueryKey } from "@/features/tasks/queries";
import { useActionErrorToast } from "@/shared/async/action-error-toast";
import { ErrorState } from "@/shared/async/error-state";
import { DetailSection } from "@/shared/detail/detail-page";
import { RelativeTime } from "@/shared/display/relative-time";
import { invalidateAfterTaskChange } from "@/shared/lib/task-cache";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";
import { StoredFileRow } from "@/shared/uploads/stored-file-row";
import { UploadButton, UploadEntryList } from "@/shared/uploads/upload-parts";
import { useUploadQueue } from "@/shared/uploads/use-upload-queue";

function useRefreshAttachments(task: TaskDetail) {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: getListTaskAttachmentsQueryKey(task.id) }),
      queryClient.invalidateQueries({ queryKey: taskQueryKey(task.id) }),
      invalidateAfterTaskChange(queryClient, task),
    ]);
}

function AttachmentItem({
  attachment,
  onDelete,
}: {
  attachment: TaskAttachment;
  onDelete: (attachment: TaskAttachment) => void;
}) {
  return (
    <li>
      <StoredFileRow
        file={attachment.file}
        fileUrl={getGetTaskAttachmentFileUrl(attachment.task_id, attachment.id)}
        meta={
          <>
            <span aria-hidden="true">·</span>
            <span className="min-w-0 truncate">{attachment.uploaded_by.name}</span>
            <span aria-hidden="true">·</span>
            <RelativeTime timestamp={attachment.created_at} />
          </>
        }
        onDelete={attachment.can_delete ? () => onDelete(attachment) : undefined}
      />
    </li>
  );
}

export function TaskAttachments({ task }: { task: TaskDetail }) {
  const { t } = useLingui();
  const headingId = useId();
  const query = useListTaskAttachments(task.id);
  const refresh = useRefreshAttachments(task);
  const showError = useActionErrorToast();
  const queue = useUploadQueue(refresh);
  const [deleting, setDeleting] = useState<TaskAttachment | null>(null);
  const remove = useMutation({
    mutationFn: (attachment: TaskAttachment) => deleteTaskAttachment(task.id, attachment.id),
    onSettled: refresh,
  });
  const data = query.data;
  const items = data?.items ?? [];
  const rules = data?.limits;
  const deletingName = deleting?.file.name ?? "";

  const visible = data
    ? data.can_upload || items.length > 0 || queue.entries.length > 0
    : Boolean(query.error) || task.attachment_count > 0;
  if (!visible) return null;

  return (
    <DetailSection
      id={headingId}
      title={t`Attachments`}
      action={
        data?.can_upload ? (
          <UploadButton
            rules={data.limits}
            label={t`Upload`}
            icon={<UploadIcon aria-hidden="true" data-icon="inline-start" />}
            onFiles={(files) => {
              queue.add(files, data.limits, data.limits.max_files - items.length);
              void queue.run(getListTaskAttachmentsUrl(task.id));
            }}
          />
        ) : null
      }
    >
      {query.error ? (
        <ErrorState
          title={t`Attachments couldn’t be loaded`}
          error={query.error}
          onRetry={() => void query.refetch()}
        />
      ) : null}
      <UploadEntryList
        entries={queue.entries}
        rules={rules}
        onRetry={queue.retry}
        onRemove={queue.remove}
      />
      {items.length > 0 ? (
        <ul className="grid divide-y" data-slot="task-attachment-list">
          {items.map((attachment) => (
            <AttachmentItem key={attachment.id} attachment={attachment} onDelete={setDeleting} />
          ))}
        </ul>
      ) : null}
      {deleting ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => {
            if (!open) setDeleting(null);
          }}
          title={t`Delete ${deletingName}?`}
          confirmLabel={t`Delete`}
          destructive
          pending={remove.isPending}
          onConfirm={() =>
            remove.mutate(deleting, {
              onSuccess: () => setDeleting(null),
              onError: (error) => {
                setDeleting(null);
                showError(error, () => query.refetch());
              },
            })
          }
        />
      ) : null}
    </DetailSection>
  );
}
