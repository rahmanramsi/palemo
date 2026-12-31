import { isApiError } from "@/api/client";
import { getTaskBoard, listTasks } from "@/api/generated/endpoints/tasks/tasks";
import type { GetTaskBoardParams } from "@/api/generated/model/getTaskBoardParams";
import type { TaskBoardLane } from "@/api/generated/model/taskBoardLane";
import type { TaskList } from "@/api/generated/model/taskList";
import {
  boardParams,
  laneParams,
  type BoardLane,
  type BoardScope,
} from "@/features/tasks/board/board-model";
import type { TaskFilters } from "@/features/tasks/filters/filter-model";

type Waiting = {
  scope: BoardScope;
  lane: BoardLane;
  filters: TaskFilters;
  signal: AbortSignal;
  resolve: (page: TaskList | Promise<TaskList>) => void;
  reject: (reason: unknown) => void;
};

type Asked = { params: GetTaskBoardParams; lanes: Waiting[] };

const asked = new Map<string, Asked>();

const readAlone = ({ scope, lane, filters, signal }: Waiting) =>
  listTasks(laneParams(scope, lane, filters), { signal });

function abortWithAll(lanes: readonly Waiting[]): AbortSignal {
  const controller = new AbortController();
  const check = () => {
    if (lanes.every(({ signal }) => signal.aborted)) controller.abort();
  };
  for (const { signal } of lanes) signal.addEventListener("abort", check, { once: true });
  check();
  return controller.signal;
}

const shows = (lane: BoardLane, page: TaskBoardLane) =>
  lane.columnId ? page.board_column_id === lane.columnId : page.status === lane.status;

const hasUnknownColumn = (error: unknown) => isApiError(error) && error.status === 422;

async function readTogether({ params, lanes }: Asked) {
  const [only] = lanes;
  if (only && lanes.length === 1) {
    only.resolve(readAlone(only));
    return;
  }
  const columns = lanes.flatMap(({ lane }) => lane.columnId ?? []);
  const wanted =
    columns.length > 0
      ? { board_column_id: [...new Set(columns)] }
      : { status: [...new Set(lanes.map(({ lane }) => lane.status))] };
  try {
    const board = await getTaskBoard({ ...params, ...wanted }, { signal: abortWithAll(lanes) });
    for (const waiting of lanes) {
      const page = board.lanes.find((candidate) => shows(waiting.lane, candidate));
      waiting.resolve(
        page
          ? { items: page.items, next_cursor: page.next_cursor, prev_cursor: null }
          : readAlone(waiting),
      );
    }
  } catch (error) {
    for (const waiting of lanes) {
      if (hasUnknownColumn(error)) waiting.resolve(readAlone(waiting));
      else waiting.reject(error);
    }
  }
}

export function firstLanePage(
  scope: BoardScope,
  lane: BoardLane,
  filters: TaskFilters,
  signal: AbortSignal,
): Promise<TaskList> {
  const params = boardParams(scope, filters);
  const key = JSON.stringify([Boolean(lane.columnId), params]);
  return new Promise((resolve, reject) => {
    const waiting = { scope, lane, filters, signal, resolve, reject };
    const open = asked.get(key);
    if (open) {
      open.lanes.push(waiting);
      return;
    }
    const board: Asked = { params, lanes: [waiting] };
    asked.set(key, board);
    setTimeout(() => {
      asked.delete(key);
      void readTogether(board);
    });
  });
}
