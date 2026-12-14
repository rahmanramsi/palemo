// Lazy chunk: the one "New task" dialog (UX §8.2: title, due date, assignee; the division from the
// parent or /me, a field only when there is a choice), opened from My work (`?new=task[&division_id=]`,
// standalone), a project (`?new=task`) and a KPI (`?task=<kpi id>`). POST /tasks with an
// Idempotency-Key. The division comes from the parent, or the user picks one for a standalone task.
// The form lives in this component next to ResponsiveDialog, so the "Discard changes?" guard reads
// its dirty state directly; the form resets after the dialog has finished closing.
import { useLingui } from "@lingui/react/macro";
import { useForm, useStore } from "@tanstack/react-form";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, type RefObject } from "react";

import type { TaskPriority } from "@/api/generated/model/taskPriority";
import type { UserSummary } from "@/api/generated/model/userSummary";
import { useSession } from "@/app/session";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast-manager";
import { ErrorState } from "@/shared/async/error-state";
import { SkeletonBlock } from "@/shared/async/skeletons";
import { ApiForm } from "@/shared/forms/api-form";
import { DateField } from "@/shared/pickers/date-field";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { FormField } from "@/shared/forms/form-field";
import { RequiredNote } from "@/shared/forms/required";
import { SubmitButton } from "@/shared/forms/submit-button";
import {
  apiFormOptions,
  useApiFormErrors,
  useUnsavedChanges,
} from "@/shared/forms/use-api-form-errors";
import { defaultDivisionId, divisionsWhere, useDivisionLookup } from "@/shared/lookups/divisions";
import { OverlayBody, OverlayFooter } from "@/shared/overlays/overlay-layout";
import { ResponsiveDialog } from "@/shared/overlays/responsive-dialog";
import { skipNextDiscardGuard } from "@/shared/overlays/use-overlay-param";
import { PeoplePicker } from "@/shared/pickers/people-picker";
import { DivisionField, ParentSummary } from "@/shared/tasks/create-task-fields";
import { useCreateTask } from "@/shared/tasks/mutations";
import { TASK_TITLE_MAX, taskCreateFormSchema, textOrNull } from "@/shared/tasks/schema";
import type { TaskParent } from "@/shared/tasks/task-parent";

type Close = (options?: { force?: boolean }) => void;

export default function CreateTaskDialog({
  parent,
  open,
  onClose,
  finalFocus,
}: {
  parent: TaskParent;
  open: boolean;
  onClose: Close;
  /** The page's "Create task" button: focus returns there after closing (F-7, F-r7-062). */
  finalFocus?: RefObject<HTMLElement | null>;
}) {
  const { t } = useLingui();
  const { me } = useSession();
  const errors = useApiFormErrors();
  const submit = useCreateTask();
  const divisions = useDivisionLookup();
  const standalone = parent.kind === "standalone";
  const navigate = useNavigate();

  // Standalone: `Division.permissions.can_create_task` (display only; POST /tasks re-checks).
  const options =
    standalone && divisions.data ? divisionsWhere(divisions.data.options, "can_create_task") : [];
  // Divisions where the signed-in person may be the assignee: team membership or, for a
  // supervisor, the divisions they supervise (contract TaskAssigneeInDivision; 422
  // assignee_not_in_division otherwise). A task created from My work defaults to oneself there, so
  // it lands in My work (F-r5-034).
  const ownDivisionIds = [
    ...new Set([...(me?.member_division_ids ?? []), ...(me?.supervised_division_ids ?? [])]),
  ];
  const memberOf = new Set(ownDivisionIds);
  // The division shown and sent while the user has not picked one (IA-26, §8.2 "Divisi default
  // dari /me"): the parent's, else the URL's (when allowed), else the only one, else the home one.
  const fallbackDivision = !standalone
    ? parent.divisionId
    : defaultDivisionId(options, me, parent.divisionId);

  const form = useForm({
    ...apiFormOptions,
    defaultValues: {
      title: "",
      description: "",
      division_id: "",
      priority: "normal" as TaskPriority,
      // Set from the division below (a standalone task is usually one's own); KPI/project tasks
      // start unassigned.
      assignee: null as UserSummary | null,
      start_date: "",
      due_date: "",
    },
    validators: { onChange: taskCreateFormSchema(standalone && !fallbackDivision) },
    onSubmitInvalid: errors.focusFirstInvalid,
    onSubmit: async ({ value }) => {
      errors.clear();
      // Built before `try`: the React Compiler skips value blocks (||, ?:, ?.) inside try/catch.
      const body = {
        division_id: value.division_id || fallbackDivision,
        ...(parent.kind === "kpi" ? { kpi_id: parent.id } : {}),
        ...(parent.kind === "project" ? { project_id: parent.id } : {}),
        title: value.title.trim(),
        description: textOrNull(value.description),
        priority: value.priority,
        assignee_id: value.assignee?.id ?? null,
        start_date: value.start_date || null,
        due_date: value.due_date || null,
      };
      // A standalone task assigned to someone else (or to no one) appears in no list of the
      // creator: open it instead (F-r4-017), replacing the dialog's history entry so Back returns
      // to My work. One's own task may land outside the open My work tab (no due date, another
      // week): the toast offers the way to it. Project/KPI tasks appear in the list behind the
      // dialog.
      const mine = Boolean(me) && body.assignee_id === me?.user.id;
      try {
        const task = await submit(body);
        const title = task.title;
        if (standalone && !mine) {
          toast.add({ type: "success", title: t`Task “${title}” created` });
          skipNextDiscardGuard();
          void navigate({ to: "/tasks/$taskId", params: { taskId: task.id }, replace: true });
          return;
        }
        toast.add({
          type: "success",
          title: t`Task “${title}” created`,
          ...(standalone
            ? {
                timeout: 8000,
                actionProps: {
                  children: t`Open task`,
                  onClick: () =>
                    void navigate({ to: "/tasks/$taskId", params: { taskId: task.id } }),
                },
              }
            : {}),
        });
        onClose({ force: true });
      } catch (e) {
        errors.handleError(form, e, { assignee_id: "assignee" });
      }
    },
  });
  const dirty = useUnsavedChanges(form, errors);
  const pickedDivision = useStore(form.store, (s) => s.values.division_id);
  const division = pickedDivision || fallbackDivision;
  const divisionName = !standalone ? divisions.data?.byId.get(parent.divisionId)?.name : undefined;
  const assigneeDivisionName = division ? divisions.data?.byId.get(division)?.name : undefined;

  // F-6: the assignee must be a member of the division. A standalone task starts as one's own only
  // when one is a member of its division; a picked person who is not a member of a newly chosen
  // division is cleared (their `division_ids` come with every /people option).
  const selfMember = Boolean(division) && memberOf.has(division);
  useEffect(() => {
    if (!standalone || !open) return;
    const current = form.getFieldValue("assignee");
    if (!form.getFieldMeta("assignee")?.isDirty) {
      const next: UserSummary | null =
        selfMember && me
          ? {
              id: me.user.id,
              name: me.user.name,
              division_ids: [...me.member_division_ids, ...me.supervised_division_ids],
            }
          : null;
      if ((current?.id ?? null) !== (next?.id ?? null))
        form.setFieldValue("assignee", next, { dontUpdateMeta: true });
    } else if (current && division && !(current.division_ids ?? []).includes(division)) {
      // A /people item without `division_ids` has none the caller may read (contract: `[]`).
      form.setFieldValue("assignee", null);
    }
  }, [standalone, open, division, selfMember, me, form]);
  const divisionsLoading = standalone && divisions.isPending;
  const noDivision = standalone && divisions.isSuccess && options.length === 0;

  let divisionField = null;
  if (standalone) {
    if (divisions.error) {
      divisionField = (
        <ErrorState error={divisions.error} onRetry={() => void divisions.refetch()} />
      );
    } else if (divisionsLoading) {
      divisionField = <SkeletonBlock className="h-14 rounded-lg" />;
    } else {
      divisionField = (
        <form.Field name="division_id">
          {(field) => <DivisionField field={field} options={options} fallback={fallbackDivision} />}
        </form.Field>
      );
    }
  }

  return (
    <ResponsiveDialog
      open={open}
      onClose={onClose}
      // Fresh form on the next opening (after the exit animation, so the fields do not blank out).
      onClosed={() => {
        form.reset();
        errors.clear();
      }}
      title={t`Create task`}
      dirty={dirty}
      {...(finalFocus ? { finalFocus } : {})}
      className="sm:max-w-xl"
    >
      <ApiForm form={form} formRef={errors.formRef} className="contents">
        <OverlayBody>
          <ParentSummary target={parent} divisionName={divisionName} />
          <RequiredNote />
          <FormErrorAlert error={errors.error} unmappedFieldErrors={errors.unmappedFieldErrors} />
          <form.Field name="title">
            {(field) => (
              <FormField field={field} label={t`Title`} required>
                {(control) => (
                  <Input
                    {...control}
                    autoComplete="off"
                    dir="auto"
                    maxLength={TASK_TITLE_MAX}
                    value={field.state.value}
                    onChange={(e) => field.handleChange(e.target.value)}
                    onBlur={field.handleBlur}
                  />
                )}
              </FormField>
            )}
          </form.Field>
          {divisionField}
          <form.Field name="assignee">
            {(field) => (
              <FormField
                choice
                field={field}
                label={t`Assignee`}
                // Names the division so the fix is clear (422 assignee_not_in_division).
                description={
                  assigneeDivisionName
                    ? t`Members of ${assigneeDivisionName} only`
                    : t`Division members only`
                }
              >
                {(control) => (
                  <PeoplePicker
                    control={control}
                    value={field.state.value}
                    onValueChange={field.handleChange}
                    onBlur={field.handleBlur}
                    placeholder={t`Unassigned`}
                    {...(division ? { filters: { division_id: division } } : {})}
                  />
                )}
              </FormField>
            )}
          </form.Field>
          {/* §8.2: title, due date and assignee (+ division when there is a choice). Description,
              priority and start date are set on the task page (F-r3-029). */}
          <form.Field name="due_date">
            {(field) => (
              <FormField choice field={field} label={t`Due date`}>
                {(control) => (
                  <DateField
                    {...control}
                    enterKeyHint="done"
                    value={field.state.value}
                    onValueChange={field.handleChange}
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
          {noDivision ? null : (
            <SubmitButton form={form} pendingLabel={t`Creating…`}>
              {t`Create task`}
            </SubmitButton>
          )}
        </OverlayFooter>
      </ApiForm>
    </ResponsiveDialog>
  );
}
