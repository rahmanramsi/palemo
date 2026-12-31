import { describe, expect, test } from "bun:test";

import type { MePermissions } from "../src/api/generated/model/mePermissions";
import { useMenuItemName } from "../src/app/shell/nav-menu";
import { menuGroupsOf, type ShellItem, type ShellItemId } from "../src/app/shell/shell-model";
import { renderHtml } from "./components/render";

const items = menuGroupsOf({
  tenantRole: "admin",
  activeDivisionId: "a",
  activeDivisionRole: null,
  platformAdmin: false,
  permissions: { review_tasks: true } as MePermissions,
}).main;
const itemOf = (id: ShellItemId) => items.find((item) => item.id === id)!;

function nameOf(item: ShellItem, badge: number): string {
  let name = "";
  function Probe() {
    name = useMenuItemName(item, badge);
    return null;
  }
  renderHtml(<Probe />);
  return name;
}

describe("menu item accessible name", () => {
  test("starts with the label and ends with the badge", () => {
    expect(nameOf(itemOf("reviews"), 33)).toBe("Review queue, 33 waiting");
    expect(nameOf(itemOf("reviews"), 120)).toBe("Review queue, 99+ waiting");
  });

  test("only the label without a count", () => {
    expect(nameOf(itemOf("reviews"), 0)).toBe("Review queue");
  });
});
