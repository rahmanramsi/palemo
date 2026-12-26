import { useLingui } from "@lingui/react/macro";
import { ChevronDownIcon, MoreHorizontalIcon, type LucideIcon } from "lucide-react";
import {
  createContext,
  use,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useEditorTools } from "@/features/knowledge/canvas/editor-state";
import { shortcutAttribute, shortcutLabel } from "@/features/knowledge/canvas/shortcuts";
import { unitsThatDoNotFit, type FitUnit } from "@/features/knowledge/canvas/toolbar-fit";
import { cn } from "@/shared/lib/utils";

export type ToolUnit = { id: string; priority: number; content: ReactNode };

export const partOfEditor = { "editor-component": "component" };

const TOOL = "[data-tool]";
const GAP_PX = 2;
const SEPARATOR_PX = 13;

type Stop = { current: string | null; take: (id: string) => void };
const StopContext = createContext<Stop>({ current: null, take: () => undefined });

function useStop(id: string) {
  const { current, take } = use(StopContext);
  return { "data-tool": id, tabIndex: current === id ? 0 : -1, onFocus: () => take(id) };
}

function reachable(bar: HTMLElement | null): HTMLElement[] {
  return [...(bar?.querySelectorAll<HTMLElement>(TOOL) ?? [])].filter(
    (tool) => !tool.closest("[inert]"),
  );
}

function moveBetweenTools(event: KeyboardEvent<HTMLElement>) {
  const bar = event.currentTarget;
  const tools = reachable(bar);
  const at = tools.findIndex((tool) => tool === event.target);
  if (at < 0) return;
  const next = {
    ArrowRight: tools[at + 1] ?? tools[0],
    ArrowLeft: tools[at - 1] ?? tools.at(-1),
    Home: tools[0],
    End: tools.at(-1),
  }[event.key];
  if (!next) return;
  event.preventDefault();
  next.focus();
}

export function ToolPanel({
  startAt,
  ...props
}: ComponentProps<typeof PopoverContent> & { startAt?: () => HTMLElement | true }) {
  const { textInput } = useEditorTools();
  const panel = useRef<HTMLDivElement>(null);
  return (
    <PopoverContent
      ref={panel}
      {...partOfEditor}
      initialFocus={(opened) =>
        opened === "keyboard" || opened === "" ? (startAt?.() ?? true) : panel.current
      }
      finalFocus={textInput}
      align="start"
      {...props}
    />
  );
}

function ToolTip({
  label,
  shortcut,
  children,
}: {
  label: string;
  shortcut?: string | undefined;
  children: ReactElement;
}) {
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipContent side="bottom">
        {label}
        {shortcut ? <span className="opacity-70">{shortcutLabel(shortcut)}</span> : null}
      </TooltipContent>
    </Tooltip>
  );
}

export function ToolButton({
  id,
  label,
  icon: Icon,
  text = false,
  menu = false,
  shortcut,
  pressed,
  unavailable = false,
  mark,
  trigger = (button) => button,
  className,
  ...props
}: {
  id: string;
  label: string;
  icon: LucideIcon;
  text?: boolean;
  menu?: boolean;
  shortcut?: string;
  pressed?: boolean;
  unavailable?: boolean;
  mark?: string | null;
  trigger?: (button: ReactElement) => ReactElement;
} & Omit<ComponentProps<typeof Button>, "id">) {
  const stop = useStop(id);
  const button = (
    <Button
      type="button"
      variant="ghost"
      size={text || menu ? "default" : "icon"}
      disabled={unavailable}
      focusableWhenDisabled
      aria-label={text ? undefined : label}
      aria-pressed={pressed}
      aria-keyshortcuts={shortcut ? shortcutAttribute(shortcut) : undefined}
      {...stop}
      {...props}
      className={cn(
        "shrink-0 aria-disabled:pointer-events-none aria-disabled:opacity-50 aria-pressed:bg-accent aria-pressed:text-accent-foreground dark:aria-pressed:hover:bg-accent",
        (text || menu) && "gap-1.5 px-2 font-normal pointer-coarse:px-2.5",
        menu && !text && "gap-0.5 pr-1",
        className,
      )}
    >
      {mark === undefined ? (
        <Icon aria-hidden="true" />
      ) : (
        <span className="grid justify-items-center gap-0.5">
          <Icon aria-hidden="true" className="size-3.5" />
          <span
            aria-hidden="true"
            className="h-1 w-4 rounded-full ring-1 ring-foreground/40 ring-inset"
            style={{ backgroundColor: mark ?? "transparent" }}
          />
        </span>
      )}
      {text ? label : null}
      {menu ? (
        <ChevronDownIcon aria-hidden="true" className="size-3 text-muted-foreground" />
      ) : null}
    </Button>
  );
  if (text) return trigger(button);
  return (
    <ToolTip label={label} shortcut={shortcut}>
      {trigger(button)}
    </ToolTip>
  );
}

export function ToolSelect({
  id,
  label,
  className,
  children,
}: {
  id: string;
  label: string;
  className?: string;
  children?: ReactNode;
}) {
  const stop = useStop(id);
  return (
    <ToolTip label={label}>
      <SelectTrigger
        aria-label={label}
        {...stop}
        className={cn(
          "shrink-0 border-transparent px-2 hover:bg-muted data-popup-open:bg-muted dark:bg-transparent dark:hover:bg-muted/50",
          className,
        )}
      >
        <SelectValue>{children}</SelectValue>
      </SelectTrigger>
    </ToolTip>
  );
}

function groupsOf(units: ToolUnit[][]): (ToolUnit & { group: number })[] {
  return units.flatMap((group, index) => group.map((unit) => ({ ...unit, group: index })));
}

export function WrappedTools({
  label,
  units,
  className,
}: {
  label: string;
  units: readonly ToolUnit[];
  className?: string;
}) {
  const bar = useRef<HTMLDivElement>(null);
  const [stop, setStop] = useState<string | null>(null);
  useEffect(() => {
    const target = focusableInside(bar.current, stop)?.dataset["tool"];
    if (target && target !== stop) setStop(target);
  }, [bar, stop, units]);
  return (
    <StopContext value={{ current: stop, take: setStop }}>
      <div
        ref={bar}
        role="toolbar"
        aria-label={label}
        className={cn("flex flex-wrap items-center gap-0.5", className)}
        onKeyDown={moveBetweenTools}
        onMouseDown={keepTextFocused}
      >
        {units.map((unit) => (
          <div key={unit.id} className="flex items-center gap-0.5">
            {unit.content}
          </div>
        ))}
      </div>
    </StopContext>
  );
}

function MoreTools({ units, hidden }: { units: ToolUnit[]; hidden: boolean }) {
  const { t } = useLingui();
  const bar = useRef<HTMLDivElement>(null);
  return (
    <div
      data-more
      inert={hidden}
      className={cn("ml-auto shrink-0 pl-1", hidden && "invisible absolute right-0")}
    >
      <Popover>
        <ToolButton
          id="more"
          label={t`More tools`}
          icon={MoreHorizontalIcon}
          trigger={(button) => <PopoverTrigger render={button} />}
        />
        <ToolPanel
          startAt={() => reachable(bar.current)[0] ?? true}
          align="end"
          className="w-auto max-w-[min(26rem,calc(100vw-1rem))] p-1.5"
        >
          <div ref={bar}>
            <WrappedTools label={t`More tools`} units={units} />
          </div>
        </ToolPanel>
      </Popover>
    </div>
  );
}

function keepTextFocused(event: React.MouseEvent<HTMLElement>) {
  const { target, currentTarget } = event;
  if (target instanceof HTMLInputElement || !currentTarget.contains(target as Node)) return;
  event.preventDefault();
}

function focusableInside(bar: HTMLElement | null, last: string | null): HTMLElement | undefined {
  const tools = reachable(bar);
  return tools.find((tool) => tool.dataset["tool"] === last) ?? tools[0];
}

export function focusToolbar(within: HTMLElement | null): boolean {
  const bar = within?.querySelector<HTMLElement>('[data-slot="canvas-toolbar"]') ?? null;
  const tool = reachable(bar).find((candidate) => candidate.tabIndex === 0) ?? reachable(bar)[0];
  tool?.focus();
  return tool !== undefined;
}

export function pressTool(within: HTMLElement | null, id: string): void {
  const bar = within?.querySelector<HTMLElement>('[data-slot="canvas-toolbar"]') ?? null;
  reachable(bar)
    .find((tool) => tool.dataset["tool"] === id)
    ?.click();
}

export function Toolbar({ label, units: grouped }: { label: string; units: ToolUnit[][] }) {
  const { focusText } = useEditorTools();
  const bar = useRef<HTMLDivElement>(null);
  const [hidden, setHidden] = useState<readonly string[]>([]);
  const [stop, setStop] = useState<string | null>(null);
  const units = groupsOf(grouped);
  const fits = units.map(({ id, group, priority }) => ({ id, group, priority }));
  const signature = JSON.stringify(fits);

  useLayoutEffect(() => {
    const element = bar.current;
    if (!element) return;
    const measure = () => {
      const widths = new Map(
        [...element.querySelectorAll<HTMLElement>("[data-unit]")].map((unit) => [
          unit.dataset["unit"],
          unit.offsetWidth,
        ]),
      );
      const style = getComputedStyle(element);
      const measured = (JSON.parse(signature) as Omit<FitUnit, "width">[]).map((unit) => ({
        ...unit,
        width: widths.get(unit.id) ?? 0,
      }));
      const next = unitsThatDoNotFit(measured, {
        available:
          element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
        gap: GAP_PX,
        separator: SEPARATOR_PX,
        more: element.querySelector<HTMLElement>("[data-more]")?.offsetWidth ?? 0,
      });
      setHidden((now) => (now.join() === next.join() ? now : next));
    };
    measure();
    let first = true;
    const observer = new ResizeObserver(() => {
      if (first) first = false;
      else flushSync(measure);
    });
    observer.observe(element);
    for (const unit of element.querySelectorAll("[data-unit]")) observer.observe(unit);
    return () => observer.disconnect();
  }, [signature]);

  useEffect(() => {
    const target = focusableInside(bar.current, stop)?.dataset["tool"];
    if (target && target !== stop) setStop(target);
  }, [hidden, stop, signature]);

  const shown = units.filter((unit) => !hidden.includes(unit.id));
  const startsGroup = new Set(
    shown.filter((unit, index) => index > 0 && shown[index - 1]?.group !== unit.group),
  );
  return (
    <StopContext value={{ current: stop, take: setStop }}>
      <div
        ref={bar}
        {...partOfEditor}
        role="toolbar"
        aria-label={label}
        data-slot="canvas-toolbar"
        className="relative flex h-12 shrink-0 items-center gap-0.5 overflow-hidden border-b bg-background px-3"
        onKeyDown={(event) => {
          if (!event.currentTarget.contains(event.target as Node)) return;
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            focusText();
          } else moveBetweenTools(event);
        }}
        onMouseDown={keepTextFocused}
        onClick={(event) => {
          if (!event.currentTarget.contains(event.target as Node)) return;
          const tool = (event.target as Element).closest<HTMLElement>(TOOL)?.dataset["tool"];
          if (tool) setStop(tool);
        }}
      >
        {units.map((unit) => {
          const isHidden = hidden.includes(unit.id);
          return (
            <div
              key={unit.id}
              data-unit={unit.id}
              inert={isHidden}
              className={cn(
                "flex shrink-0 items-center gap-0.5",
                isHidden && "invisible absolute left-0",
                startsGroup.has(unit) &&
                  "relative ml-[11px] before:absolute before:-left-1.5 before:h-6 before:w-px before:bg-border",
              )}
            >
              {unit.content}
            </div>
          );
        })}
        <MoreTools
          units={units.filter((unit) => hidden.includes(unit.id))}
          hidden={hidden.length === 0}
        />
      </div>
    </StopContext>
  );
}
