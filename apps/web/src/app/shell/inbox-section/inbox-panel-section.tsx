import { useLingui } from "@lingui/react/macro";
import { cn } from "cn";
import type { MouseEvent } from "react";

import type { NotificationGroup } from "@/api/generated/model/notificationGroup";
import { useInboxUnread } from "@/app/shell/inbox-unread";
import { panelRowClass } from "@/app/shell/row-class";
import { useWorkSectionCollapsed } from "@/app/shell/section-storage";
import { WorkSectionTitleLink } from "@/app/shell/section-title";
import { ShellLink } from "@/app/shell/shell-link";
import { WorkPanelSection } from "@/app/shell/work-panel";
import type { WorkPanelSlotProps } from "@/app/shell/work-panel-sections";
import {
  rowTarget,
  useSubjectNavigation,
  useSubjectTitle,
  useUnavailableSubject,
} from "@/features/collaboration/components/inbox-subject";
import { useInboxPreview, useMarkSubjectsRead } from "@/features/collaboration/queries";
import { useActionErrorToast } from "@/shared/async/action-error-toast";
import { TaskNumber } from "@/shared/display/task-number";

export default function InboxPanelSection({ scope, active }: WorkPanelSlotProps) {
  const { t } = useLingui();
  const title = t`Inbox`;
  const collapsed = useWorkSectionCollapsed(scope, "inbox");
  const unread = useInboxUnread();
  const preview = useInboxPreview(true);
  const markRead = useMarkSubjectsRead();
  const showError = useActionErrorToast();
  const groups = preview.data?.items ?? [];
  const text = unread.text;
  return (
    <WorkPanelSection
      id="inbox"
      scope={scope}
      title={title}
      titleSlot={
        <WorkSectionTitleLink
          id="inbox"
          scope={scope}
          to="/inbox"
          title={title}
          current={active ? "page" : null}
          collapsed={collapsed}
        >
          {text ? (
            <span className="font-numeric text-xs text-sidebar-active-foreground tabular-nums">
              <span aria-hidden="true">{text}</span>
              <span className="sr-only">
                {", "}
                {t`${text} unread`}
              </span>
            </span>
          ) : null}
        </WorkSectionTitleLink>
      }
    >
      {groups.length > 0 ? (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-0.5">
          {groups.map((group) => (
            <li key={group.subject_id} className="flex min-w-0">
              <InboxPanelRow
                group={group}
                onOpen={() => {
                  if (group.unread_count > 0)
                    markRead.mutate([group.subject_id], {
                      onError: (error) => showError(error, () => preview.refetch()),
                    });
                }}
              />
            </li>
          ))}
        </ul>
      ) : null}
      <ShellLink
        to="/inbox"
        current={null}
        className={cn(panelRowClass, "min-h-7 flex-none text-xs")}
      >
        {t`View all`}
      </ShellLink>
    </WorkPanelSection>
  );
}

function InboxPanelRow({ group, onOpen }: { group: NotificationGroup; onOpen: () => void }) {
  const { t } = useLingui();
  const subjectTitle = useSubjectTitle(group);
  const unavailable = useUnavailableSubject(group);
  const navigation = useSubjectNavigation(rowTarget(group));
  const unread = group.unread_count > 0;
  const content = (
    <>
      <span
        aria-hidden="true"
        data-slot="unread-dot"
        className={cn(
          "size-1.5 shrink-0 rounded-full",
          unread ? "bg-sidebar-active-foreground" : "bg-transparent",
        )}
      />
      {unread ? <span className="sr-only">{t`Unread`}, </span> : null}
      {group.task ? (
        <TaskNumber value={group.task.key} className="shrink-0 text-current opacity-70" />
      ) : null}
      <span
        className={cn(
          "min-w-0 flex-1 truncate",
          unread && "font-semibold text-sidebar-active-foreground",
          !subjectTitle && "italic",
        )}
      >
        {subjectTitle ?? unavailable}
      </span>
    </>
  );
  if (!navigation || !subjectTitle) {
    return <div className={cn(panelRowClass, "hover:bg-transparent")}>{content}</div>;
  }
  return (
    <a
      href={navigation.href}
      onMouseEnter={navigation.preload}
      onFocus={navigation.preload}
      onClick={(event) => {
        onOpen();
        if (!isPlainClick(event)) return;
        event.preventDefault();
        navigation.navigate();
      }}
      className={panelRowClass}
    >
      {content}
    </a>
  );
}

const isPlainClick = (event: MouseEvent) =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
