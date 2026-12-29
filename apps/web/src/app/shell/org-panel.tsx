import { useLingui } from "@lingui/react";
import { useLingui as useLinguiMacro } from "@lingui/react/macro";
import { Fragment } from "react";

import { orgPanelOf, type ShellItemId, type ShellViewer } from "@/app/shell/shell-model";
import { panelHeadingClass, panelRowClass } from "@/app/shell/row-class";
import { ShellLink } from "@/app/shell/shell-link";

export function OrgPanel({
  viewer,
  activeItem,
}: {
  viewer: ShellViewer;
  activeItem: ShellItemId | null;
}) {
  const { i18n } = useLingui();
  const { t } = useLinguiMacro();
  const groups = orgPanelOf(viewer);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
      <h2 className={panelHeadingClass}>{t`Organization`}</h2>
      {groups.map((group, index) => (
        <Fragment key={group.key}>
          {index > 0 ? (
            <div aria-hidden="true" className="mx-2 border-t border-sidebar-border" />
          ) : null}
          <ul
            aria-label={group.label ? i18n._(group.label) : undefined}
            className="grid grid-cols-[minmax(0,1fr)] gap-0.5"
          >
            {group.items.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.id} className="flex min-w-0">
                  <ShellLink
                    to={item.to}
                    current={item.id === activeItem ? "page" : null}
                    className={panelRowClass}
                  >
                    <Icon aria-hidden="true" className="size-4 shrink-0" />
                    <span className="min-w-0 flex-1 truncate">{i18n._(item.label)}</span>
                  </ShellLink>
                </li>
              );
            })}
          </ul>
        </Fragment>
      ))}
    </div>
  );
}
