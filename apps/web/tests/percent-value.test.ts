import { expect, test } from "bun:test";

import { percentValueText } from "../src/features/objectives/percent-value";
import { formatNumber } from "../src/shared/lib/format";

const format = {
  number: (value: number, options?: Intl.NumberFormatOptions) => formatNumber("id", value, options),
};

test("a percent value keeps the decimals that were entered", () => {
  const shown = [95.5, 12.5, 92.4, 0.0005, 0, 98, -1.25, 33.33333, 1000].map((value) =>
    percentValueText(format, value),
  );
  expect(shown).toEqual([
    "95,5%",
    "12,5%",
    "92,4%",
    "0,0005%",
    "0%",
    "98%",
    "-1,25%",
    "33,33%",
    "1.000%",
  ]);
});
