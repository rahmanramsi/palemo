import { useLingui } from "@lingui/react/macro";
import { useForm } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import type { Division } from "@/api/generated/model/division";
import type { DivisionUpdate } from "@/api/generated/model/divisionUpdate";
import type { MissionInput } from "@/api/generated/model/missionInput";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast-manager";
import { MISSION_TEXT_MAX } from "@/features/objectives/missions";
import { useUpdateDivisionStatement } from "@/features/objectives/mutations";
import { fetchLatestDivision } from "@/features/objectives/queries";
import {
  missionFormSchema,
  textOrNull,
  VISION_MAX,
  visionFormSchema,
} from "@/features/objectives/schemas";
import { ApiForm } from "@/shared/forms/api-form";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { FormField } from "@/shared/forms/form-field";
import { LengthCounter } from "@/shared/forms/length-counter";
import { RequiredNote } from "@/shared/forms/required";
import { SubmitButton } from "@/shared/forms/submit-button";
import { apiFormOptions, useApiFormErrors } from "@/shared/forms/use-api-form-errors";
import { OverlayBody, OverlayFooter } from "@/shared/overlays/overlay-layout";
import { ResponsiveDialog } from "@/shared/overlays/responsive-dialog";
import { useOpening } from "@/shared/overlays/use-opening";

type Close = (options?: { force?: boolean }) => void;

export type StatementPart =
  { kind: "vision" } | { kind: "add-mission" } | { kind: "edit-mission"; missionId: string };

type Snapshot = Pick<Division, "id" | "version" | "missions" | "vision">;

function snapshotOf(division: Division): Snapshot {
  return {
    id: division.id,
    version: division.version,
    missions: division.missions,
    vision: division.vision,
  };
}

function missionList(snapshot: Snapshot, part: StatementPart, text: string): MissionInput[] | null {
  const kept = snapshot.missions.map((m) => ({ id: m.id, text: m.text }));
  if (part.kind === "add-mission") return [...kept, { text }];
  if (part.kind !== "edit-mission") return null;
  if (!kept.some((m) => m.id === part.missionId)) return null;
  return kept.map((m) => (m.id === part.missionId ? { id: m.id, text } : m));
}

export default function StatementPartDialog({
  open,
  onClose,
  division,
  part,
}: {
  open: boolean;
  onClose: Close;
  division: Division;
  part: StatementPart;
}) {
  const { t } = useLingui();
  const { dirty, setDirty, opening } = useOpening(open);
  const missionNumber =
    division.missions.find((m) => part.kind === "edit-mission" && m.id === part.missionId)
      ?.number ?? "";
  const title =
    part.kind === "vision"
      ? t`Edit vision`
      : part.kind === "add-mission"
        ? t`Add mission`
        : t`Edit mission ${missionNumber}`;
  return (
    <ResponsiveDialog
      open={open}
      onClose={onClose}
      title={title}
      description={division.name}
      dirty={dirty}
    >
      {part.kind === "vision" ? (
        <VisionForm key={opening} division={division} onClose={onClose} onDirty={setDirty} />
      ) : (
        <MissionForm
          key={opening}
          division={division}
          part={part}
          onClose={onClose}
          onDirty={setDirty}
        />
      )}
    </ResponsiveDialog>
  );
}

function useSnapshotAtOpen(division: Division) {
  const queryClient = useQueryClient();
  const [snapshot, setSnapshot] = useState(() => snapshotOf(division));
  const loadLatest = () =>
    void fetchLatestDivision(queryClient, division.id).then(
      (latest) => setSnapshot(snapshotOf(latest)),
      () => undefined,
    );
  return { snapshot, loadLatest };
}

function VisionForm({
  division,
  onClose,
  onDirty,
}: {
  division: Division;
  onClose: Close;
  onDirty: (dirty: boolean) => void;
}) {
  const { t } = useLingui();
  const errors = useApiFormErrors();
  const update = useUpdateDivisionStatement();
  const { snapshot, loadLatest } = useSnapshotAtOpen(division);
  const form = useForm({
    ...apiFormOptions,
    defaultValues: { vision: division.vision ?? "" },
    validators: { onChange: visionFormSchema },
    onSubmitInvalid: errors.focusFirstInvalid,
    onSubmit: async ({ value }) => {
      errors.clear();
      const vision = textOrNull(value.vision);
      try {
        if (vision !== snapshot.vision) {
          await update(snapshot, { vision } as DivisionUpdate);
          toast.add({ type: "success", title: t`Vision saved` });
        }
        onClose({ force: true });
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
        <FormErrorAlert
          error={errors.error}
          unmappedFieldErrors={errors.unmappedFieldErrors}
          onLoadLatest={() => {
            errors.clear();
            loadLatest();
          }}
        />
        <form.Field name="vision">
          {(field) => (
            <FormField
              field={field}
              label={t`Vision`}
              description={<LengthCounter field={field} max={VISION_MAX} />}
            >
              {(control) => (
                <Textarea
                  {...control}
                  size="md"
                  maxLength={VISION_MAX}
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
          {t`Save vision`}
        </SubmitButton>
      </OverlayFooter>
    </ApiForm>
  );
}

function MissionForm({
  division,
  part,
  onClose,
  onDirty,
}: {
  division: Division;
  part: Exclude<StatementPart, { kind: "vision" }>;
  onClose: Close;
  onDirty: (dirty: boolean) => void;
}) {
  const { t } = useLingui();
  const errors = useApiFormErrors();
  const update = useUpdateDivisionStatement();
  const { snapshot, loadLatest } = useSnapshotAtOpen(division);
  const original =
    part.kind === "edit-mission"
      ? (division.missions.find((m) => m.id === part.missionId)?.text ?? "")
      : "";
  const form = useForm({
    ...apiFormOptions,
    defaultValues: { text: original },
    validators: { onChange: missionFormSchema },
    onSubmitInvalid: errors.focusFirstInvalid,
    onSubmit: async ({ value }) => {
      errors.clear();
      const text = value.text.trim();
      if (part.kind === "edit-mission" && text === original) {
        onClose({ force: true });
        return;
      }
      const missions = missionList(snapshot, part, text);
      if (!missions) {
        loadLatest();
        onClose({ force: true });
        toast.add({ type: "info", title: t`Mission no longer active` });
        return;
      }
      try {
        await update(snapshot, { missions } as DivisionUpdate);
        toast.add({
          type: "success",
          title: part.kind === "add-mission" ? t`Mission added` : t`Mission saved`,
        });
        onClose({ force: true });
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
          onLoadLatest={() => {
            errors.clear();
            loadLatest();
          }}
        />
        <form.Field name="text">
          {(field) => (
            <FormField
              field={field}
              label={t`Mission`}
              required
              description={<LengthCounter field={field} max={MISSION_TEXT_MAX} />}
            >
              {(control) => (
                <Textarea
                  {...control}
                  size="md"
                  autoComplete="off"
                  maxLength={MISSION_TEXT_MAX}
                  value={field.state.value}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      e.currentTarget.form?.requestSubmit();
                    }
                  }}
                  onChange={(e) => field.handleChange(e.target.value.replace(/[\r\n]+/g, " "))}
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
          {part.kind === "add-mission" ? t`Add mission` : t`Save mission`}
        </SubmitButton>
      </OverlayFooter>
    </ApiForm>
  );
}
