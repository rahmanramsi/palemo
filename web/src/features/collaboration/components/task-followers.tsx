import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { UsersIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { useListTaskFollowers } from "@/api/generated/endpoints/tasks/tasks";
import type { TaskFollowReason } from "@/api/generated/model/taskFollowReason";
import { problemMessage } from "@/api/problem-messages";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useSetFollower } from "@/features/collaboration/comment-queries";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus } from "@/shared/async/skeletons";
import { OverlayBody, OverlayFooter } from "@/shared/overlays/overlay-layout";
import { ResponsiveDialog } from "@/shared/overlays/responsive-dialog";
import { LazyPeoplePicker } from "@/shared/pickers/lazy-people-picker";

const reasonLabels: Record<TaskFollowReason, MessageDescriptor> = {
  creator: msg`Creator`,
  pic: msg`PIC`,
  reviewer: msg`Reviewer`,
  commenter: msg`Commented`,
  mention: msg`Mentioned`,
  manual: msg`Follows`,
  added: msg`Added`,
};

function FollowersBody({ taskId, onClose }: { taskId: string; onClose: () => void }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const query = useListTaskFollowers(taskId);
  const set = useSetFollower(taskId);
  const [error, setError] = useState<unknown>(null);
  const change = (userId: string, on: boolean) => {
    if (set.isPending) return;
    setError(null);
    set.mutate({ userId, on }, { onError: setError });
  };
  let body;
  if (query.error) {
    body = (
      <ErrorState
        title={t`Followers couldn’t be loaded`}
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  } else if (!query.data) {
    body = <LoadingStatus />;
  } else {
    const list = query.data;
    body = (
      <>
        {list.can_manage ? (
          <LazyPeoplePicker
            label={t`Add follower`}
            taskReadersOf={taskId}
            value={null}
            disabled={set.isPending}
            onValueChange={(person) => {
              if (person) change(person.id, true);
            }}
          />
        ) : null}
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {i18n._(problemMessage(error))}
          </p>
        ) : null}
        <ul className="grid divide-y" aria-label={t`Followers`} data-slot="task-followers">
          {list.items.map((f) => {
            const name = f.user.name;
            return (
              <li key={f.user.id} className="flex min-w-0 items-center gap-3 py-2">
                <span className="grid min-w-0 flex-1 gap-0.5">
                  <span className="truncate text-sm font-medium">{name}</span>
                  <span className="text-xs text-muted-foreground">
                    {i18n._(reasonLabels[f.reason])}
                  </span>
                </span>
                {list.can_manage ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="pointer-coarse:size-11"
                    aria-label={t`Remove ${name}`}
                    aria-disabled={set.isPending || undefined}
                    onClick={() => change(f.user.id, false)}
                  >
                    <XIcon aria-hidden="true" />
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      </>
    );
  }
  return (
    <>
      <OverlayBody>{body}</OverlayBody>
      <OverlayFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          {t`Close`}
        </Button>
      </OverlayFooter>
    </>
  );
}

export function FollowersButton({ taskId }: { taskId: string }) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const query = useListTaskFollowers(taskId);
  const count = query.data?.items.length;
  const label = count === undefined ? t`Followers` : t`Followers: ${count}`;
  return (
    <>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="pointer-coarse:size-11"
              aria-label={label}
              onClick={() => setOpen(true)}
              data-slot="task-followers-button"
            />
          }
        >
          <UsersIcon aria-hidden="true" />
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
      <ResponsiveDialog open={open} onClose={() => setOpen(false)} title={t`Followers`}>
        {open ? <FollowersBody taskId={taskId} onClose={() => setOpen(false)} /> : null}
      </ResponsiveDialog>
    </>
  );
}
