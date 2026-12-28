import { describe, expect, test } from "bun:test";

import type { I18n, MessageDescriptor } from "@lingui/core";

import { ApiError } from "@/api/errors";
import { byCode } from "@/api/problem-codes";
import { loadProblemMessages, reloadProblemTitle } from "@/api/problem-messages";
import { toast } from "@/components/ui/toast-manager";
import { showErrorToast } from "@/shared/async/action-error-toast";

const i18n = { _: (d: MessageDescriptor) => d.message ?? "" } as unknown as I18n;

const problem = (status: number, code: string) => new ApiError({ status, code, title: code });

const toastFor = (error: unknown) => {
  const events: { action: string; options: Record<string, unknown> }[] = [];
  const stop = (
    toast as unknown as {
      " subscribe": (l: (e: (typeof events)[number]) => void) => () => void;
    }
  )[" subscribe"]((e) => events.push(e));
  showErrorToast(i18n, error);
  stop();
  return events.find((e) => e.action === "add")?.options;
};

describe("error toast", () => {
  test("every message that says Reload has a title for its button", async () => {
    await loadProblemMessages();
    const codes = Object.entries(byCode)
      .filter(([, message]) => message.message?.endsWith("· Reload"))
      .map(([code]) => code);
    expect(codes).toContain("board_neighbor_invalid");
    for (const code of codes) {
      const title = reloadProblemTitle(problem(400, code));
      expect(`${title?.message} · Reload`).toBe(byCode[code]!.message!);
    }
    for (const status of [400, 409, 415, 428]) {
      expect(reloadProblemTitle(problem(status, "unknown_code"))).toBeDefined();
    }
  });

  test("offers Reload only when reloading helps", async () => {
    await loadProblemMessages();
    const reloadable = toastFor(problem(409, "board_neighbor_invalid"));
    expect(reloadable?.title).toBe("The board has changed");
    expect(reloadable?.actionProps).toMatchObject({ children: "Reload" });
    const plain = toastFor(problem(403, "forbidden"));
    expect(plain?.title).toBe("No permission");
    expect(plain?.actionProps).toBeUndefined();
  });
});
