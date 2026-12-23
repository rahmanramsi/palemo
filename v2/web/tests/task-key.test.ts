import { describe, expect, test } from "bun:test";

import { isTaskId, taskKeyOf } from "@/features/tasks/queries";
import {
  normalizePrefixInput,
  prefixFormSchema,
} from "@/features/org/components/division-prefix-dialog";

describe("task route key", () => {
  test("accepts PREFIX-n in any case and normalizes to upper case", () => {
    expect(taskKeyOf("keu-12")).toBe("KEU-12");
    expect(taskKeyOf(" PEM2-1 ")).toBe("PEM2-1");
    expect(taskKeyOf("ABCDEFGHIJ-9007199254740991")).toBe("ABCDEFGHIJ-9007199254740991");
  });

  test("rejects other text", () => {
    for (const value of ["KEU-0", "KEU-01", "KEU", "-1", "ABCDEFGHIJK-1", "KEU_1", "KEU-1-2", ""]) {
      expect(taskKeyOf(value)).toBeNull();
    }
  });

  test("a UUID is not a key", () => {
    const id = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b";
    expect(isTaskId(id)).toBe(true);
    expect(taskKeyOf(id)).toBeNull();
  });
});

describe("division prefix input", () => {
  test("keeps A-Z and 0-9 in upper case, at most 10", () => {
    expect(normalizePrefixInput("fin-2 x")).toBe("FIN2X");
    expect(normalizePrefixInput("abcdefghijkl")).toBe("ABCDEFGHIJ");
    expect(normalizePrefixInput("é")).toBe("");
  });

  test("schema requires 1-10 characters A-Z or 0-9", () => {
    expect(prefixFormSchema.safeParse({ task_prefix: "FIN" }).success).toBe(true);
    expect(prefixFormSchema.safeParse({ task_prefix: "" }).success).toBe(false);
    expect(prefixFormSchema.safeParse({ task_prefix: "fin" }).success).toBe(false);
    expect(prefixFormSchema.safeParse({ task_prefix: "ABCDEFGHIJK" }).success).toBe(false);
  });
});
