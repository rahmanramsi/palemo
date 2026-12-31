import { useLingui } from "@lingui/react/macro";

import { useGetDivision } from "@/api/generated/endpoints/organization/organization";
import { useId } from "react";

import type { DivisionPermissions } from "@/api/generated/model/divisionPermissions";
import { Label } from "@/components/ui/label";
import { DivisionTile } from "@/shared/display/division-tile";
import { useFilterLabelsHidden } from "@/shared/forms/filter-labels";
import type { FieldControlProps } from "@/shared/forms/form-field";
import { cn } from "@/shared/lib/utils";
import { divisionsWhere, useDivisionLookup, useDivisionSearch } from "@/shared/lookups/divisions";
import {
  REMOTE_LIMIT,
  RemoteSelectControl,
  useRemoteSearch,
  type RemoteOption,
} from "@/shared/pickers/remote-select";

export type DivisionSelectControlProps = Partial<FieldControlProps> & {
  value: string | undefined;
  onValueChange: (value: string | undefined) => void;
  knownLabel?: string | undefined;
  detailOf?: ((divisionId: string) => string | undefined) | undefined;
  permission?: keyof DivisionPermissions | undefined;
  allLabel?: string | undefined;
  inlineLabel?: string | undefined;
  placeholder?: string | undefined;
  disabled?: boolean | undefined;
  onBlur?: (() => void) | undefined;
  "aria-label"?: string | undefined;
  "aria-labelledby"?: string | undefined;
  className?: string | undefined;
};

export function DivisionSelectControl({
  value,
  permission,
  knownLabel,
  detailOf,
  ...props
}: DivisionSelectControlProps) {
  const { t } = useLingui();
  const lookup = useDivisionLookup({ enabled: false });
  const cached = value ? (lookup.data?.byId.get(value)?.name ?? knownLabel) : undefined;
  const single = useGetDivision(value ?? "", {
    query: {
      enabled: Boolean(value) && cached === undefined && !lookup.isFetching,
      staleTime: 5 * 60_000,
      select: (d) => d.name,
    },
  });
  const known = cached ?? single.data;
  const search = useRemoteSearch(value, known);
  const result = useDivisionSearch(search.q, search.open && !props.disabled, REMOTE_LIMIT);
  const found = result.data
    ? permission
      ? divisionsWhere(result.data, permission)
      : result.data
    : undefined;
  const options: RemoteOption[] | undefined = found?.map((d) => ({
    value: d.id,
    label: d.name,
    mark: <DivisionTile prefix={d.prefix} />,
    detail: detailOf?.(d.id),
  }));
  return (
    <RemoteSelectControl
      {...props}
      search={search}
      value={value}
      options={options}
      isFetching={result.isFetching || (known === undefined && single.isFetching)}
      error={result.error}
      noneText={t`No divisions found`}
      triggerLabel={t`Show divisions`}
      fallbackTitle={t`Division`}
    />
  );
}

export function DivisionSelectField({
  label,
  className,
  ...props
}: Omit<DivisionSelectControlProps, "id"> & { label: string }) {
  const id = useId();
  const labelHidden = useFilterLabelsHidden();
  return (
    <div className={cn("grid content-start gap-1.5", className)}>
      <Label htmlFor={id} className={labelHidden ? "sr-only" : undefined}>
        {label}
      </Label>
      <DivisionSelectControl id={id} {...props} />
    </div>
  );
}
