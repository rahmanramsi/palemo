// Ecopa API token (PUT/DELETE /platform/ecopa/api-token) on the shared settings frame, like
// /org/settings (IA-24, IA-26): a read-only summary ("Set" / "Not set") with "Edit" that opens the
// form, and "Delete API token" alone in a last "Delete API token" card (IA-25). Write-only: the value is
// typed here, sent once and cleared from state right after the request (success or failure); the
// API never returns it, only `has_api_token`. The length rule is in the error message and the
// "can't be shown again" note in the confirmation (W-5).
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { Trash2Icon } from "lucide-react";
import { Suspense, useId, useState } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import { isApiError } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast-manager";
import { SecretFlag } from "@/features/ecopa/components/integration-status";
import { useSetApiToken } from "@/features/ecopa/mutations";
import { SettingsSection, SettingsSummary } from "@/features/org/components/settings-section";
import { SettingsCard } from "@/shared/components/settings-frame";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { FieldErrorMessage } from "@/shared/forms/field-error-message";
import { FormActions } from "@/shared/forms/form-actions";
import { RequiredMark, RequiredNote } from "@/shared/forms/required";
import { useMountAfterFirstOpen } from "@/shared/overlays/use-overlay-param";
import { namedFieldErrorText } from "@/shared/forms/form-field";

const DeleteTokenDialog = lazyWithRetry(
  () => import("@/features/ecopa/components/delete-token-dialog"),
);

/** Contract: EcopaApiTokenPut.api_token 16–512. */
const TOKEN_MIN = 16;
const TOKEN_MAX = 512;
const FIELD = "api_token";

/** The token section and, when a token is set, the "Delete API token" card: render them last on the page. */
export function ApiTokenSection({ hasToken }: { hasToken: boolean }) {
  const { t } = useLingui();
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const deleteMounted = useMountAfterFirstOpen(confirmDelete);
  return (
    <>
      <SettingsSection
        id="ecopa-token-heading"
        heading={t`API token`}
        editing={editing}
        onEdit={() => setEditing(true)}
        summary={
          <SettingsSummary>
            <dt className="text-muted-foreground">{t`API token`}</dt>
            <dd>
              <SecretFlag set={hasToken} />
            </dd>
          </SettingsSummary>
        }
      >
        <ApiTokenForm hasToken={hasToken} onDone={() => setEditing(false)} />
      </SettingsSection>
      {hasToken ? (
        <SettingsCard id="ecopa-danger-heading" heading={t`Delete API token`}>
          <div>
            <Button type="button" variant="outline" onClick={() => setConfirmDelete(true)}>
              <Trash2Icon aria-hidden="true" data-icon="inline-start" />
              {t`Delete API token`}
            </Button>
          </div>
        </SettingsCard>
      ) : null}
      {deleteMounted ? (
        <Suspense fallback={null}>
          <DeleteTokenDialog open={confirmDelete} onOpenChange={setConfirmDelete} />
        </Suspense>
      ) : null}
    </>
  );
}

function ApiTokenForm({ hasToken, onDone }: { hasToken: boolean; onDone: () => void }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const id = useId();
  const save = useSetApiToken();
  const [token, setToken] = useState("");
  const [showInvalid, setShowInvalid] = useState(false);

  const length = token.length;
  const valid = length >= TOKEN_MIN && length <= TOKEN_MAX;
  const serverError = isApiError(save.error)
    ? save.error.errors.find((e) => e.field === FIELD)
    : undefined;
  const message =
    showInvalid && !valid
      ? t`Enter a token of ${TOKEN_MIN} to ${TOKEN_MAX} characters`
      : serverError
        ? namedFieldErrorText(i18n, serverError)
        : undefined;
  const errorId = message ? `${id}-error` : undefined;

  const submit = () => {
    if (save.isPending) return;
    if (!valid) {
      setShowInvalid(true);
      return;
    }
    const value = token;
    setToken(""); // never keep the secret around longer than the request
    setShowInvalid(false);
    save.mutate(
      { data: { api_token: value } },
      {
        onSuccess: () => {
          onDone();
          toast.add({ type: "success", title: t`API token saved. It can’t be shown again.` });
        },
      },
    );
  };

  const cancel = () => {
    setToken("");
    setShowInvalid(false);
    save.reset();
    onDone();
  };

  return (
    <div className="grid gap-4">
      <form
        className="grid max-w-md gap-4"
        noValidate
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <RequiredNote />
        <FormErrorAlert
          error={serverError ? undefined : (save.error ?? undefined)}
          unmappedFieldErrors={
            isApiError(save.error) ? save.error.errors.filter((e) => e.field !== FIELD) : []
          }
        />
        <Field data-invalid={message ? true : undefined}>
          <FieldLabel htmlFor={id} className="gap-1">
            {hasToken ? t`New API token` : t`API token`}
            <RequiredMark />
          </FieldLabel>
          <Input
            id={id}
            name={FIELD}
            type="password"
            required
            autoComplete="off"
            spellCheck={false}
            autoCapitalize="none"
            maxLength={TOKEN_MAX}
            value={token}
            aria-invalid={message ? true : undefined}
            aria-describedby={errorId}
            onChange={(e) => {
              save.reset();
              setToken(e.target.value);
            }}
            onBlur={() => setShowInvalid(token !== "")}
          />
          {message ? <FieldErrorMessage id={errorId} messages={[message]} /> : null}
        </Field>
        <FormActions>
          <Button type="button" variant="outline" onClick={cancel}>
            {t`Cancel`}
          </Button>
          <Button
            type="submit"
            aria-disabled={save.isPending || undefined}
            onClick={(e) => {
              if (save.isPending) e.preventDefault();
            }}
          >
            {save.isPending ? t`Saving…` : hasToken ? t`Replace token` : t`Save token`}
          </Button>
        </FormActions>
      </form>
    </div>
  );
}
