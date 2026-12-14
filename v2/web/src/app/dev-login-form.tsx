// Development sign-in (POST /auth/dev-login, only served when APP_ENV=development). Imported only
// behind `import.meta.env.DEV` in routes/login.tsx, so production builds contain none of it.
// Like dev-preview.tsx, its labels are plain English (not Lingui messages) so no dev-only text
// reaches the production catalogs; API errors still go through the shared problem-message map.
import { Collapsible } from "@base-ui/react/collapsible";
import { useLingui } from "@lingui/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { ChevronDownIcon, ChevronRightIcon } from "lucide-react";
import { Fragment, useId, useState, type FormEvent } from "react";

import { isApiError } from "@/api/client";
import { devLogin } from "@/api/generated/endpoints/session/session";
import type { Me } from "@/api/generated/model/me";
import { fieldErrorMessage } from "@/api/field-messages";
import { problemMessage } from "@/api/problem-messages";
import { homeFor } from "@/app/navigation";
import { safeRedirectPath } from "@/app/redirect";
import { meQueryOptions } from "@/app/session";
import { removeUserQueries } from "@/app/session-cache";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

const EMAIL_MAX = 254; // DevLoginRequest.email maxLength

type DevAccount = { label: string; email: string };

// Deterministic accounts from `make seed-dev` (v2/api). PT Bumi is the second tenant, for
// tenant-isolation checks.
const DEV_ACCOUNT_GROUPS: ReadonlyArray<{ org: string; accounts: readonly DevAccount[] }> = [
  {
    org: "Palemo Dev",
    accounts: [
      { label: "Platform owner", email: "platform-owner@palemo.test" },
      { label: "Admin", email: "admin@palemo.test" },
      { label: "Manager", email: "manager@palemo.test" },
      { label: "Supervisor", email: "supervisor@palemo.test" },
      { label: "Staff", email: "staff@palemo.test" },
    ],
  },
  {
    org: "PT Bumi",
    accounts: [
      { label: "Admin", email: "owner-b@palemo.test" },
      { label: "Staff", email: "member-b@palemo.test" },
    ],
  },
];

type SignInRequest = { email: string; source: "menu" | "email"; label?: string };

export default function DevLoginForm({ redirectTo }: { redirectTo: string | undefined }) {
  const { i18n } = useLingui();
  const queryClient = useQueryClient();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const emailId = useId();

  const signIn = useMutation({
    mutationFn: (request: SignInRequest) => devLogin({ email: request.email }),
    onSuccess: async (me: Me) => {
      // Nothing cached for a previous user may survive into this session (spec 05).
      removeUserQueries(queryClient);
      queryClient.setQueryData(meQueryOptions.queryKey, me);
      const target = safeRedirectPath(redirectTo);
      if (target) await router.navigate({ href: target, replace: true });
      else await router.navigate({ ...homeFor(me.role), replace: true });
    },
  });

  const error = signIn.error;
  const apiError = isApiError(error) ? error : null;
  const fromMenu = signIn.variables?.source === "menu";
  const emailErrors =
    !fromMenu && apiError ? apiError.errors.filter((e) => e.field === "email") : [];
  const accountMissing =
    fromMenu && (apiError?.errors.some((e) => e.code === "login_failed") ?? false);
  const pendingMenuLabel = signIn.isPending && fromMenu ? signIn.variables?.label : undefined;

  function signInAs(account: DevAccount, org: string) {
    if (signIn.isPending) return;
    signIn.mutate({ email: account.email, source: "menu", label: `${org} ${account.label}` });
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (signIn.isPending) return;
    signIn.mutate({ email: email.trim(), source: "email" });
  }

  return (
    <div className="grid gap-4">
      {error && emailErrors.length === 0 ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription>
            {accountMissing ? (
              <>
                Account not found. Run <code>make seed-dev</code> in v2/api.
              </>
            ) : (
              i18n._(problemMessage(error))
            )}
            {apiError?.requestId ? (
              <span className="mt-1 block text-xs">
                Request ID:{" "}
                <code className="font-numeric break-all select-all">{apiError.requestId}</code>
              </span>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}

      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button size="lg" className="w-full justify-between" />}
          disabled={signIn.isPending}
          aria-busy={signIn.isPending || undefined}
        >
          {pendingMenuLabel ? `Signing in as ${pendingMenuLabel}…` : "Sign in as…"}
          <ChevronDownIcon aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          {DEV_ACCOUNT_GROUPS.map((group, index) => (
            <Fragment key={group.org}>
              {index > 0 ? <DropdownMenuSeparator /> : null}
              <DropdownMenuGroup>
                <DropdownMenuLabel>{group.org}</DropdownMenuLabel>
                {group.accounts.map((account) => (
                  <DropdownMenuItem
                    key={account.email}
                    onClick={() => signInAs(account, group.org)}
                    className="flex-col items-start gap-0"
                  >
                    <span>{account.label}</span>
                    <span className="text-xs text-muted-foreground">{account.email}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            </Fragment>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <Collapsible.Root defaultOpen={emailErrors.length > 0}>
        <Collapsible.Trigger
          render={
            <Button
              variant="ghost"
              size="sm"
              className="group/other -ml-2.5 justify-start text-muted-foreground"
            />
          }
        >
          <ChevronRightIcon
            aria-hidden="true"
            className="transition-transform duration-100 group-data-[panel-open]/other:rotate-90 motion-reduce:transition-none"
          />
          Other email
        </Collapsible.Trigger>
        <Collapsible.Panel>
          <form onSubmit={onSubmit} className="grid gap-4 pt-3">
            <p className="text-xs text-muted-foreground">
              <span aria-hidden="true">*</span> required
            </p>
            <Field data-invalid={emailErrors.length > 0 || undefined}>
              <FieldLabel htmlFor={emailId}>
                <span>
                  Email
                  <span aria-hidden="true"> *</span>
                  <span className="sr-only"> (required)</span>
                </span>
              </FieldLabel>
              <Input
                id={emailId}
                name="email"
                type="email"
                inputMode="email"
                autoComplete="username"
                enterKeyHint="go"
                spellCheck={false}
                autoCapitalize="none"
                required
                minLength={3}
                maxLength={EMAIL_MAX}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                aria-invalid={emailErrors.length > 0 || undefined}
              />
              <FieldError
                errors={emailErrors.map((e) => ({ message: i18n._(fieldErrorMessage(e.code)) }))}
              />
            </Field>
            <Button
              type="submit"
              variant="outline"
              disabled={signIn.isPending}
              aria-busy={signIn.isPending || undefined}
            >
              {signIn.isPending && !fromMenu ? "Signing in…" : "Sign in"}
            </Button>
          </form>
        </Collapsible.Panel>
      </Collapsible.Root>
    </div>
  );
}
