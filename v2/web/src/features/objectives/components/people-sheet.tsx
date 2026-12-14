// Lazy chunk: members and reviewers of an objective (`?people=edit`, J-V5). PUT
// /objectives/{id}/people with the complete set and If-Match from the objective version. A person
// holds one role per objective (contract: a user appears at most once), max 200 people.
import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { isPreconditionRequiredError } from "@/api/client";
import type { ObjectiveDetail } from "@/api/generated/model/objectiveDetail";
import type { UserSummary } from "@/api/generated/model/userSummary";
import { reportError } from "@/app/error-reporter";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast-manager";
import { ReadOnlyPeople } from "@/features/objectives/components/people-list";
import { useSaveObjectivePeople } from "@/features/objectives/mutations";
import { fetchLatestObjective } from "@/features/objectives/queries";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { indexedFieldErrors } from "@/shared/forms/indexed-field-errors";
import { ItemErrorList } from "@/shared/forms/item-error-list";
import { OverlayBody, OverlayFooter } from "@/shared/overlays/overlay-layout";
import { SideSheet } from "@/shared/overlays/side-sheet";
import { PeoplePicker } from "@/shared/pickers/people-picker";
import { sameIds } from "@/shared/pickers/same-ids";

/** Contract: PeoplePut.people maxItems 200. */
const MAX_PEOPLE = 200;

const byRole = (objective: ObjectiveDetail, role: "member" | "reviewer") =>
  objective.people.filter((p) => p.role === role).map((p) => p.user);

export default function PeopleSheet({
  open,
  onClose,
  objective,
  canEdit,
}: {
  open: boolean;
  onClose: (options?: { force?: boolean }) => void;
  /** The cached objective (its version updates after "Load latest version"). */
  objective: ObjectiveDetail;
  canEdit: boolean;
}) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const people = useSaveObjectivePeople();
  const [members, setMembers] = useState<UserSummary[] | null>(null);
  const [reviewers, setReviewers] = useState<UserSummary[] | null>(null);
  const [error, setError] = useState<unknown>(undefined);
  const [showProblems, setShowProblems] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setMembers(null);
      setReviewers(null);
      setError(undefined);
      setShowProblems(false);
    }
  }

  const savedMembers = byRole(objective, "member");
  const savedReviewers = byRole(objective, "reviewer");
  const memberValue = members ?? savedMembers;
  const reviewerValue = reviewers ?? savedReviewers;
  const dirty = !sameIds(memberValue, savedMembers) || !sameIds(reviewerValue, savedReviewers);
  const reviewerIds = new Set(reviewerValue.map((p) => p.id));
  const both = memberValue.filter((p) => reviewerIds.has(p.id));
  const tooMany = memberValue.length + reviewerValue.length > MAX_PEOPLE;
  const blocked = both.length > 0 || tooMany;

  const save = async () => {
    setShowProblems(true);
    if (blocked || people.isPending) return;
    // Save is never disabled (IA-23): with nothing changed it just closes the sheet.
    if (!dirty) {
      onClose();
      return;
    }
    setError(undefined);
    try {
      await people.save(objective, [
        ...memberValue.map((p) => ({ user_id: p.id, role: "member" as const })),
        ...reviewerValue.map((p) => ({ user_id: p.id, role: "reviewer" as const })),
      ]);
      toast.add({ type: "success", title: t`Members and reviewers saved` });
      onClose({ force: true });
    } catch (e) {
      if (isPreconditionRequiredError(e)) reportError(e);
      setError(e);
    }
  };
  const bothNames = both.map((p) => p.name).join(", ");
  // 422 `people[i].user_id` → the i-th person sent (members first, then reviewers).
  const serverErrors = indexedFieldErrors(error, "people");
  const sent = [...memberValue, ...reviewerValue];
  const personErrors = [...serverErrors.byIndex].map(([i, code]) => ({
    label: sent[i]?.name ?? "…",
    code,
  }));

  return (
    <SideSheet
      open={open}
      onClose={onClose}
      title={t`Members and reviewers`}
      description={objective.name}
      dirty={canEdit && dirty}
    >
      <form
        noValidate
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
              void fetchLatestObjective(queryClient, objective.id);
            }}
          />
          {canEdit ? (
            <>
              <PeoplePicker
                multiple
                label={t`Members`}
                description={t`Division members only`}
                value={memberValue}
                onValueChange={(next) => setMembers(next)}
                filters={{ division_id: objective.division_id }}
              />
              <PeoplePicker
                multiple
                label={t`Reviewers`}
                description={t`Default: division supervisors`}
                value={reviewerValue}
                onValueChange={(next) => setReviewers(next)}
                filters={{ division_id: objective.division_id }}
              />
              <ItemErrorList items={personErrors} />
              {showProblems && both.length > 0 ? (
                <p role="alert" className="text-sm text-destructive">
                  {t`Choose one role for ${bothNames}`}
                </p>
              ) : null}
              {showProblems && tooMany ? (
                <p role="alert" className="text-sm text-destructive">
                  {t`Choose up to 200 people`}
                </p>
              ) : null}
            </>
          ) : (
            <ReadOnlyPeople members={savedMembers} reviewers={savedReviewers} />
          )}
        </OverlayBody>
        <OverlayFooter>
          <Button type="button" variant="outline" onClick={() => onClose()}>
            {canEdit ? t`Cancel` : t`Close`}
          </Button>
          {canEdit ? (
            <Button type="submit" aria-disabled={people.isPending || undefined}>
              {people.isPending ? t`Saving…` : t`Save members and reviewers`}
            </Button>
          ) : null}
        </OverlayFooter>
      </form>
    </SideSheet>
  );
}
