import { describe, expect, test } from "bun:test";

import { toast } from "@/components/ui/toast-manager";

type Event = { action: string; options: Record<string, unknown> };

const record = () => {
  const events: Event[] = [];
  const stop = (toast as unknown as { " subscribe": (l: (e: Event) => void) => () => void })[
    " subscribe"
  ]((e) => events.push(e));
  return { events, stop };
};

describe("toast second action", () => {
  test("runs and closes the toast", () => {
    const { events, stop } = record();
    let ran = 0;
    const id = toast.add({
      title: "Moved",
      actionProps: { children: "Undo" },
      data: { secondaryAction: { children: "Add note", onClick: () => ran++ } },
    });
    const added = events.find((e) => e.action === "add");
    const data = added?.options.data as {
      secondaryAction: { children: string; onClick: () => void };
    };
    expect(data.secondaryAction.children).toBe("Add note");
    data.secondaryAction.onClick();
    expect(ran).toBe(1);
    expect(events.at(-1)).toEqual({ action: "close", options: { id } });
    stop();
  });

  test("toasts without it carry no data", () => {
    const { events, stop } = record();
    toast.add({ title: "Saved" });
    expect(events.at(-1)?.options.data).toBeUndefined();
    stop();
  });
});
