import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { Suspense, useId, useState } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import { isApiError } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast-manager";
import { SecretFlag } from "@/features/ecopa/components/integration-status";
import { useSetApiToken } from "@/features/ecopa/mutations";
import {
  SettingsSection,
  SettingsSummary,
  SettingsSummarySkeleton,
} from "@/features/org/components/settings-section";
import { PendingLabel } from "@/shared/async/pending-label";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { FieldErrorMessage } from "@/shared/forms/field-error-message";
import { FormActions } from "@/shared/forms/form-actions";
import { RequiredMark, RequiredNote } from "@/shared/forms/required";
import { useMountAfterFirstOpen } from "@/shared/overlays/use-overlay-param";
import { namedFieldErrorText } from "@/shared/forms/form-field";

const DeleteTokenDialog = lazyWithRetry(
  () => import("@/features/ecopa/components/delete-token-dialog"),
);

const TOKEN_MIN = 16;
const TOKEN_MAX = 512;
const FIELD = "api_token";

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
        editLabel={
          hasToken
            ? { text: t`Replace`, name: t`Replace API token` }
            : {
                text: t({ message: "Set", context: "Button that opens the API token form" }),
                name: t`Set API token`,
              }
        }
        extraAction={
          hasToken ? (
            <Button
              type="button"
              variant="destructive"
              aria-label={t`Delete API token`}
              onClick={() => setConfirmDelete(true)}
            >
              {t`Delete`}
            </Button>
          ) : null
        }
        summary={
          <SettingsSummary>
            <dt className="sr-only">{t`API token`}</dt>
            <dd>
              <SecretFlag set={hasToken} />
            </dd>
          </SettingsSummary>
        }
      >
        <ApiTokenForm hasToken={hasToken} onDone={() => setEditing(false)} />
      </SettingsSection>
      {deleteMounted ? (
        <Suspense fallback={null}>
          <DeleteTokenDialog open={confirmDelete} onOpenChange={setConfirmDelete} />
        </Suspense>
      ) : null}
    </>
  );
}

export function ApiTokenSkeleton() {
  const { t } = useLingui();
  return (
    <SettingsSection
      id="ecopa-token-heading"
      heading={t`API token`}
      editing={false}
      onEdit={undefined}
      pending
      summary={<SettingsSummarySkeleton />}
    >
      {null}
    </SettingsSection>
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
    const tokenToSendOnce = token;
    const clearSecretFromStateBeforeRequest = () => setToken("");
    clearSecretFromStateBeforeRequest();
    setShowInvalid(false);
    save.mutate(
      { data: { api_token: tokenToSendOnce } },
      {
        onSuccess: () => {
          onDone();
          toast.add({ type: "success", title: t`API token saved · Can’t be shown again` });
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
          <FieldErrorMessage id={errorId} messages={message ? [message] : []} reserve />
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
            <PendingLabel pending={save.isPending} pendingLabel={t`Saving…`}>
              {hasToken ? t`Replace token` : t`Save token`}
            </PendingLabel>
          </Button>
        </FormActions>
      </form>
    </div>
  );
}
