import { Suspense } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { SkeletonBlock } from "@/shared/async/skeletons";
import { useFilterLabelsHidden } from "@/shared/forms/filter-labels";
import { RequiredMark } from "@/shared/forms/required";
import type { PeoplePickerProps } from "@/shared/pickers/people-picker";

const PeoplePicker = lazyWithRetry(() => import("@/shared/pickers/people-picker"));

function PickerPlaceholder({ label, description, required, control }: PeoplePickerProps) {
  const labelHidden = useFilterLabelsHidden();
  const control_ = <SkeletonBlock className="h-9 w-full rounded-lg pointer-coarse:h-11" />;
  if (control || label === undefined) return control_;
  return (
    <Field aria-busy="true">
      <FieldLabel className={labelHidden ? "sr-only" : "gap-1"}>
        {label}
        {required ? <RequiredMark /> : null}
      </FieldLabel>
      {control_}
      {description ? <FieldDescription>{description}</FieldDescription> : null}
    </Field>
  );
}

export function LazyPeoplePicker(props: PeoplePickerProps) {
  return (
    <Suspense fallback={<PickerPlaceholder {...props} />}>
      <PeoplePicker {...props} />
    </Suspense>
  );
}
