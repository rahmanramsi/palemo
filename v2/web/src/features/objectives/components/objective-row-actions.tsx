import { useLingui } from "@lingui/react/macro";
import { MoreHorizontalIcon, PencilIcon, Trash2Icon } from "lucide-react";

import type { Objective } from "@/api/generated/model/objective";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function ObjectiveRowActions({
  objective,
  onEdit,
  onDelete,
}: {
  objective: Objective;
  /** Omitted when `objective.permissions.can_edit` is not true (fail closed). */
  onEdit?: ((objective: Objective) => void) | undefined;
  /** Omitted when `objective.permissions.can_delete` is not true (fail closed). */
  onDelete?: ((objective: Objective) => void) | undefined;
}) {
  const { t } = useLingui();
  if (!onEdit && !onDelete) return null;
  const name = objective.name;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label={t`Actions for ${name}`}
            className="pointer-coarse:size-11"
          />
        }
      >
        <MoreHorizontalIcon aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        {onEdit ? (
          <DropdownMenuItem onClick={() => onEdit(objective)}>
            <PencilIcon aria-hidden="true" />
            {t`Edit objective`}
          </DropdownMenuItem>
        ) : null}
        {onDelete ? (
          <DropdownMenuItem variant="destructive" onClick={() => onDelete(objective)}>
            <Trash2Icon aria-hidden="true" />
            {t`Delete objective`}
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
