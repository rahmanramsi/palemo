// Workspace onboarding, case 2 (W9, ECOPA.md §5): the Organization Owner of an Ecopa organization
// without a workspace lands here after the callback, holding the HttpOnly single-use onboarding
// cookie (15 min). Outside the `_app` guard (no session yet), so it provides its own <main>.
// GET /auth/ecopa/onboarding → organization name; POST …/onboarding/workspace {name} with an
// Idempotency-Key reused on retry → 201 Me + session → home.
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { Trans, useLingui } from "@lingui/react/macro";
import { useForm } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { CircleAlertIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { z } from "zod";

import { isApiError, isUnauthenticatedError } from "@/api/client";
import {
  getGetEcopaOnboardingQueryKey,
  useCreateEcopaWorkspace,
  useGetEcopaOnboarding,
} from "@/api/generated/endpoints/ecopa/ecopa";
import type { EcopaOnboarding } from "@/api/generated/model/ecopaOnboarding";
import type { Me } from "@/api/generated/model/me";
import { problemMessage } from "@/api/problem-messages";
import { homeFor } from "@/app/navigation";
import { meQueryOptions } from "@/app/session";
import { removeUserQueries } from "@/app/session-cache";
import { BrandMark } from "@/app/shell/brand-mark";
import { LanguageMenu, ThemeMenu } from "@/app/shell/lazy-preference-menus";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ecopaSignInUrl } from "@/features/ecopa/return-to";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { ApiForm } from "@/shared/forms/api-form";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { FormField } from "@/shared/forms/form-field";
import { RequiredNote } from "@/shared/forms/required";
import { SubmitButton } from "@/shared/forms/submit-button";
import { apiFormOptions, useApiFormErrors } from "@/shared/forms/use-api-form-errors";
import { useIdempotentAction } from "@/shared/forms/use-idempotency-key";

/** Contract: EcopaWorkspaceCreate.name 1–200 (trimmed by the server too). */
const NAME_MAX = 200;
const workspaceSchema = z.object({ name: z.string().trim().min(1).max(NAME_MAX) });

export function OnboardingWorkspacePage() {
  const { t } = useLingui();
  const navigate = useNavigate();
  const onboarding = useGetEcopaOnboarding({
    query: { retry: false, staleTime: Infinity, refetchOnWindowFocus: false },
  });
  const expired = isUnauthenticatedError(onboarding.error);

  // No (or an expired/used) onboarding cookie: back to sign-in with an explanation.
  useEffect(() => {
    if (expired)
      void navigate({ to: "/login", search: { error: "onboarding_expired" }, replace: true });
  }, [expired, navigate]);

  return (
    <div className="grid min-h-dvh grid-rows-[auto_1fr] pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)]">
      <div className="flex justify-end gap-1 p-3">
        <LanguageMenu />
        <ThemeMenu />
      </div>
      {/* Phones: card at the top, so a taller loaded state grows downward without moving it (CLS). */}
      <main
        id="main"
        className="grid items-start justify-items-center px-4 pt-4 pb-16 md:items-center md:pt-0"
      >
        <div className="grid w-full max-w-md gap-5 rounded-xl border bg-card p-6 shadow-popover md:p-8">
          <div className="grid gap-3">
            <BrandMark />
            <h1 className="text-[clamp(1.75rem,3vw,2.25rem)] font-bold tracking-[-0.02em]">
              {t`Set up organization`}
            </h1>
          </div>
          {onboarding.isPending || expired ? (
            <div className="grid gap-4">
              <SkeletonBlock className="h-5 w-4/5" />
              <SkeletonBlock className="h-16" />
              <SkeletonBlock className="h-10 pointer-coarse:h-11" />
              <LoadingStatus />
            </div>
          ) : onboarding.error ? (
            <ErrorState error={onboarding.error} onRetry={() => void onboarding.refetch()} />
          ) : onboarding.data.can_create_workspace ? (
            <WorkspaceForm onboarding={onboarding.data} />
          ) : (
            <SignInAgain
              title={t`You can’t set up this organization`}
              message={t`Only the Ecopa organization owner can set it up in Palemo. Ask them to sign in first.`}
            />
          )}
        </div>
      </main>
    </div>
  );
}

function WorkspaceForm({ onboarding }: { onboarding: EcopaOnboarding }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const queryClient = useQueryClient();
  const router = useRouter();
  const errors = useApiFormErrors();
  const create = useCreateEcopaWorkspace();
  // 403 workspace_not_ready / 409 workspace_already_linked: this setup can't continue; sign in again.
  const [blocked, setBlocked] = useState<unknown>(undefined);
  const submit = useIdempotentAction((name: string, key) =>
    create.mutateAsync({ data: { name }, headers: { "Idempotency-Key": key } }),
  );
  const organizationName = onboarding.organization_name;

  const form = useForm({
    ...apiFormOptions,
    defaultValues: { name: organizationName.slice(0, NAME_MAX) },
    validators: { onChange: workspaceSchema },
    onSubmitInvalid: errors.focusFirstInvalid,
    onSubmit: async ({ value }) => {
      errors.clear();
      let me: Me;
      try {
        me = await submit(value.name.trim());
      } catch (e) {
        if (isUnauthenticatedError(e)) {
          await router.navigate({
            to: "/login",
            search: { error: "onboarding_expired" },
            replace: true,
          });
          return;
        }
        if (isApiError(e) && (e.status === 403 || e.status === 409)) {
          setBlocked(e);
          return;
        }
        errors.handleError(form, e);
        return;
      }
      // The new session belongs to the new workspace: nothing cached before may survive. The
      // onboarding query is still observed by this page and its one-time cookie is used up: removing
      // it now would refetch → 401 → "expired" (W5 SSO E2E F1). Drop it after leaving the page.
      const onboardingKey = getGetEcopaOnboardingQueryKey();
      removeUserQueries(queryClient, [onboardingKey]);
      queryClient.setQueryData(meQueryOptions.queryKey, me);
      await router.navigate({ ...homeFor(me.role), replace: true });
      queryClient.removeQueries({ queryKey: onboardingKey, exact: true });
    },
  });

  if (blocked !== undefined)
    return (
      <SignInAgain
        title={t`The organization can’t be set up here`}
        message={i18n._(problemMessage(blocked))}
      />
    );

  return (
    <ApiForm form={form} formRef={errors.formRef} className="grid gap-4">
      <p className="text-sm text-muted-foreground">
        <Trans>
          Create <strong className="text-foreground">{organizationName}</strong> in Palemo. You
          become its admin.
        </Trans>
      </p>
      <RequiredNote />
      <FormErrorAlert error={errors.error} unmappedFieldErrors={errors.unmappedFieldErrors} />
      <form.Field name="name">
        {(field) => (
          <FormField field={field} label={t`Organization name`} required>
            {(control) => (
              <Input
                {...control}
                autoComplete="organization"
                maxLength={NAME_MAX}
                value={field.state.value}
                onChange={(e) => field.handleChange(e.target.value)}
                onBlur={field.handleBlur}
              />
            )}
          </FormField>
        )}
      </form.Field>
      <SubmitButton form={form} size="lg" pendingLabel={t`Creating organization…`}>
        {t`Create organization`}
      </SubmitButton>
    </ApiForm>
  );
}

function SignInAgain({ title, message }: { title: string; message: string }) {
  return (
    <div className="grid gap-4">
      <Alert role="alert">
        <CircleAlertIcon aria-hidden="true" />
        <AlertTitle>{title}</AlertTitle>
        <AlertDescription>{message}</AlertDescription>
      </Alert>
      <a href={ecopaSignInUrl(undefined)} className={buttonVariants({ size: "lg" })}>
        <Trans>Sign in with Ecopa again</Trans>
      </a>
    </div>
  );
}
