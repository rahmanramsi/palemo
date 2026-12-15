import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { isPreconditionRequiredError } from "@/api/client";
import type { PersonAssignmentInput } from "@/api/generated/model/personAssignmentInput";
import type { ProjectDetail } from "@/api/generated/model/projectDetail";
import type { UserSummary } from "@/api/generated/model/userSummary";
import { reportError } from "@/app/error-reporter";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast-manager";
import { useSetProjectPeople } from "@/features/projects/mutations";
import { fetchLatestProject } from "@/features/projects/queries";
import { PEOPLE_MAX } from "@/features/projects/schemas";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { indexedFieldErrors } from "@/shared/forms/indexed-field-errors";
import { ItemErrorList } from "@/shared/forms/item-error-list";
import { OverlayBody, OverlayFooter } from "@/shared/overlays/overlay-layout";
import { SideSheet } from "@/shared/overlays/side-sheet";
import { PeoplePicker } from "@/shared/pickers/people-picker";
import { sameIds } from "@/shared/pickers/same-ids";

type Split = { pics: UserSummary[]; members: UserSummary[]; reviewers: UserSummary[] };

function split(project: ProjectDetail): Split {
  return {
    pics: project.people.filter((p) => p.role === "member" && p.is_pic).map((p) => p.user),
    members: project.people.filter((p) => p.role === "member").map((p) => p.user),
    reviewers: project.people.filter((p) => p.role === "reviewer").map((p) => p.user),
  };
}

function withAll(list: UserSummary[], add: UserSummary[]): UserSummary[] {
  const ids = new Set(list.map((p) => p.id));
  return [...list, ...add.filter((p) => !ids.has(p.id))];
}

function without(list: UserSummary[], remove: UserSummary[]): UserSummary[] {
  const ids = new Set(remove.map((p) => p.id));
  return list.filter((p) => !ids.has(p.id));
}

export default function ProjectPeopleSheet({
  project,
  open,
  onClose,
}: {
  project: ProjectDetail;
  open: boolean;
  onClose: (options?: { force?: boolean }) => void;
}) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const people = useSetProjectPeople();
  const saved = split(project);
  const [draft, setDraft] = useState<Split | null>(null);
  const [error, setError] = useState<unknown>(undefined);
  const value = draft ?? saved;
  const dirty =
    draft !== null &&
    (!sameIds(draft.members, saved.members) ||
      !sameIds(draft.reviewers, saved.reviewers) ||
      !sameIds(draft.pics, saved.pics));
  const total = value.members.length + value.reviewers.length;
  const tooMany = total > PEOPLE_MAX;
  const blocked = !dirty || people.isPending || tooMany;
  const memberFilters = { division_id: project.division_id };

  const change = (next: Split) => {
    setError(undefined);
    setDraft(next);
  };

  const save = async () => {
    if (blocked) return;
    setError(undefined);
    const picIds = new Set(value.pics.map((p) => p.id));
    const payload: PersonAssignmentInput[] = [
      ...value.members.map((p) => ({
        user_id: p.id,
        role: "member" as const,
        ...(picIds.has(p.id) ? { is_pic: true } : {}),
      })),
      ...value.reviewers.map((p) => ({ user_id: p.id, role: "reviewer" as const })),
    ];
    try {
      await people.save(project, payload);
      setDraft(null);
      toast.add({ type: "success", title: t`Members and reviewers saved` });
      onClose({ force: true });
    } catch (e) {
      if (isPreconditionRequiredError(e)) reportError(e);
      setError(e);
    }
  };

  const serverErrors = indexedFieldErrors(error, "people");
  const sent = [...value.members, ...value.reviewers];
  const personErrors = [...serverErrors.byIndex].map(([i, code]) => ({
    label: sent[i]?.name ?? "…",
    code,
  }));

  return (
    <SideSheet open={open} onClose={onClose} title={t`Members and reviewers`} dirty={dirty}>
      <form
        className="contents"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <OverlayBody className="gap-6">
          <FormErrorAlert
            error={error}
            unmappedFieldErrors={serverErrors.rest}
            onLoadLatest={() => {
              setError(undefined);
              void fetchLatestProject(queryClient, project.id);
            }}
          />
          <PeoplePicker
            multiple
            label={t`PIC`}
            description={t`Division members only`}
            value={value.pics}
            filters={memberFilters}
            onValueChange={(pics) =>
              change({
                pics,
                members: withAll(value.members, pics),
                reviewers: without(value.reviewers, pics),
              })
            }
          />
          <PeoplePicker
            multiple
            label={t`Members`}
            description={t`Division members only`}
            value={value.members}
            filters={memberFilters}
            onValueChange={(members) =>
              change({
                members,
                pics: value.pics.filter((p) => members.some((m) => m.id === p.id)),
                reviewers: without(value.reviewers, members),
              })
            }
          />
          <PeoplePicker
            multiple
            label={t`Reviewers`}
            description={t`Default: division supervisors`}
            value={value.reviewers}
            onValueChange={(reviewers) =>
              change({
                reviewers,
                members: without(value.members, reviewers),
                pics: without(value.pics, reviewers),
              })
            }
          />
          <ItemErrorList items={personErrors} />
          {tooMany ? (
            <p role="alert" className="text-sm text-destructive">
              {t`Remove people until there are at most 200`}
            </p>
          ) : null}
        </OverlayBody>
        <OverlayFooter>
          <Button type="button" variant="outline" onClick={() => onClose()}>
            {t`Cancel`}
          </Button>
          <Button type="submit" aria-disabled={blocked || undefined}>
            {people.isPending ? t`Saving…` : t`Save members and reviewers`}
          </Button>
        </OverlayFooter>
      </form>
    </SideSheet>
  );
}
