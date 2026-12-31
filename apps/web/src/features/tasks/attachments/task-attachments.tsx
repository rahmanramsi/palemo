import { useLingui } from "@lingui/react/macro";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CircleAlertIcon, PaperclipIcon } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import {
  deleteTaskAttachment,
  getGetTaskAttachmentFileUrl,
  getListTaskAttachmentsQueryKey,
  getListTaskAttachmentsUrl,
  useListTaskAttachments,
} from "@/api/generated/endpoints/tasks/tasks";
import type { TaskAttachment } from "@/api/generated/model/taskAttachment";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { useSession } from "@/app/session";
import { Button } from "@/components/ui/button";
import { taskQueryKey } from "@/features/tasks/queries";
import { useTaskDeleted } from "@/features/tasks/detail/task-gone";
import { expectsAttachmentUpload } from "@/features/tasks/attachments/attachment-space";
import { useActionErrorToast } from "@/shared/async/action-error-toast";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock, SkeletonText } from "@/shared/async/skeletons";
import { PersonTime } from "@/shared/display/person-time";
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

const rowHeightClass = "min-h-14 pointer-coarse:min-h-15";

function AttachmentRowsPending({ count }: { count: number }) {
  return (
    <ul aria-hidden="true" className="grid divide-y" data-slot="task-attachment-skeleton">
      {Array.from({ length: count }, (_, i) => (
        <li key={i}>
          <div className={`flex items-center gap-3 ${rowHeightClass}`}>
            <SkeletonBlock className="size-10 shrink-0 rounded-lg" />
            <div className="grid min-w-0 flex-1 gap-0.5">
              <SkeletonText width="60%" className="text-sm" />
              <SkeletonText width="40%" className="text-xs" />
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

function AttachmentRowsFailed({ count, onRetry }: { count: number; onRetry: () => void }) {
  const { t } = useLingui();
  return (
    <div className="grid">
      <div aria-hidden="true" className="invisible col-start-1 row-start-1">
        <AttachmentRowsPending count={count} />
      </div>
      <div
        role="alert"
        className="col-start-1 row-start-1 flex min-w-0 items-center gap-3 rounded-lg border border-dashed border-input px-3"
      >
        <CircleAlertIcon aria-hidden="true" className="size-5 shrink-0 text-destructive" />
        <p className="min-w-0 flex-1 text-sm">{t`Attachments couldn’t be loaded`}</p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="shrink-0 pointer-coarse:h-11"
          onClick={onRetry}
        >
          {t`Try again`}
        </Button>
      </div>
    </div>
  );
}

function EmptyAttachmentsFailed({ onRetry }: { onRetry: () => void }) {
  const { t } = useLingui();
  const message = t`Attachments couldn’t be loaded`;
  return (
    <span className="flex items-center gap-2">
      <span role="alert" title={message}>
        <CircleAlertIcon aria-hidden="true" className="size-5 text-destructive" />
        <span className="sr-only">{message}</span>
      </span>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="pointer-coarse:h-11"
        onClick={onRetry}
      >
        {t`Try again`}
      </Button>
    </span>
  );
}

function AttachmentItem({
  attachment,
  onDelete,
}: {
  attachment: TaskAttachment;
  onDelete: ((attachment: TaskAttachment) => void) | undefined;
}) {
  return (
    <li className={`grid content-center ${rowHeightClass}`}>
      <StoredFileRow
        file={attachment.file}
        fileUrl={getGetTaskAttachmentFileUrl(attachment.task_id, attachment.id)}
        meta={
          <span className="@container/meta ms-1.5 flex min-w-0 flex-[1_1_4rem]">
            <PersonTime
              name={attachment.uploaded_by.name}
              at={attachment.created_at}
              className="@max-[4rem]/meta:flex-wrap @max-[4rem]/meta:[&>time]:shrink @max-[4rem]/meta:[&>time]:whitespace-normal"
            />
          </span>
        }
        onDelete={onDelete && attachment.can_delete ? () => onDelete(attachment) : undefined}
      />
    </li>
  );
}

export function TaskAttachments({ task, status }: { task: TaskDetail; status?: ReactNode }) {
  const { t } = useLingui();
  const headingId = useId();
  const { me } = useSession();
  const deletedTask = useTaskDeleted();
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

  const pending = !data && !query.error;
  const reserved = task.attachment_count;
  const reservesUpload = !data && expectsAttachmentUpload(task, me?.user.id ?? null);
  const retry = () => void query.refetch();
  const uploadControl = deletedTask ? null : data?.can_upload ? (
    <UploadButton
      rules={data.limits}
      label={t`Add attachment`}
      icon={<PaperclipIcon aria-hidden="true" />}
      iconOnly
      onFiles={(files) => {
        queue.add(files, data.limits, data.limits.max_files - items.length);
        void queue.run(getListTaskAttachmentsUrl(task.id));
      }}
    />
  ) : query.error && !data && reserved === 0 ? (
    <EmptyAttachmentsFailed onRetry={retry} />
  ) : reservesUpload ? (
    <span aria-hidden="true" className="h-7 pointer-coarse:h-11" />
  ) : null;
  const listed = items.length > 0 || queue.entries.length > 0 || (!data && reserved > 0);
  if (!uploadControl && !status && !listed && !query.error) return null;

  return (
    <section
      aria-labelledby={headingId}
      className="grid min-w-0 grid-cols-1 content-start gap-2"
      data-slot="task-attachments"
    >
      <h2 id={headingId} className="sr-only">
        {t`Attachments`}
      </h2>
      {uploadControl || status ? (
        <div className="flex min-w-0 items-center gap-2">
          {uploadControl}
          {status}
        </div>
      ) : null}
      {pending ? <LoadingStatus /> : null}
      {pending && reserved > 0 ? <AttachmentRowsPending count={reserved} /> : null}
      {query.error && !data && reserved > 0 ? (
        <AttachmentRowsFailed count={reserved} onRetry={retry} />
      ) : null}
      {query.error && data && !deletedTask ? (
        <ErrorState title={t`Attachments couldn’t be loaded`} error={query.error} onRetry={retry} />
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
            <AttachmentItem
              key={attachment.id}
              attachment={attachment}
              onDelete={deletedTask ? undefined : setDeleting}
            />
          ))}
        </ul>
      ) : null}
      {deleting && !deletedTask ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => {
            if (!open) setDeleting(null);
          }}
          title={t`Delete attachment “${deletingName}”?`}
          confirmLabel={t`Delete attachment`}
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
    </section>
  );
}
