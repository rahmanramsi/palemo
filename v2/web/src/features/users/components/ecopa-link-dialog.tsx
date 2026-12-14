// Lazy chunk (via user-action-dialog.tsx): link a local account to an Ecopa subject, or unlink it
// (PATCH /users/{id} {ecopa_sub}, admin only, audited; ECOPA.md §5 case 1). Accounts are never
// matched by email, so the admin enters the Ecopa user ID explicitly. 409 `ecopa_sub_taken` when
// another user already has it; 412 → load latest and confirm again.
import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";

import { isApiError, isConflictError } from "@/api/client";
import type { User } from "@/api/generated/model/user";
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/toast-manager";
import { isEcopaLinked } from "@/features/users/ecopa-link";
import { usePatchUser } from "@/features/users/mutations";
import { fetchLatestUser } from "@/features/users/queries";
import { FieldErrorMessage } from "@/shared/forms/field-error-message";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { RequiredMark, RequiredNote } from "@/shared/forms/required";
import { HelpPopover } from "@/shared/display/help-popover";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";
import { namedFieldErrorText } from "@/shared/forms/form-field";

/** Contract: UserUpdate.ecopa_sub 1–255 or null (unlink). */
const SUB_MAX = 255;
const FIELD = "ecopa_sub";

export function EcopaLinkDialog({
  user: initial,
  open,
  onOpenChange,
}: {
  user: User;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const id = useId();
  const queryClient = useQueryClient();
  const [user, setUser] = useState(initial);
  const [loadError, setLoadError] = useState<unknown>(undefined);
  // The API no longer returns the sub value (only whether a link exists), so the field starts empty.
  const [text, setText] = useState("");
  const update = usePatchUser();
  const name = user.name;

  const next = text.trim() === "" ? null : text.trim();
  const linked = isEcopaLinked(user);
  // Unlinked: the button always reads "Link account" and stays enabled (IA-23); an empty field is
  // reported on submit. Linked: text changes the link, an empty field unlinks.
  const [emptyError, setEmptyError] = useState(false);
  const fieldError = isApiError(update.error)
    ? update.error.errors.find((e) => e.field === FIELD)
    : undefined;
  const errorText = emptyError
    ? t`Enter Ecopa account ID`
    : fieldError
      ? namedFieldErrorText(i18n, fieldError)
      : undefined;

  const confirm = async () => {
    if (!linked && next === null) {
      setEmptyError(true);
      document.getElementById(id)?.focus();
      return;
    }
    // Built before `try`: the React Compiler skips conditionals inside try/catch.
    const done = next ? t`${name} linked to Ecopa` : t`${name} unlinked from Ecopa`;
    try {
      await update.patch(user, { ecopa_sub: next });
      toast.add({ type: "success", title: done });
      onOpenChange(false);
    } catch {
      // Shown below (field error, 409 ecopa_sub_taken, 412 with "Load latest version").
    }
  };

  const loadLatest = async () => {
    try {
      const latest = await fetchLatestUser(queryClient, user.id);
      setUser(latest);
      setLoadError(undefined);
      update.reset();
    } catch (e) {
      setLoadError(e);
    }
  };

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={linked ? t`Edit ${name}’s Ecopa link` : t`Link ${name} to an Ecopa account`}
      description={linked ? t`Leave the field empty to unlink.` : undefined}
      confirmLabel={!linked ? t`Link account` : next ? t`Save link` : t`Unlink account`}
      pending={update.isPending}
      onConfirm={() => void confirm()}
    >
      {/* Required only when linking; optional fields carry no mark (F-17, K-UX13). */}
      {!linked ? <RequiredNote /> : null}
      <div className="grid gap-1.5">
        <div className="flex items-center gap-1">
          <Label htmlFor={id} className="gap-1">
            {t`Ecopa account ID`}
            {!linked ? <RequiredMark /> : null}
          </Label>
          <HelpPopover label={t`Ecopa account ID`} className="-my-1">
            {t`The “sub” value of the Ecopa account, not the email address`}
          </HelpPopover>
        </div>
        <Input
          id={id}
          name={FIELD}
          autoComplete="off"
          spellCheck={false}
          autoCapitalize="none"
          maxLength={SUB_MAX}
          required={!linked}
          value={text}
          aria-invalid={errorText ? true : undefined}
          aria-describedby={errorText ? `${id}-error` : undefined}
          onChange={(e) => {
            update.reset();
            setEmptyError(false);
            setText(e.target.value);
          }}
        />
        {errorText ? <FieldErrorMessage id={`${id}-error`} messages={[errorText]} /> : null}
      </div>
      <FormErrorAlert
        error={fieldError ? loadError : (update.error ?? loadError)}
        {...(isConflictError(update.error) ? { onLoadLatest: () => void loadLatest() } : {})}
      />
    </ConfirmDialog>
  );
}
