// Division picker (F-6, F-14): searches `GET /divisions?q=&limit=` while open instead of listing
// the 100-division lookup page. The chosen division's label comes from the lookup when a page has
// already loaded it (cache only, never fetched for the picker), else from `knownLabel`, else from
// one `GET /divisions/{id}`. Optional `permission` keeps the divisions whose display flag is true
// (the API re-checks on save).
import { useLingui } from "@lingui/react/macro";

import { useGetDivision } from "@/api/generated/endpoints/organization/organization";
import { useId } from "react";

import type { DivisionPermissions } from "@/api/generated/model/divisionPermissions";
import { Label } from "@/components/ui/label";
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
  /** Name of `value` from another source (a response) when the lookup page doesn't have it. */
  knownLabel?: string | undefined;
  /** Only divisions with this display flag (e.g. "can_create_project"). */
  permission?: keyof DivisionPermissions | undefined;
  allLabel?: string | undefined;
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
  ...props
}: DivisionSelectControlProps) {
  const { t } = useLingui();
  // Cached labels only: the picker never preloads the 100-division page (F-6).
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
  const options: RemoteOption[] | undefined = found?.map((d) => ({ value: d.id, label: d.name }));
  return (
    <RemoteSelectControl
      {...props}
      search={search}
      value={value}
      options={options}
      // The lookup still resolving the chosen name reads "…", not "Unknown".
      isFetching={result.isFetching || (known === undefined && single.isFetching)}
      error={result.error}
      noneText={t`No divisions found`}
      triggerLabel={t`Show divisions`}
      fallbackTitle={t`Division`}
    />
  );
}

/** Labelled division filter for list pages (URL filters). */
export function DivisionSelectField({
  label,
  className,
  ...props
}: Omit<DivisionSelectControlProps, "id"> & { label: string }) {
  const id = useId();
  return (
    <div className={cn("grid content-start gap-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      <DivisionSelectControl id={id} {...props} />
    </div>
  );
}
