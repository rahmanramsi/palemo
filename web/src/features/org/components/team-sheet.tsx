import { Trans, useLingui } from "@lingui/react/macro";
import { useForm } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { isPreconditionRequiredError } from "@/api/client";
import type { TeamDetail } from "@/api/generated/model/teamDetail";
import type { UserSummary } from "@/api/generated/model/userSummary";
import { reportError } from "@/app/error-reporter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast-manager";
import { useRenameTeam, useSetTeamMembers } from "@/features/org/mutations";
import { fetchLatestTeam, useTeam } from "@/features/org/queries";
import { NAME_MAX, nameFormSchema } from "@/features/org/schemas";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { ApiForm } from "@/shared/forms/api-form";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { PeoplePicker } from "@/shared/pickers/people-picker";
import { sameIds } from "@/shared/pickers/same-ids";
import { FormField } from "@/shared/forms/form-field";
import { RequiredNote } from "@/shared/forms/required";
import { SubmitButton } from "@/shared/forms/submit-button";
import {
  apiFormOptions,
  useApiFormErrors,
  useUnsavedChanges,
} from "@/shared/forms/use-api-form-errors";
import { OverlayBody, OverlayFooter } from "@/shared/overlays/overlay-layout";
import { DetailSummary } from "@/shared/detail/detail-summary";
import { useFormat } from "@/shared/lib/format";
import { SideSheet } from "@/shared/overlays/side-sheet";

const MAX_MEMBERS = 500;

function TeamForm({
  team,
  onDirty,
  onSaved,
}: {
  team: TeamDetail;
  onDirty: (dirty: boolean) => void;
  onSaved: () => void;
}) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const errors = useApiFormErrors();
  const rename = useRenameTeam();
  const members = useSetTeamMembers();
  const [draft, setDraft] = useState<UserSummary[] | null>(null);
  const value = draft ?? team.members;
  const membersDirty = draft !== null && !sameIds(draft, team.members);
  const form = useForm({
    ...apiFormOptions,
    defaultValues: { name: team.name },
    validators: { onChange: nameFormSchema },
    onSubmitInvalid: errors.focusFirstInvalid,
    onSubmit: async ({ value: values }) => {
      errors.clear();
      if (value.length > MAX_MEMBERS) return;
      const name = values.name.trim();
      try {
        let current: TeamDetail = team;
        if (name !== team.name) current = await rename(current, name);
        if (membersDirty) {
          await members.save(
            current,
            value.map((p) => p.id),
          );
        }
        if (name !== team.name || membersDirty)
          toast.add({ type: "success", title: t`Team saved` });
        onSaved();
      } catch (e) {
        if (isPreconditionRequiredError(e)) reportError(e);
        errors.handleError(form, e);
      }
    },
  });
  const nameDirty = useUnsavedChanges(form, errors);
  const dirty = nameDirty || membersDirty;
  useEffect(() => onDirty(dirty), [dirty, onDirty]);

  return (
    <ApiForm form={form} formRef={errors.formRef} className="contents">
      <OverlayBody>
        <RequiredNote />
        <FormErrorAlert
          error={errors.error}
          unmappedFieldErrors={errors.unmappedFieldErrors}
          onLoadLatest={() => {
            errors.clear();
            void fetchLatestTeam(queryClient, team.id);
          }}
        />
        <form.Field name="name">
          {(field) => (
            <FormField field={field} label={t`Team name`} required>
              {(control) => (
                <Input
                  {...control}
                  autoComplete="off"
                  maxLength={NAME_MAX}
                  value={field.state.value}
                  onChange={(e) => field.handleChange(e.target.value)}
                  onBlur={field.handleBlur}
                />
              )}
            </FormField>
          )}
        </form.Field>
        <PeoplePicker
          label={t`Members`}
          description={t`Up to 500 members`}
          filters={{ division_id: team.division_id }}
          value={value}
          onValueChange={(next) => {
            errors.clear();
            setDraft(next);
          }}
          multiple
        />
      </OverlayBody>
      <OverlayFooter>
        <Button type="button" variant="outline" onClick={onSaved}>
          {t`Cancel`}
        </Button>
        <SubmitButton form={form} pendingLabel={t`Saving…`}>
          {t`Save team`}
        </SubmitButton>
      </OverlayFooter>
    </ApiForm>
  );
}

function ReadOnlyMembers({ team }: { team: TeamDetail }) {
  if (team.members.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        <Trans>No members yet</Trans>
      </p>
    );
  }
  return (
    <ul className="grid gap-1 text-sm">
      {team.members.map((m) => (
        <li key={m.id} className="break-words">
          {m.name}
        </li>
      ))}
    </ul>
  );
}

export default function TeamSheet({
  teamId,
  onClose,
  canManage,
}: {
  teamId: string | undefined;
  onClose: (options?: { force?: boolean }) => void;
  canManage: boolean;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const [shownId, setShownId] = useState(teamId);
  const [openFor, setOpenFor] = useState(teamId);
  const [dirty, setDirty] = useState(false);
  const [opening, setOpening] = useState(0);
  if (teamId !== openFor) {
    setOpenFor(teamId);
    if (teamId !== undefined) {
      setOpening((n) => n + 1);
      setShownId(teamId);
      setDirty(false);
    }
  }
  const query = useTeam(shownId);
  const team = query.data;

  return (
    <SideSheet
      open={teamId !== undefined}
      onClose={onClose}
      title={team?.name ?? t`Team`}
      dirty={canManage && dirty}
    >
      {query.isPending ? (
        <OverlayBody>
          <div className="grid gap-4">
            <SkeletonBlock className="h-24 rounded-xl" />
            <SkeletonBlock className="h-32 rounded-xl" />
            <LoadingStatus />
          </div>
        </OverlayBody>
      ) : !team ? (
        <OverlayBody>
          <ErrorState
            title={t`Team couldn’t be loaded`}
            error={query.error}
            onRetry={() => void query.refetch()}
          />
        </OverlayBody>
      ) : canManage ? (
        <TeamForm
          key={`${team.id}-${opening}`}
          team={team}
          onDirty={setDirty}
          onSaved={() => onClose({ force: true })}
        />
      ) : (
        <OverlayBody>
          <DetailSummary
            facts={[
              {
                label: t`Members`,
                value: (
                  <span className="font-numeric tabular-nums">
                    {format.number(team.members.length)}
                  </span>
                ),
              },
            ]}
          >
            <ReadOnlyMembers team={team} />
          </DetailSummary>
        </OverlayBody>
      )}
    </SideSheet>
  );
}
