// Knowledge for one template task (`tasks[i].knowledge_ids`, ≤ 10): a chips picker searched on the
// server (GET /knowledge?q=, only while open). Projects created from the template link these items
// to the copied tasks.
import { useLingui } from "@lingui/react/macro";
import { useStore } from "@tanstack/react-form";
import { useState } from "react";

import { useKnowledgeSearch } from "@/features/knowledge/links/knowledge-search";
import { TEMPLATE_TASK_KNOWLEDGE_MAX } from "@/features/projects/template-schemas";
import type { TemplateForm } from "@/features/projects/use-template-form";
import { FormField } from "@/shared/forms/form-field";
import { useDebouncedValue } from "@/shared/lib/use-debounced-value";
import { OptionMultiPicker } from "@/shared/pickers/option-multi-picker";
import { REMOTE_Q_MAX } from "@/shared/pickers/remote-select";

export function TemplateTaskKnowledge({ form, index }: { form: TemplateForm; index: number }) {
  const { t } = useLingui();
  const [input, setInput] = useState("");
  const [open, setOpen] = useState(false);
  const q = useDebouncedValue(input.trim().slice(0, REMOTE_Q_MAX));
  const result = useKnowledgeSearch({ q, open });
  const names = useStore(form.store, (s) => s.values.tasks[index]?.knowledge_names ?? {});
  const labels = new Map(Object.entries(names));
  const options = (result.items ?? []).map((k) => ({
    id: k.id,
    name: k.title,
    hint: k.division_name,
  }));
  return (
    <form.Field name={`tasks[${index}].knowledge_ids`}>
      {(field) => (
        <FormField
          field={field}
          label={t`Knowledge`}
          description={t`Up to ${TEMPLATE_TASK_KNOWLEDGE_MAX} items`}
        >
          {(control) => (
            <OptionMultiPicker
              control={control}
              search={{ input, setInput, open, setOpen }}
              labels={labels}
              options={options}
              isLoading={result.isFetching}
              error={result.error}
              value={field.state.value}
              onValueChange={(ids) => {
                // Keep the chip names of newly picked items (shown before the next search).
                const known = form.getFieldValue(`tasks[${index}].knowledge_names`);
                const next = { ...known };
                for (const o of options) if (ids.includes(o.id)) next[o.id] = o.name;
                form.setFieldValue(`tasks[${index}].knowledge_names`, next);
                field.handleChange(ids);
              }}
              onBlur={field.handleBlur}
              placeholder={t`Search knowledge`}
              emptyText={t`No knowledge found`}
            />
          )}
        </FormField>
      )}
    </form.Field>
  );
}
