import { useLingui } from "@lingui/react/macro";
import { memo, type PointerEvent } from "react";

import type { Box, CardSize, MapPlan, MapView } from "@/features/objectives/goal-map/layout";

export const MINI_MAP_SIZE: Box = { width: 200, height: 128 };
const { width: WIDTH, height: HEIGHT } = MINI_MAP_SIZE;
const PADDING = 8;

const Shapes = memo(function Shapes({ plan, size }: { plan: MapPlan; size: CardSize }) {
  const path = [...plan.spots.values()]
    .map(({ x, y }) => `M${x - size.width / 2} ${y}h${size.width}v${size.height}h${-size.width}z`)
    .join("");
  return <path d={path} className="fill-muted-foreground/45" />;
});

export function MiniMap({
  plan,
  view,
  box,
  size,
  onMove,
}: {
  plan: MapPlan;
  view: MapView;
  box: Box;
  size: CardSize;
  onMove: (x: number, y: number) => void;
}) {
  const { t } = useLingui();
  const scale = Math.min((WIDTH - PADDING * 2) / plan.width, (HEIGHT - PADDING * 2) / plan.height);
  const left = (WIDTH - plan.width * scale) / 2;
  const top = (HEIGHT - plan.height * scale) / 2;
  const moveTo = (event: PointerEvent<SVGSVGElement>) => {
    const at = event.currentTarget.getBoundingClientRect();
    onMove((event.clientX - at.left - left) / scale, (event.clientY - at.top - top) / scale);
  };
  return (
    <svg
      role="img"
      aria-label={t`Mini map`}
      width={WIDTH}
      height={HEIGHT}
      className="cursor-pointer touch-none rounded-lg border bg-card"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        moveTo(event);
      }}
      onPointerMove={(event) => {
        if (event.buttons > 0) moveTo(event);
      }}
    >
      <g transform={`translate(${left} ${top}) scale(${scale})`}>
        <Shapes plan={plan} size={size} />
      </g>
      <rect
        x={left - (view.x / view.zoom) * scale}
        y={top - (view.y / view.zoom) * scale}
        width={(box.width / view.zoom) * scale}
        height={(box.height / view.zoom) * scale}
        rx={3}
        fill="none"
        strokeWidth={1.5}
        className="stroke-mark"
      />
    </svg>
  );
}
