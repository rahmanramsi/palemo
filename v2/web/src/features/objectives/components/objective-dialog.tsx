// Lazy chunk: create (`?new=objective`) or edit (`?edit=<id>` / `?edit=objective`) an objective in a
// responsive dialog (UX §8.2). POST /objectives with an Idempotency-Key; PATCH with If-Match.
// Mission is required (server: 422 `mission_id`): the division's active missions; an objective whose
// mission was archived keeps showing it, marked "Archived", until another one is chosen.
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

/** Active missions "n · text"; plus the objective's archived mission while it is still chosen. */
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
  /** Preselected mission when creating (the list's `mission` filter). */
  missionId?: string | undefined;
  onClose: Close;
  onDirty: (dirty: boolean) => void;
}) {
  const { t } = useLingui();
  const division = useDivisionDetail(divisionId);
  const missionOptions = useMissionOptions(division.data, objective);
  const activeIds = (division.data?.missions ?? []).map((m) => m.id);
  // No active mission (a `?new=objective` link): the server answers 422 `mission_id`
  // `division_has_no_missions` ("Add a mission to this division first") instead of a bare "Choose".
  const noMissions = !objective && division.data !== undefined && activeIds.length === 0;
  // Create: the filtered mission, else the only one; edit: the objective's mission.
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
  const [baseline] = useState(() => ({
    name: objective?.name ?? "",
    description: objective?.description ?? "",
    mission_id: objective?.mission.id ?? "",
  }));
  const form = useForm({
    ...apiFormOptions,
    defaultValues: {
      name: objective?.name ?? "",
      description: objective?.description ?? "",
      mission_id: initialMission,
      // Create only: defaults to the page's year; next year can be planned from any year (J-K1).
      year: String(year),
    },
    validators: { onChange: noMissions ? objectiveFormSchemaNoMissions : objectiveFormSchema },
    onSubmitInvalid: errors.focusFirstInvalid,
    onSubmit: async ({ value }) => {
      errors.clear();
      const data = { name: value.name.trim(), description: textOrNull(value.description) };
      try {
        if (objective) {
          // Send only what the user changed since the dialog opened: after a 412 and "Load latest
          // version" the untouched fields still hold the old values and must not overwrite the
          // other person's change (`objective` then only supplies the new version).
          // Baseline = values when the dialog opened (defaultValues follow the refetched record).
          const start = baseline;
          const changes: { name?: string; description?: string | null; mission_id?: string } = {};
          if (data.name !== start.name.trim()) changes.name = data.name;
          if (data.description !== textOrNull(start.description)) {
            changes.description = data.description;
          }
          if (value.mission_id !== start.mission_id) changes.mission_id = value.mission_id;
          if (Object.keys(changes).length === 0) {
            onClose({ force: true });
            return;
          }
          // Non-empty (checked above), so it satisfies the "at least one field" union.
          await update(objective, changes as ObjectiveUpdate);
          // No toast: the new name and description show in the page behind (W-27, F-r6-032).
          onClose({ force: true });
        } else {
          const created = await create({
            ...data,
            division_id: divisionId,
            ...(value.mission_id ? { mission_id: value.mission_id } : {}),
            year: Number(value.year),
          });
          // No toast: the result is on screen (W-27, F-r4-069).
          form.reset();
          onDirty(false);
          // UX §8.2: after creating, open the objective to fill in its KPIs. The saved form is no
          // longer dirty, but the guard's state has not re-rendered yet: skip it for this navigation.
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
  // Mounted once with the loaded values; later refetches (412) only update the version.
  return <LoadedObjectiveForm objective={query.data} {...rest} />;
}

/** The edit form once its record is there: focus moves to the first field (useOverlayFormReady). */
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
  /** Edit this objective; omit to create one in `divisionId` (Year field defaults to `year`). */
  objectiveId?: string | undefined;
  divisionId?: string | undefined;
  year: number;
  /** Create: preselect this mission (the list's `mission` filter). */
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
