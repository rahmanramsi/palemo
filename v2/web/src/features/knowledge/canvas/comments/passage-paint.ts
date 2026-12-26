import type { CanvasEditorInstance } from "@/features/knowledge/canvas/editor-library";

const OPEN_COLOR = "#FFEBB5";
const ACTIVE_COLOR = "#FFD04F";
const ACTIVE_LINE_COLOR = "#92580A";
const ACTIVE_LINE_PX = 2;
const SAME_PX = 0.5;
const WITHOUT_FILL = new Set(["table", "image"]);

export type PassageLook = "open" | "active";

type Band = { x: number; y: number; width: number; height: number; look: PassageLook };

export function paintPassages(
  { draw, command }: CanvasEditorInstance,
  lookOf: (groupId: string) => PassageLook | null,
) {
  const group = draw.getGroup();
  const bands = new Map<string, Band[]>();
  group.recordFillInfo = ({ groupIds, type }, x, y, width, height) => {
    if (!groupIds || width === 0 || WITHOUT_FILL.has(type ?? "")) return;
    for (const groupId of groupIds) {
      const look = lookOf(groupId);
      if (look === null) continue;
      const known = bands.get(groupId);
      const last = known?.at(-1);
      if (last && last.y === y && Math.abs(last.x + last.width - x) < SAME_PX) last.width += width;
      else if (known) known.push({ x, y, width, height, look });
      else bands.set(groupId, [{ x, y, width, height, look }]);
    }
  };
  group.render = (context) => {
    if (bands.size === 0) return;
    const line = ACTIVE_LINE_PX * command.getOptions().scale;
    const all = [...bands.values()].flat();
    context.save();
    context.globalCompositeOperation = "multiply";
    for (const { x, y, width, height, look } of all) {
      context.fillStyle = look === "active" ? ACTIVE_COLOR : OPEN_COLOR;
      context.fillRect(x, y, width, height);
      if (look !== "active") continue;
      context.fillStyle = ACTIVE_LINE_COLOR;
      context.fillRect(x, y + height - line, width, line);
    }
    context.restore();
    bands.clear();
  };
  group.clearFillInfo = () => bands.clear();
}

export function repaint({ draw }: CanvasEditorInstance) {
  draw.render({
    isCompute: false,
    isSetCursor: false,
    isFocusCursor: false,
    isSubmitHistory: false,
  });
}
