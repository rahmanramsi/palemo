import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useId, useState, type FormEvent } from "react";

import { isVersionMismatchError } from "@/api/client";
import { problemMessage } from "@/api/problem-messages";
import type { Label } from "@/api/generated/model/label";
import type { LabelColor } from "@/api/generated/model/labelColor";
import type { LabelUpdate } from "@/api/generated/model/labelUpdate";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label as FieldLabel } from "@/components/ui/label";
import { toast } from "@/components/ui/toast-manager";
import { LabelColorSwatches } from "@/features/tasks/labels/label-color-swatches";
import {
  LABEL_NAME_MAX,
  MAX_LABELS_PER_DIVISION,
  labelToneClass,
  normalizeLabelName,
} from "@/features/tasks/labels/label-model";
import {
  useCreateLabelAction,
  useDeleteLabelAction,
  useDivisionLabels,
  useUpdateLabelAction,
} from "@/features/tasks/labels/queries";
import { LoadingStatus } from "@/shared/async/skeletons";
import { cn } from "@/shared/lib/utils";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";
import { ResponsiveDialog } from "@/shared/overlays/responsive-dialog";

function LabelFields({
  idPrefix,
  name,
  color,
  onName,
  onColor,
  disabled,
  error,
}: {
  idPrefix: string;
  name: string;
  color: LabelColor;
  onName: (name: string) => void;
  onColor: (color: LabelColor) => void;
  disabled: boolean;
  error: string | null;
}) {
  const { t } = useLingui();
  const errorId = `${idPrefix}-error`;
  return (
    <div className="grid gap-3">
      <div className="grid gap-1.5">
        <FieldLabel htmlFor={`${idPrefix}-name`}>{t`Name`}</FieldLabel>
        <Input
          id={`${idPrefix}-name`}
          value={name}
          onChange={(e) => onName(e.target.value)}
          maxLength={LABEL_NAME_MAX}
          autoComplete="off"
          required
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
        />
      </div>
      <div className="grid gap-1.5">
        <span id={`${idPrefix}-color`} className="text-sm leading-none font-medium">
          {t`Color`}
        </span>
        <LabelColorSwatches
          value={color}
          onChange={onColor}
          labelledBy={`${idPrefix}-color`}
          disabled={disabled}
        />
      </div>
      {error ? (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function AddLabelForm({ divisionId, full }: { divisionId: string; full: boolean }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const idPrefix = useId();
  const [name, setName] = useState("");
  const [color, setColor] = useState<LabelColor>("gray");
  const [error, setError] = useState<string | null>(null);
  const { create, isPending } = useCreateLabelAction(divisionId);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (isPending || full) return;
    const clean = normalizeLabelName(name);
    if (!clean) {
      setError(t`Enter a name`);
      return;
    }
    setError(null);
    try {
      await create({ name: clean, color });
      setName("");
      setColor("gray");
    } catch (err) {
      setError(i18n._(problemMessage(err)));
    }
  };
  return (
    <form onSubmit={(e) => void submit(e)} className="grid gap-3 rounded-xl border p-3" noValidate>
      <LabelFields
        idPrefix={idPrefix}
        name={name}
        color={color}
        onName={setName}
        onColor={setColor}
        disabled={full}
        error={full ? t`This division has 30 labels.` : error}
      />
      <Button
        type="submit"
        variant="outline"
        className="w-fit pointer-coarse:h-11"
        aria-disabled={isPending || full || undefined}
      >
        <PlusIcon aria-hidden="true" data-icon="inline-start" />
        {t`Add label`}
      </Button>
    </form>
  );
}

function EditLabelRow({
  label,
  divisionId,
  onDone,
}: {
  label: Label;
  divisionId: string;
  onDone: () => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const idPrefix = useId();
  const [name, setName] = useState(label.name);
  const [color, setColor] = useState<LabelColor>(label.color);
  const [error, setError] = useState<string | null>(null);
  const { update, isPending } = useUpdateLabelAction(divisionId);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (isPending) return;
    const clean = normalizeLabelName(name);
    if (!clean) {
      setError(t`Enter a name`);
      return;
    }
    const renamed = clean !== label.name;
    const recolored = color !== label.color;
    if (!renamed && !recolored) {
      onDone();
      return;
    }
    const changes: LabelUpdate = renamed
      ? { name: clean, ...(recolored ? { color } : {}) }
      : { color };
    try {
      await update(label, changes);
      onDone();
    } catch (err) {
      setError(
        isVersionMismatchError(err)
          ? t`This label changed. Check it and save again.`
          : i18n._(problemMessage(err)),
      );
    }
  };
  return (
    <form onSubmit={(e) => void submit(e)} className="grid gap-3 py-2" noValidate>
      <LabelFields
        idPrefix={idPrefix}
        name={name}
        color={color}
        onName={setName}
        onColor={setColor}
        disabled={false}
        error={error}
      />
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          size="sm"
          className="pointer-coarse:h-11"
          aria-disabled={isPending || undefined}
        >
          {t`Save`}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="pointer-coarse:h-11"
          onClick={onDone}
        >
          {t`Cancel`}
        </Button>
      </div>
    </form>
  );
}

export function ManageLabelsDialog({
  divisionId,
  open,
  onOpenChange,
}: {
  divisionId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const labels = useDivisionLabels(open ? divisionId : undefined);
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Label | null>(null);
  const { remove, isPending: removing } = useDeleteLabelAction(divisionId);
  const items = labels.data?.items ?? [];
  const canManage = labels.data?.can_manage === true;
  const full = items.length >= MAX_LABELS_PER_DIVISION;
  const count = items.length;

  const confirmDelete = async () => {
    if (!deleting) return;
    try {
      await remove(deleting);
      setDeleting(null);
    } catch (err) {
      setDeleting(null);
      toast.add({ type: "error", title: i18n._(problemMessage(err)) });
    }
  };
  const deletingName = deleting?.name ?? "";

  return (
    <>
      <ResponsiveDialog
        open={open}
        onClose={() => {
          setEditing(null);
          onOpenChange(false);
        }}
        title={t`Labels`}
        className="sm:max-w-lg"
      >
        <div className="grid gap-4">
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="text-muted-foreground">{t`Labels in this division`}</span>
            <span className="font-numeric tabular-nums">{`${count} / ${MAX_LABELS_PER_DIVISION}`}</span>
          </div>
          {canManage ? <AddLabelForm divisionId={divisionId} full={full} /> : null}
          {labels.isPending ? <LoadingStatus /> : null}
          {labels.isError ? (
            <p role="alert" className="text-sm text-destructive">
              {i18n._(problemMessage(labels.error))}
            </p>
          ) : null}
          {labels.isSuccess && items.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t`No labels`}</p>
          ) : null}
          <ul className="grid divide-y empty:hidden">
            {items.map((label) => {
              const name = label.name;
              if (editing === label.id) {
                return (
                  <li key={label.id}>
                    <EditLabelRow
                      label={label}
                      divisionId={divisionId}
                      onDone={() => setEditing(null)}
                    />
                  </li>
                );
              }
              return (
                <li
                  key={label.id}
                  className="flex min-h-11 items-center justify-between gap-2 py-1"
                >
                  <span
                    className={cn(
                      "inline-flex h-6 max-w-full min-w-0 items-center rounded-xl px-2 text-xs font-medium",
                      labelToneClass(label.color),
                    )}
                  >
                    <span className="truncate">{name}</span>
                  </span>
                  {canManage ? (
                    <span className="flex shrink-0 gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t`Edit ${name}`}
                        title={t`Edit`}
                        className="pointer-coarse:size-11"
                        onClick={() => setEditing(label.id)}
                      >
                        <PencilIcon aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t`Delete ${name}`}
                        title={t`Delete`}
                        className="pointer-coarse:size-11"
                        onClick={() => setDeleting(label)}
                      >
                        <Trash2Icon aria-hidden="true" />
                      </Button>
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      </ResponsiveDialog>
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(next) => {
          if (!next) setDeleting(null);
        }}
        title={t`Delete label ${deletingName}?`}
        description={t`It is removed from all tasks.`}
        confirmLabel={t`Delete label`}
        destructive
        pending={removing}
        onConfirm={() => void confirmDelete()}
      />
    </>
  );
}

export default ManageLabelsDialog;
