import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useId, useState } from "react";

import { isApiError } from "@/api/client";
import type { DivisionRole } from "@/api/generated/model/divisionRole";
import type { UserSummary } from "@/api/generated/model/userSummary";
import { roleLabels } from "@/app/shell/shell-model";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/toast-manager";
import { usePutDivisionMember } from "@/features/objectives/member-mutations";
import { PendingLabel } from "@/shared/async/pending-label";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { SelectControl } from "@/shared/forms/select-field";
import { OverlayBody, OverlayFooter } from "@/shared/overlays/overlay-layout";
import { ResponsiveDialog } from "@/shared/overlays/responsive-dialog";
import { PeoplePicker } from "@/shared/pickers/people-picker";

export default function AddMemberDialog({
  divisionId,
  canAddSupervisor,
  asSupervisor = false,
  open,
  onClose,
}: {
  divisionId: string;
  canAddSupervisor: boolean;
  asSupervisor?: boolean;
  open: boolean;
  onClose: (options?: { force?: boolean }) => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const roleId = useId();
  const put = usePutDivisionMember(divisionId);
  const [person, setPerson] = useState<UserSummary | null>(null);
  const initialRole: DivisionRole = asSupervisor ? "supervisor" : "staff";
  const [role, setRole] = useState<DivisionRole>(initialRole);
  const [error, setError] = useState<unknown>(undefined);
  const dirty = person !== null || role !== initialRole;
  const roles: DivisionRole[] = canAddSupervisor ? ["staff", "supervisor"] : ["staff"];

  const save = async () => {
    if (put.isPending || !person) return;
    setError(undefined);
    try {
      await put.save({ userId: person.id, role });
      const name = person.name;
      toast.add({ type: "success", title: t`${name} added` });
      setPerson(null);
      setRole(initialRole);
      onClose({ force: true });
    } catch (e) {
      setError(e);
    }
  };

  const action = asSupervisor ? t`Choose supervisor` : t`Add member`;

  return (
    <ResponsiveDialog open={open} onClose={onClose} title={action} dirty={dirty}>
      <form
        className="contents"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <OverlayBody>
          <FormErrorAlert
            error={error}
            unmappedFieldErrors={isApiError(error) ? error.errors : []}
          />
          <PeoplePicker
            label={t`Person`}
            required
            value={person}
            onValueChange={(next) => {
              setError(undefined);
              setPerson(next);
            }}
          />
          {asSupervisor ? null : (
            <div className="grid content-start gap-1.5">
              <Label htmlFor={roleId}>{t`Role`}</Label>
              <SelectControl<DivisionRole>
                id={roleId}
                value={role}
                options={roles.map((value) => ({ value, label: i18n._(roleLabels[value]) }))}
                onValueChange={(next) => setRole(next ?? "staff")}
              />
            </div>
          )}
        </OverlayBody>
        <OverlayFooter>
          <Button type="button" variant="outline" onClick={() => onClose()}>
            {t`Cancel`}
          </Button>
          <Button type="submit" aria-disabled={put.isPending || !person || undefined}>
            <PendingLabel pending={put.isPending} pendingLabel={t`Saving…`}>
              {action}
            </PendingLabel>
          </Button>
        </OverlayFooter>
      </form>
    </ResponsiveDialog>
  );
}
