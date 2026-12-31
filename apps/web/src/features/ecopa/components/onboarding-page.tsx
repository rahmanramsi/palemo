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
import { homeFor } from "@/app/shell/shell-model";
import { meQueryOptions, viewRole } from "@/app/session";
import { removeUserQueries } from "@/app/session-cache";
import { BrandMark } from "@/app/shell/brand-mark";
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

const NAME_MAX = 200;
const workspaceSchema = z.object({ name: z.string().trim().min(1).max(NAME_MAX) });

export function OnboardingWorkspacePage() {
  const { t } = useLingui();
  const navigate = useNavigate();
  const onboarding = useGetEcopaOnboarding({
    query: { retry: false, staleTime: Infinity, refetchOnWindowFocus: false },
  });
  const expired = isUnauthenticatedError(onboarding.error);

  useEffect(() => {
    if (expired)
      void navigate({ to: "/login", search: { error: "onboarding_expired" }, replace: true });
  }, [expired, navigate]);

  return (
    <div className="grid min-h-dvh pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)]">
      <main
        id="main"
        className="grid items-start justify-items-center px-4 py-16 md:items-center md:pt-0"
      >
        <div className="grid w-full max-w-sm gap-5 rounded-lg border bg-card p-6">
          <div className="grid gap-3">
            <BrandMark />
            <h1 className="text-2xl font-semibold tracking-[-0.015em]">{t`Set up organization`}</h1>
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
              title={t`No permission to set up the organization`}
              message={t`Set up by the Ecopa organization owner`}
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
      const usedUpOnboardingKeyStillObservedByThisPage = getGetEcopaOnboardingQueryKey();
      removeUserQueries(queryClient, [usedUpOnboardingKeyStillObservedByThisPage]);
      queryClient.setQueryData(meQueryOptions.queryKey, me);
      await router.navigate({ ...homeFor(viewRole(me)), replace: true });
      queryClient.removeQueries({
        queryKey: usedUpOnboardingKeyStillObservedByThisPage,
        exact: true,
      });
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
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-1.5 text-sm">
        <dt className="text-muted-foreground">{t`Organization in Ecopa`}</dt>
        <dd className="font-medium [overflow-wrap:anywhere]">{organizationName}</dd>
        <dt className="text-muted-foreground">{t`Role`}</dt>
        <dd className="font-medium">{t`Admin`}</dd>
      </dl>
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
