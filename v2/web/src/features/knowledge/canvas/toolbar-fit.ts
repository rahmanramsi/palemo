export type FitUnit = { id: string; group: number; priority: number; width: number };

export type FitSpace = { available: number; gap: number; separator: number; more: number };

function widthOf(units: FitUnit[], { gap, separator }: FitSpace): number {
  let width = 0;
  units.forEach((unit, index) => {
    const previous = units[index - 1];
    if (previous) width += previous.group === unit.group ? gap : separator;
    width += unit.width;
  });
  return width;
}

export function unitsThatDoNotFit(units: FitUnit[], space: FitSpace): string[] {
  if (widthOf(units, space) <= space.available) return [];
  const leavingFirst = [...units].sort((a, b) => b.priority - a.priority);
  let shown = units;
  for (const leaving of leavingFirst) {
    shown = shown.filter((unit) => unit !== leaving);
    if (widthOf(shown, space) + space.gap + space.more <= space.available) break;
  }
  const visible = new Set(shown);
  return units.filter((unit) => !visible.has(unit)).map((unit) => unit.id);
}
