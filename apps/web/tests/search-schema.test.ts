import { describe, expect, test } from "bun:test";
import { z } from "zod/mini";

import {
  enumWithDefault,
  isoDate,
  isoWeek,
  listSearchSchema,
  optionalBoolean,
  optionalEnum,
  optionalString,
  optionalText,
  searchObject,
  uuid,
  yearParam,
} from "../src/shared/lib/search";

const schema = listSearchSchema({
  due: enumWithDefault(["today", "overdue", "week"], "today"),
  q: optionalText(10),
  redirect: optionalString(5),
  view: optionalEnum(["board"]),
  kind: optionalEnum({ a: "alpha", b: "beta" }),
  id: uuid,
  date: isoDate,
  week: isoWeek,
  year: yearParam,
  linked: optionalBoolean,
});

const zodSchema = z.object({
  cursor: z.catch(z.optional(z.string().check(z.maxLength(512))), undefined),
  limit: z.catch(z._default(z.int().check(z.gte(1), z.lte(100)), 25), 25),
  due: z.catch(z._default(z.enum(["today", "overdue", "week"]), "today"), "today"),
  q: z.catch(z.optional(z.string().check(z.trim(), z.maxLength(10))), undefined),
  redirect: z.catch(z.optional(z.string().check(z.maxLength(5))), undefined),
  view: z.catch(z.optional(z.enum(["board"])), undefined),
  kind: z.catch(z.optional(z.enum({ a: "alpha", b: "beta" })), undefined),
  id: z.catch(z.optional(z.uuid()), undefined),
  date: z.catch(z.optional(z.iso.date()), undefined),
  week: z.catch(
    z.optional(z.string().check(z.regex(/^\d{4}-W(?:0[1-9]|[1-4]\d|5[0-3])$/))),
    undefined,
  ),
  year: z.catch(z.optional(z.int().check(z.minimum(2000), z.maximum(2100))), undefined),
  linked: z.catch(z.optional(z.boolean()), undefined),
});

const validate = (value: unknown) => schema["~standard"].validate(value).value;

describe("search schema", () => {
  test("applies defaults and omits absent optional keys", () => {
    expect(validate({})).toEqual({ limit: 25, due: "today" });
  });

  test("replaces invalid values with the fallback", () => {
    expect(
      validate({ limit: 500, due: "later", view: "grid", year: 1999, linked: "true", id: "x" }),
    ).toEqual({
      limit: 25,
      due: "today",
      view: undefined,
      year: undefined,
      linked: undefined,
      id: undefined,
    });
  });

  test("does not coerce numbers from strings", () => {
    expect(validate({ limit: "10", year: "2026" })).toEqual({
      limit: 25,
      due: "today",
      year: undefined,
    });
  });

  test("strips unknown keys", () => {
    expect(validate({ unknown: "x", view: "board" })).toEqual({
      limit: 25,
      due: "today",
      view: "board",
    });
  });

  test("trims text and enforces max length after trimming", () => {
    expect(validate({ q: "  hello  " }).q).toBe("hello");
    expect(validate({ q: "  0123456789  " }).q).toBe("0123456789");
    expect(validate({ q: "01234567890" }).q).toBeUndefined();
    expect(validate({ redirect: " abcd" }).redirect).toBe(" abcd");
    expect(validate({ redirect: "abcdef" }).redirect).toBeUndefined();
  });

  test("validates uuid, iso date, iso week and object enums", () => {
    const id = "6f1c1c2e-8a1b-4c3d-9e4f-0a1b2c3d4e5f";
    expect(validate({ id }).id).toBe(id);
    expect(validate({ id: "6f1c1c2e-8a1b-0c3d-9e4f-0a1b2c3d4e5f" }).id).toBeUndefined();
    expect(validate({ date: "2024-02-29" }).date).toBe("2024-02-29");
    expect(validate({ date: "2023-02-29" }).date).toBeUndefined();
    expect(validate({ week: "2026-W51" }).week).toBe("2026-W51");
    expect(validate({ week: "2026-W54" }).week).toBeUndefined();
    expect(validate({ kind: "beta" }).kind).toBe("beta");
    expect(validate({ kind: "b" }).kind).toBeUndefined();
  });

  test("matches the zod/mini schema it replaces", () => {
    const inputs: unknown[] = [
      {},
      { limit: 10, cursor: "c".repeat(512) },
      { limit: 0, cursor: "c".repeat(513) },
      { limit: 2.5, due: "week", q: " a b ", redirect: "abcde" },
      { q: 3, view: null, kind: "alpha", id: "00000000-0000-0000-0000-000000000000" },
      { date: "2026-12-15", week: "2026-W01", year: 2100, linked: false },
      { date: "2026-13-01", week: "26-W01", year: 2101, linked: 0, extra: true },
      { id: "FFFFFFFF-FFFF-FFFF-FFFF-FFFFFFFFFFFF", due: undefined, view: undefined },
    ];
    for (const input of inputs) {
      expect(validate(input)).toEqual(zodSchema.parse(input) as never);
    }
  });

  test("searchObject without pagination keeps only declared keys", () => {
    const plain = searchObject({ template: optionalEnum(["blank", "sop"]) });
    expect(plain["~standard"].validate({ template: "sop", limit: 5 }).value).toEqual({
      template: "sop",
    });
  });
});
