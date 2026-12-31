import { describe, expect, test } from "bun:test";

import type { UserSummary } from "@/api/generated/model/userSummary";
import {
  listedPeople,
  matchesTyped,
  samePeople,
  togglePerson,
} from "@/shared/pickers/people-list-model";

const person = (id: string): UserSummary => ({ id, name: id });
const people = (ids: string) => [...ids].map(person);
const ids = (list: readonly UserSummary[]) => list.map((p) => p.id).join("");

describe("listedPeople", () => {
  test("current people come first and only once", () => {
    const listed = listedPeople({
      pinned: people("c"),
      found: people("abcd"),
      hidden: [],
      searching: false,
    });
    expect(ids(listed)).toBe("cabd");
  });

  test("a search shows only what was found", () => {
    const listed = listedPeople({
      pinned: people("c"),
      found: people("ab"),
      hidden: ["b"],
      searching: true,
    });
    expect(ids(listed)).toBe("a");
  });

  test("hidden people never show, also when pinned", () => {
    const listed = listedPeople({
      pinned: people("cd"),
      found: people("abc"),
      hidden: ["c", "a"],
      searching: false,
    });
    expect(ids(listed)).toBe("db");
  });
});

describe("matchesTyped", () => {
  test("every typed word is in the name", () => {
    expect(matchesTyped("Dev Manager", "dev man")).toBe(true);
    expect(matchesTyped("Dev Manager", "")).toBe(true);
    expect(matchesTyped("Dev Staff", "dev man")).toBe(false);
  });
});

describe("togglePerson", () => {
  test("adds at the end and removes in place", () => {
    expect(ids(togglePerson(people("ab"), person("c"), 5))).toBe("abc");
    expect(ids(togglePerson(people("abc"), person("b"), 5))).toBe("ac");
  });

  test("the limit blocks adding but not removing", () => {
    expect(ids(togglePerson(people("ab"), person("c"), 2))).toBe("ab");
    expect(ids(togglePerson(people("ab"), person("a"), 2))).toBe("b");
  });
});

describe("samePeople", () => {
  test("compares who is in the list, not the order", () => {
    expect(samePeople(people("ab"), people("ab"))).toBe(true);
    expect(samePeople(people("ab"), people("ba"))).toBe(true);
    expect(samePeople(people("ab"), people("ac"))).toBe(false);
    expect(samePeople(people("a"), people("ab"))).toBe(false);
  });
});
