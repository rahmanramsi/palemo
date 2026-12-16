import { useLingui } from "@lingui/react/macro";
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useForm } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";

import { useOpening } from "@/shared/overlays/use-opening";

import type { Division } from "@/api/generated/model/division";
import type { ObjectiveDetail } from "@/api/generated/model/objectiveDetail";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { ObjectiveUpdate } from "@/api/generated/model/objectiveUpdate";
import { useCreateObjective, useUpdateObjective } from "@/features/objectives/mutations";
import { missionLabel } from "@/features/objectives/missions";
import { yearOptions } from "@/features/objectives/year";
import {
  fetchLatestObjective,
  useDivisionDetail,
  useObjective,
} from "@/features/objectives/queries";
import {
  DESCRIPTION_MAX,
  NAME_MAX,
  objectiveFormSchema,
  objectiveFormSchemaNoMissions,
  textOrNull,
} from "@/features/objectives/schemas";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { ApiForm } from "@/shared/forms/api-form";
import { CheckboxField } from "@/shared/forms/checkbox-field";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { FormField } from "@/shared/forms/form-field";
import { LengthCounter } from "@/shared/forms/length-counter";
import { RequiredNote } from "@/shared/forms/required";
import {
  SearchableSelectControl,
  SelectControl,
  type SelectOption,
} from "@/shared/forms/select-field";
import { SubmitButton } from "@/shared/forms/submit-button";
import { apiFormOptions, useApiFormErrors } from "@/shared/forms/use-api-form-errors";
import { OverlayBody, OverlayFooter } from "@/shared/overlays/overlay-layout";
import { useOverlayFormReady } from "@/shared/overlays/form-ready";
import { ResponsiveDialog } from "@/shared/overlays/responsive-dialog";
import { skipNextDiscardGuard } from "@/shared/overlays/use-overlay-param";

type Close = (options?: { force?: boolean }) => void;

function useMissionOptions(
  division: Division | undefined,
  objective: ObjectiveDetail | undefined,
): SelectOption[] {
  const { i18n } = useLinguiRuntime();
  const active = (division?.missions ?? []).map((m) => ({
    value: m.id,
    label: missionLabel(i18n, m),
  }));
  const current = objective?.mission;
  if (current && !active.some((o) => o.value === current.id))
    active.push({ value: current.id, label: missionLabel(i18n, current) });
  return active;
}

function ObjectiveForm({
  objective,
  divisionId,
  year,
  missionId,
  onClose,
  onDirty,
}: {
  objective: ObjectiveDetail | undefined;
  divisionId: string;
  year: number;
  missionId?: string | undefined;
  onClose: Close;
  onDirty: (dirty: boolean) => void;
}) {
  const { t } = useLingui();
  const division = useDivisionDetail(divisionId);
  const missionOptions = useMissionOptions(division.data, objective);
  const activeIds = (division.data?.missions ?? []).map((m) => m.id);
  const noMissions = !objective && division.data !== undefined && activeIds.length === 0;
  const initialMission =
    objective?.mission.id ??
    (missionId && activeIds.includes(missionId)
      ? missionId
      : activeIds.length === 1
        ? (activeIds[0] ?? "")
        : "");
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const errors = useApiFormErrors();
  const create = useCreateObjective();
  const update = useUpdateObjective();
  const [valuesWhenOpened] = useState(() => ({
    name: objective?.name ?? "",
    description: objective?.description ?? "",
    mission_id: objective?.mission.id ?? "",
    review_required: objective?.review_required ?? false,
  }));
  const form = useForm({
    ...apiFormOptions,
    defaultValues: {
      name: objective?.name ?? "",
      description: objective?.description ?? "",
      mission_id: initialMission,
      year: String(year),
      review_required: objective?.review_required ?? false,
    },
    validators: { onChange: noMissions ? objectiveFormSchemaNoMissions : objectiveFormSchema },
    onSubmitInvalid: errors.focusFirstInvalid,
    onSubmit: async ({ value }) => {
      errors.clear();
      const data = { name: value.name.trim(), description: textOrNull(value.description) };
      try {
        if (objective) {
          const start = valuesWhenOpened;
          const changes: {
            name?: string;
            description?: string | null;
            mission_id?: string;
            review_required?: boolean;
          } = {};
          if (data.name !== start.name.trim()) changes.name = data.name;
          if (data.description !== textOrNull(start.description)) {
            changes.description = data.description;
          }
          if (value.mission_id !== start.mission_id) changes.mission_id = value.mission_id;
          if (value.review_required !== start.review_required) {
            changes.review_required = value.review_required;
          }
          if (Object.keys(changes).length === 0) {
            onClose({ force: true });
            return;
          }
          await update(objective, changes as ObjectiveUpdate);
          onClose({ force: true });
        } else {
          const created = await create({
            ...data,
            division_id: divisionId,
            ...(value.mission_id ? { mission_id: value.mission_id } : {}),
            year: Number(value.year),
            review_required: value.review_required,
          });
          form.reset();
          onDirty(false);
          skipNextDiscardGuard();
          void navigate({ to: "/objectives/$objectiveId", params: { objectiveId: created.id } });
        }
      } catch (e) {
        errors.handleError(form, e);
      }
    },
    listeners: {
      ...apiFormOptions.listeners,
      onChange: (props) => {
        apiFormOptions.listeners.onChange(props);
        onDirty(props.formApi.state.isDirty);
      },
    },
  });

  return (
    <ApiForm form={form} formRef={errors.formRef} className="contents">
      <OverlayBody>
        <RequiredNote />
        <FormErrorAlert
          error={errors.error}
          unmappedFieldErrors={errors.unmappedFieldErrors}
          {...(objective
            ? {
                onLoadLatest: () => {
                  errors.clear();
                  void fetchLatestObjective(queryClient, objective.id);
                },
              }
            : {})}
        />
        <form.Field name="name">
          {(field) => (
            <FormField field={field} label={t`Objective name`} required>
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
        {objective ? null : (
          <form.Field name="year">
            {(field) => (
              <FormField field={field} label={t`Year`} required choice>
                {(control) => (
                  <SelectControl
                    {...control}
                    numeric
                    value={field.state.value}
                    options={yearOptions(year).map((y) => ({ value: String(y), label: String(y) }))}
                    onValueChange={(value) => field.handleChange(value ?? String(year))}
                    onBlur={field.handleBlur}
                  />
                )}
              </FormField>
            )}
          </form.Field>
        )}
        <form.Field name="mission_id">
          {(field) => (
            <FormField field={field} label={t`Mission`} required choice>
              {(control) => (
                <SearchableSelectControl
                  {...control}
                  value={field.state.value}
                  options={missionOptions}
                  loading={division.isPending}
                  placeholder={t`Choose a mission`}
                  onValueChange={(value) => field.handleChange(value ?? "")}
                  onBlur={field.handleBlur}
                />
              )}
            </FormField>
          )}
        </form.Field>
        <form.Field name="description">
          {(field) => (
            <FormField
              field={field}
              label={t`Description`}
              description={<LengthCounter field={field} max={DESCRIPTION_MAX} />}
            >
              {(control) => (
                <Textarea
                  {...control}
                  size="md"
                  maxLength={DESCRIPTION_MAX}
                  value={field.state.value}
                  onChange={(e) => field.handleChange(e.target.value)}
                  onBlur={field.handleBlur}
                />
              )}
            </FormField>
          )}
        </form.Field>
        <form.Field name="review_required">
          {(field) => (
            <CheckboxField
              field={field}
              label={t`Require review for tasks`}
              help={objective ? t`Applies to tasks added afterwards` : undefined}
            />
          )}
        </form.Field>
      </OverlayBody>
      <OverlayFooter>
        <Button type="button" variant="outline" onClick={() => onClose()}>
          {t`Cancel`}
        </Button>
        <SubmitButton form={form} pendingLabel={t`Saving…`}>
          {objective ? t`Save objective` : t`Create objective`}
        </SubmitButton>
      </OverlayFooter>
    </ApiForm>
  );
}

function EditLoader({
  objectiveId,
  ...rest
}: {
  objectiveId: string;
  onClose: Close;
  onDirty: (d: boolean) => void;
}) {
  const { t } = useLingui();
  const query = useObjective(objectiveId);
  if (query.isPending)
    return (
      <OverlayBody>
        <SkeletonBlock className="h-16 rounded-lg" />
        <SkeletonBlock className="h-32 rounded-lg" />
        <LoadingStatus />
      </OverlayBody>
    );
  if (!query.data)
    return (
      <OverlayBody>
        <ErrorState
          title={t`Objective couldn’t be loaded`}
          error={query.error}
          onRetry={() => void query.refetch()}
        />
      </OverlayBody>
    );
  return <LoadedObjectiveForm objective={query.data} {...rest} />;
}

function LoadedObjectiveForm({
  objective,
  ...rest
}: {
  objective: ObjectiveDetail;
  onClose: Close;
  onDirty: (d: boolean) => void;
}) {
  useOverlayFormReady();
  return (
    <ObjectiveForm
      objective={objective}
      divisionId={objective.division_id}
      year={objective.year}
      {...rest}
    />
  );
}

export default function ObjectiveDialog({
  open,
  onClose,
  objectiveId,
  divisionId,
  year,
  missionId,
}: {
  open: boolean;
  onClose: Close;
  objectiveId?: string | undefined;
  divisionId?: string | undefined;
  year: number;
  missionId?: string | undefined;
}) {
  const { t } = useLingui();
  const { dirty, setDirty, opening } = useOpening(open);
  return (
    <ResponsiveDialog
      open={open}
      onClose={onClose}
      title={objectiveId ? t`Edit objective` : t`Create objective`}
      dirty={dirty}
    >
      {objectiveId ? (
        <EditLoader
          key={`${objectiveId}-${opening}`}
          objectiveId={objectiveId}
          onClose={onClose}
          onDirty={setDirty}
        />
      ) : divisionId ? (
        <ObjectiveForm
          key={opening}
          objective={undefined}
          divisionId={divisionId}
          year={year}
          missionId={missionId}
          onClose={onClose}
          onDirty={setDirty}
        />
      ) : null}
    </ResponsiveDialog>
  );
}
