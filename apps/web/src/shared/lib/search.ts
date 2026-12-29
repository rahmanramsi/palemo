import { stripSearchParams } from "@tanstack/react-router";

export const pageSizes = [10, 25, 50] as const;
export const minPageSize = 1;
export const maxPageSize = 100;

export function isPageSize(value: unknown): value is PageSize {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= minPageSize &&
    value <= maxPageSize
  );
}

export interface SearchField<TInput, TOutput> {
  readonly parse: (value: unknown) => TOutput;
  readonly types?: { readonly input: TInput; readonly output: TOutput };
}

type AnyField = SearchField<unknown, unknown>;
type SearchShape = Record<string, AnyField>;

type OptionalKeys<T> = { [K in keyof T]-?: undefined extends T[K] ? K : never }[keyof T];
type WithOptionalKeys<T> = {
  [K in Exclude<keyof T, OptionalKeys<T>>]: T[K];
} & { [K in OptionalKeys<T>]?: T[K] };
type Flatten<T> = { [K in keyof T]: T[K] } & {};

type FieldInput<F> = F extends SearchField<infer I, unknown> ? I : never;
type FieldOutput<F> = F extends SearchField<unknown, infer O> ? O : never;

export type SearchInput<S extends SearchShape> = Flatten<
  WithOptionalKeys<{ [K in keyof S]: FieldInput<S[K]> }>
>;
export type SearchOutput<S extends SearchShape> = Flatten<
  WithOptionalKeys<{ [K in keyof S]: FieldOutput<S[K]> }>
>;

export interface SearchSchema<S extends SearchShape> {
  readonly shape: S;
  readonly parse: (value: unknown) => SearchOutput<S>;
  readonly "~standard": {
    readonly version: 1;
    readonly vendor: "palemo";
    readonly validate: (value: unknown) => { readonly value: SearchOutput<S> };
    readonly types?: { readonly input: SearchInput<S>; readonly output: SearchOutput<S> };
  };
}

export type InferSearch<T> = T extends SearchSchema<infer S> ? SearchOutput<S> : never;

const field = <TInput, TOutput>(
  parse: (value: unknown) => TOutput,
): SearchField<TInput, TOutput> => ({
  parse,
});

export function searchObject<const S extends SearchShape>(shape: S): SearchSchema<S> {
  const parse = (value: unknown) => {
    const input =
      typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
    const output: Record<string, unknown> = {};
    for (const [key, schema] of Object.entries(shape)) {
      const parsed = schema.parse(input[key]);
      if (parsed !== undefined || key in input) output[key] = parsed;
    }
    return output as SearchOutput<S>;
  };
  return {
    shape,
    parse,
    "~standard": { version: 1, vendor: "palemo", validate: (value) => ({ value: parse(value) }) },
  };
}

type Check<T> = (value: unknown) => value is T;

function optionalOf<T>(check: Check<T>) {
  return field<T | undefined, T | undefined>((value) => (check(value) ? value : undefined));
}

function withDefault<T>(check: Check<T>, fallback: T) {
  return field<T | undefined, T>((value) => {
    if (value === undefined) return fallback;
    return check(value) ? value : fallback;
  });
}

const isString = (value: unknown): value is string => typeof value === "string";

const stringMax =
  (max: number): Check<string> =>
  (value): value is string =>
    isString(value) && value.length <= max;

const stringMatching =
  (pattern: RegExp): Check<string> =>
  (value): value is string =>
    isString(value) && pattern.test(value);

const intBetween =
  (min: number, max: number): Check<number> =>
  (value): value is number =>
    typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;

const oneOf =
  <const T extends string>(values: readonly T[]): Check<T> =>
  (value): value is T =>
    isString(value) && (values as readonly string[]).includes(value);

const enumValues = <const T extends string>(values: readonly T[] | Readonly<Record<string, T>>) =>
  Array.isArray(values) ? (values as readonly T[]) : Object.values(values);

const uuidPattern =
  /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/;
const isoDatePattern =
  /^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))$/;
const isoWeekPattern = /^\d{4}-W(?:0[1-9]|[1-4]\d|5[0-3])$/;

export const cursorPagination = {
  cursor: optionalOf(stringMax(512)),
  limit: withDefault(intBetween(minPageSize, maxPageSize), 25),
};

export function optionalEnum<const T extends string>(
  values: readonly T[] | Readonly<Record<string, T>>,
) {
  return optionalOf(oneOf(enumValues(values)));
}

export function enumWithDefault<const T extends string>(values: readonly T[], fallback: T) {
  return withDefault(oneOf(values), fallback);
}

export const optionalBoolean = optionalOf((value): value is boolean => typeof value === "boolean");

export function optionalString(max: number) {
  return optionalOf(stringMax(max));
}

export function optionalText(max: number) {
  return field<string | undefined, string | undefined>((value) => {
    if (!isString(value)) return undefined;
    const trimmed = value.trim();
    return trimmed.length <= max ? trimmed : undefined;
  });
}

export const searchQuery = optionalText(200);

export const isoDate = optionalOf(stringMatching(isoDatePattern));
export const uuid = optionalOf(stringMatching(uuidPattern));
export const yearParam = optionalOf(intBetween(2000, 2100));
export const isoWeek = optionalOf(stringMatching(isoWeekPattern));

export const defaultPageSize = 25;
export type PageSize = number;

export function listSearchSchema<const T extends SearchShape>(filters: T) {
  return searchObject({ ...cursorPagination, ...filters });
}

export function listSearchMiddlewares<TSearch extends { limit?: PageSize }>() {
  return [stripSearchParams<TSearch>({ limit: defaultPageSize } as Partial<TSearch>)];
}
