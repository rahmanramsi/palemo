import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useId, useState } from "react";

import {
  getListBoardColumnsQueryKey,
  replaceBoardColumns,
} from "@/api/generated/endpoints/projects/projects";
import type { BoardColumnCategory } from "@/api/generated/model/boardColumnCategory";
import type { BoardColumnInput } from "@/api/generated/model/boardColumnInput";
import type { BoardColumnList } from "@/api/generated/model/boardColumnList";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/components/ui/toast-manager";
import {
  BOARD_COLUMNS_MAX,
  BOARD_COLUMN_NAME_MAX,
  BOARD_SUFFIX,
  columnCategories,
  columnProblems,
} from "@/features/tasks/board/board-model";
import { taskStatusLabels } from "@/shared/display/task-status";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { useIdempotentAction } from "@/shared/forms/use-idempotency-key";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";
import { OverlayBody, OverlayFooter } from "@/shared/overlays/overlay-layout";
import { ResponsiveDialog } from "@/shared/overlays/responsive-dialog";

type Row = { uid: string; id: string | null; name: string; category: BoardColumnCategory };

let rowCounter = 0;
const nextUid = () => `row-${++rowCounter}`;

function initialRows(list: BoardColumnList): Row[] {
  return list.items.map((c) => ({
    uid: nextUid(),
    id: list.customized ? c.id : null,
    name: c.name,
    category: c.category,
  }));
}

function toInput(row: Row): BoardColumnInput {
  return {
    ...(row.id ? { id: row.id } : {}),
    name: row.name.trim(),
    category: row.category,
  };
}

export default function BoardColumnsDialog({
  projectId,
  columns,
  onClose,
}: {
  projectId: string;
  columns: BoardColumnList;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const queryClient = useQueryClient();
  const formId = useId();
  const [initial] = useState(() => initialRows(columns));
  const [rows, setRows] = useState<Row[]>(initial);
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const problems = columnProblems(rows);
  const dirty = JSON.stringify(rows) !== JSON.stringify(initial);
  const save = useIdempotentAction((input: BoardColumnInput[], key) =>
    replaceBoardColumns(projectId, { columns: input }, { "Idempotency-Key": key }),
  );

  const update = (uid: string, patch: Partial<Row>) =>
    setRows((prev) => prev.map((r) => (r.uid === uid ? { ...r, ...patch } : r)));

  const shift = (index: number, by: -1 | 1) =>
    setRows((prev) => {
      const target = index + by;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [row] = next.splice(index, 1);
      if (row) next.splice(target, 0, row);
      return next;
    });

  const submit = async (input: BoardColumnInput[]) => {
    const savedText = t`Columns saved`;
    setError(null);
    setSaving(true);
    try {
      const result = await save(input);
      queryClient.setQueryData(getListBoardColumnsQueryKey(projectId), result);
      void queryClient.invalidateQueries({
        predicate: (q) => q.queryKey.at(-1) === BOARD_SUFFIX,
      });
      toast.add({ type: "success", title: savedText });
      onClose();
    } catch (e) {
      setError(e);
      setConfirmReset(false);
    } finally {
      setSaving(false);
    }
  };

  const categoryName = (c: BoardColumnCategory) => i18n._(taskStatusLabels[c]);
  const missingNames = problems?.missing.map(categoryName).join(", ") ?? "";

  return (
    <>
      <ResponsiveDialog
        open
        onClose={onClose}
        title={t`Edit columns`}
        dirty={dirty}
        className="sm:max-w-xl"
      >
        <form
          id={formId}
          className="contents"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            setChecked(true);
            if (problems) return;
            void submit(rows.map(toInput));
          }}
        >
          <OverlayBody>
            {error ? <FormErrorAlert error={error} /> : null}
            {checked && problems?.tooMany ? (
              <p role="alert" className="text-sm text-destructive">
                {t`At most ${BOARD_COLUMNS_MAX} columns`}
              </p>
            ) : null}
            {checked && problems && problems.missing.length > 0 ? (
              <p role="alert" className="text-sm text-destructive">
                {t`Missing a column for: ${missingNames}`}
              </p>
            ) : null}
            <ol className="grid gap-3" aria-label={t`Columns`}>
              {rows.map((row, index) => {
                const position = index + 1;
                const name = row.name.trim() || t`Column ${position}`;
                const invalid = checked && problems?.badNames.includes(index) === true;
                const errorId = `${formId}-${row.uid}-error`;
                return (
                  <li
                    key={row.uid}
                    className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[minmax(0,1fr)_10rem_auto] sm:items-start"
                    data-board-column-row=""
                  >
                    <div className="grid gap-1">
                      <Input
                        aria-label={t`Column name`}
                        value={row.name}
                        maxLength={BOARD_COLUMN_NAME_MAX}
                        dir="auto"
                        autoComplete="off"
                        aria-invalid={invalid || undefined}
                        aria-describedby={invalid ? errorId : undefined}
                        onChange={(e) => update(row.uid, { name: e.target.value })}
                      />
                      {invalid ? (
                        <p id={errorId} className="text-sm text-destructive">
                          {t`Enter a name of 1–${BOARD_COLUMN_NAME_MAX} characters`}
                        </p>
                      ) : null}
                    </div>
                    {row.id ? (
                      <span className="flex h-9 items-center text-sm text-muted-foreground">
                        {categoryName(row.category)}
                      </span>
                    ) : (
                      <Select<BoardColumnCategory>
                        value={row.category}
                        onValueChange={(next) => {
                          if (next) update(row.uid, { category: next });
                        }}
                        items={columnCategories.map((c) => ({ value: c, label: categoryName(c) }))}
                      >
                        <SelectTrigger aria-label={t`Category of ${name}`} className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {columnCategories.map((c) => (
                            <SelectItem key={c} value={c}>
                              {categoryName(c)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={t`Move ${name} up`}
                        disabled={index === 0}
                        onClick={() => shift(index, -1)}
                      >
                        <ArrowUpIcon aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={t`Move ${name} down`}
                        disabled={index === rows.length - 1}
                        onClick={() => shift(index, 1)}
                      >
                        <ArrowDownIcon aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={t`Delete ${name}`}
                        onClick={() => setRows((prev) => prev.filter((r) => r.uid !== row.uid))}
                      >
                        <Trash2Icon aria-hidden="true" />
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ol>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                className="pointer-coarse:h-11"
                disabled={rows.length >= BOARD_COLUMNS_MAX}
                onClick={() =>
                  setRows((prev) => [
                    ...prev,
                    { uid: nextUid(), id: null, name: "", category: "in_progress" },
                  ])
                }
              >
                <PlusIcon aria-hidden="true" data-icon="inline-start" />
                {t`Add column`}
              </Button>
              {columns.customized ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="pointer-coarse:h-11"
                  onClick={() => setConfirmReset(true)}
                >
                  {t`Reset to standard columns`}
                </Button>
              ) : null}
            </div>
          </OverlayBody>
          <OverlayFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t`Cancel`}
            </Button>
            <Button type="submit" disabled={saving}>
              {t`Save`}
            </Button>
          </OverlayFooter>
        </form>
      </ResponsiveDialog>
      <ConfirmDialog
        open={confirmReset}
        onOpenChange={setConfirmReset}
        title={t`Reset to standard columns?`}
        confirmLabel={t`Reset`}
        destructive
        pending={saving}
        onConfirm={() => void submit([])}
      />
    </>
  );
}
