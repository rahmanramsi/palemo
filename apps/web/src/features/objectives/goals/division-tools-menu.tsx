import { useLingui } from "@lingui/react/macro";
import { useNavigate } from "@tanstack/react-router";
import {
  Building2Icon,
  DownloadIcon,
  FileSpreadsheetIcon,
  HashIcon,
  HistoryIcon,
  InfoIcon,
  LayoutDashboardIcon,
  PencilIcon,
} from "lucide-react";
import { Suspense, useRef, useState } from "react";

import type { Division } from "@/api/generated/model/division";
import { useActiveDivisionId } from "@/app/active-division";
import { useExportObjectivesFile } from "@/features/objective-import/export";
import { useObjectiveAccess } from "@/features/objectives/access";
import { DivisionAbout } from "@/features/objectives/components/division-about";
import {
  DivisionActivitySheet,
  type DivisionActivityValue,
} from "@/features/objectives/components/division-activity-sheet";
import { DivisionStatementDialog } from "@/features/objectives/components/division-statement-dialog";
import { currentYear } from "@/features/objectives/year";
import { DetailOverflowMenu, type DetailAction } from "@/shared/detail/detail-actions";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { PanelSheet } from "@/shared/overlays/panel-sheet";
import { useMountAfterFirstOpen, useOverlayParam } from "@/shared/overlays/use-overlay-param";

const DivisionPrefixDialog = lazyWithRetry(
  () => import("@/features/org/components/division-prefix-dialog"),
);
const AddMemberDialog = lazyWithRetry(
  () => import("@/features/objectives/components/add-member-dialog"),
);

export function DivisionToolsMenu({
  division,
  divisionId,
  year,
  activityValue = "open",
}: {
  division: Division | undefined;
  divisionId: string | null;
  year: number;
  activityValue?: DivisionActivityValue;
}) {
  const places = useDivisionPlaces(null, year);
  if (division)
    return (
      <LoadedMenu key={division.id} division={division} year={year} activityValue={activityValue} />
    );
  if (divisionId === null && places.length > 0)
    return <DetailOverflowMenu actions={places} variant="ghost" />;
  return <span aria-hidden="true" className="size-9 shrink-0 pointer-coarse:size-11" />;
}

function useDivisionPlaces(division: Division | null, year: number): DetailAction[] {
  const { t } = useLingui();
  const navigate = useNavigate();
  const seesAll = useObjectiveAccess().ownDivisionIds === null;
  const report: DetailAction = {
    id: "report",
    label: t`Open performance report`,
    icon: LayoutDashboardIcon,
    onSelect: () =>
      void navigate({
        to: "/overview",
        search: {
          division: division?.id,
          year: year === currentYear() ? undefined : year,
        },
      }),
  };
  const list: DetailAction = {
    id: "divisions",
    label: t`Open division list`,
    icon: Building2Icon,
    onSelect: () => void navigate({ to: "/divisions" }),
  };
  return [
    ...(division?.permissions.can_view_dashboard === true ? [report] : []),
    ...(seesAll ? [list] : []),
  ];
}

function LoadedMenu({
  division,
  year,
  activityValue,
}: {
  division: Division;
  year: number;
  activityValue: DivisionActivityValue;
}) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const access = useObjectiveAccess();
  const activeId = useActiveDivisionId();
  const exportFile = useExportObjectivesFile(division.id, year);
  const places = useDivisionPlaces(division, year);
  const about = useOverlayParam("about");
  const activity = useOverlayParam("activity");
  const menuRef = useRef<HTMLButtonElement>(null);
  const [prefixOpen, setPrefixOpen] = useState(false);
  const [choosingSupervisor, setChoosingSupervisor] = useState(false);
  const aboutOpen = about.value === "division";
  const aboutMounted = useMountAfterFirstOpen(aboutOpen);
  const prefixMounted = useMountAfterFirstOpen(prefixOpen);
  const supervisorMounted = useMountAfterFirstOpen(choosingSupervisor);
  const active = division.archived_at === null;
  const openImport = () => {
    void navigate({
      to: "/division/import",
      search: {
        year: year === currentYear() ? undefined : year,
        division: division.id === activeId ? undefined : division.id,
      },
    });
  };
  const when = (shown: boolean, action: DetailAction) => (shown ? [action] : []);
  const actions: DetailAction[] = [
    {
      id: "about",
      label: t`About division`,
      icon: InfoIcon,
      onSelect: () => about.open("division"),
    },
    ...when(access.canEditStatement(division), {
      id: "statement",
      label: t`Edit vision and missions`,
      icon: PencilIcon,
      onSelect: () => about.open("vision"),
    }),
    {
      id: "activity",
      label: t`Open activity`,
      icon: HistoryIcon,
      onSelect: () => activity.open(activityValue),
    },
    ...places,
    ...when(active && division.permissions.can_change_task_prefix === true, {
      id: "task-prefix",
      label: t`Change task number prefix`,
      icon: HashIcon,
      onSelect: () => setPrefixOpen(true),
    }),
    ...when(access.canManage(division) === true, {
      id: "import",
      label: t`Import from Excel`,
      icon: FileSpreadsheetIcon,
      onSelect: openImport,
    }),
    {
      id: "export",
      label: t`Export Excel`,
      icon: DownloadIcon,
      onSelect: () => void exportFile.run(),
    },
  ];
  const mayChooseSupervisor = active && division.permissions.can_manage_supervisors === true;
  return (
    <>
      <DetailOverflowMenu actions={actions} variant="ghost" triggerRef={menuRef} />
      <DivisionStatementDialog division={division} />
      <DivisionActivitySheet
        division={division}
        overlay={activity}
        value={activityValue}
        finalFocus={menuRef}
      />
      {aboutMounted ? (
        <PanelSheet
          open={aboutOpen}
          onClose={() => about.close()}
          title={t`About division`}
          description={division.name}
          finalFocus={menuRef}
        >
          <DivisionAbout
            division={division}
            onAddVision={access.canEditStatement(division) ? () => about.open("vision") : undefined}
            onChooseSupervisor={mayChooseSupervisor ? () => setChoosingSupervisor(true) : undefined}
          />
        </PanelSheet>
      ) : null}
      <Suspense fallback={null}>
        {prefixMounted ? (
          <DivisionPrefixDialog
            open={prefixOpen}
            onClose={() => setPrefixOpen(false)}
            division={division}
          />
        ) : null}
        {supervisorMounted ? (
          <AddMemberDialog
            divisionId={division.id}
            canAddSupervisor
            asSupervisor
            open={choosingSupervisor}
            onClose={() => setChoosingSupervisor(false)}
          />
        ) : null}
      </Suspense>
    </>
  );
}
