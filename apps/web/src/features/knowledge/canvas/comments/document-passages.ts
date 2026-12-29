import {
  findPassage,
  groupMadeAt,
  markedPassages,
  markPassage,
  unmarkPassage,
  withoutGroups,
  type Passage,
} from "@/features/knowledge/canvas/comments/passages";
import {
  paintPassages,
  repaint,
  type PassageLook,
} from "@/features/knowledge/canvas/comments/passage-paint";
import type {
  CanvasDocument,
  CanvasEditorInstance,
} from "@/features/knowledge/canvas/editor-library";
import { pageCommands } from "@/features/knowledge/canvas/page/editor-commands";

const SETTLE_DELAY_MS = 250;
const MOST_STATES = 200;
const COMMENT_MAY_STILL_ARRIVE_MS = 10 * 60_000;
const EDITOR_WAIT_MS = 60_000;

export type KnownThreads = {
  askedAt: number;
  resolvedByGroup: ReadonlyMap<string, boolean>;
};

export class ContentMovedOnError extends Error {}
export class PassageChangedError extends Error {}

export class DocumentPassages {
  private editor: CanvasEditorInstance | null = null;
  private attachedAt = 0;
  private known: KnownThreads | null = null;
  private readonly deleted = new Set<string>();
  private readonly unanswered = new Set<string>();
  private readonly remembered = new Map<string, Passage>();
  private groupsAtCaret: readonly string[] = [];
  private located: string | null = null;
  private active: string | null = null;
  private lastEpoch = 0;
  private readonly marksAt = new Map<number, ReadonlyMap<string, Passage>>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private waiting: ((editor: CanvasEditorInstance | null) => void)[] = [];
  private placing = false;

  current(): CanvasEditorInstance | null {
    return this.editor;
  }

  isPlacing(): boolean {
    return this.placing;
  }

  setPlacing(placing: boolean) {
    this.placing = placing;
  }

  attach(editor: CanvasEditorInstance | null): boolean {
    clearTimeout(this.timer);
    this.editor = editor;
    this.attachedAt = Date.now();
    this.groupsAtCaret = [];
    this.located = null;
    this.active = null;
    this.marksAt.clear();
    for (const groupId of [...this.remembered.keys()]) {
      if (!this.unanswered.has(groupId)) this.remembered.delete(groupId);
    }
    let hasMarks = false;
    if (editor) {
      this.lastEpoch = editor.draw.getMainHistoryEpoch();
      paintPassages(editor, (groupId) => this.lookOf(groupId));
      this.settle();
      hasMarks = this.marks().size > 0;
      editor.eventBus.on("contentChange", () => {
        if (this.editor !== editor) return;
        this.followHistory(editor);
        clearTimeout(this.timer);
        this.timer = setTimeout(() => this.settle(), SETTLE_DELAY_MS);
      });
      editor.eventBus.on("rangeStyleChange", ({ groupIds }) => {
        if (this.editor !== editor) return;
        this.followHistory(editor);
        this.groupsAtCaret = groupIds ?? [];
        this.chooseActive();
      });
    }
    for (const answer of this.waiting.splice(0)) answer(editor);
    return hasMarks;
  }

  nextEditor(): Promise<CanvasEditorInstance> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => answer(null), EDITOR_WAIT_MS);
      const answer = (editor: CanvasEditorInstance | null) => {
        clearTimeout(timer);
        if (editor) resolve(editor);
        else reject(new PassageChangedError());
      };
      this.waiting.push(answer);
    });
  }

  setThreads(known: KnownThreads): boolean {
    this.known = known;
    for (const groupId of this.unanswered) {
      if (known.resolvedByGroup.has(groupId)) this.unanswered.delete(groupId);
    }
    const placedAgain = this.settle();
    this.active = null;
    this.chooseActive();
    if (this.editor) repaint(this.editor);
    return placedAgain;
  }

  marks(): ReadonlyMap<string, Passage> {
    return this.editor ? markedPassages(this.editor.draw.getOriginalMainElementList()) : new Map();
  }

  commentUnder(groupIds: readonly string[] = this.groupsAtCaret): string | null {
    const shown = groupIds.filter((groupId) => this.lookOf(groupId) !== null);
    return shown.find((groupId) => groupId === this.active) ?? shown[0] ?? null;
  }

  place(wanted: Passage, groupId: string) {
    const main = this.editor?.draw.getOriginalMainElementList();
    const place = main ? findPassage(main, wanted) : null;
    if (!this.editor || !main || !place) throw new PassageChangedError();
    markPassage(main, place, groupId);
    this.remembered.set(groupId, { ...wanted, ...place });
    this.settle();
  }

  waitForAnswer(groupId: string) {
    this.unanswered.add(groupId);
  }

  unmark(groupId: string): boolean {
    if (!this.editor) return false;
    const removed = unmarkPassage(this.editor.draw.getOriginalMainElementList(), groupId);
    if (removed) repaint(this.editor);
    return removed;
  }

  forget(groupId: string) {
    this.deleted.add(groupId);
    this.remembered.delete(groupId);
    if (this.editor) repaint(this.editor);
  }

  goTo(groupId: string) {
    const editor = this.editor;
    if (!editor) return;
    this.located = groupId;
    this.active = groupId;
    if (editor.draw.getElementList() !== editor.draw.getOriginalMainElementList()) {
      editor.command.executeSetZone("main");
    }
    pageCommands(editor).executeLocationGroup(groupId);
    repaint(editor);
  }

  clean(document: CanvasDocument): CanvasDocument {
    return withoutGroups(document, (groupId) => this.isUnused(groupId));
  }

  private isUnused(groupId: string): boolean {
    if (this.deleted.has(groupId)) return true;
    const { known } = this;
    if (!known || known.askedAt < this.attachedAt || known.resolvedByGroup.has(groupId)) {
      return false;
    }
    return known.askedAt - groupMadeAt(groupId) > COMMENT_MAY_STILL_ARRIVE_MS;
  }

  private lookOf(groupId: string): PassageLook | null {
    const resolved = this.known?.resolvedByGroup.get(groupId);
    if (resolved === undefined || this.deleted.has(groupId)) return null;
    if (groupId === this.active) return "active";
    return resolved ? null : "open";
  }

  private chooseActive() {
    if (this.located !== null && !this.groupsAtCaret.includes(this.located)) this.located = null;
    const open = this.groupsAtCaret.filter(
      (groupId) => this.known?.resolvedByGroup.get(groupId) === false && !this.deleted.has(groupId),
    );
    const next = this.located ?? open.find((groupId) => groupId === this.active) ?? open[0] ?? null;
    if (next === this.active) return;
    this.active = next;
    if (this.editor) repaint(this.editor);
  }

  private followHistory(editor: CanvasEditorInstance) {
    const epoch = editor.draw.getMainHistoryEpoch();
    if (epoch === this.lastEpoch) return;
    const replayed = epoch < this.lastEpoch || this.marksAt.has(epoch);
    this.lastEpoch = epoch;
    if (replayed) this.settle();
  }

  settle(): boolean {
    const { editor } = this;
    if (!editor) return false;
    const main = editor.draw.getOriginalMainElementList();
    const epoch = editor.draw.getMainHistoryEpoch();
    const before = this.marksAt.get(epoch);
    let marks = markedPassages(main);
    let changed = false;
    for (const [groupId, latest] of this.remembered) {
      if (this.deleted.has(groupId) || !this.known?.resolvedByGroup.has(groupId)) continue;
      const now = marks.get(groupId);
      const then = before?.get(groupId);
      if (now && (!then || then.text === now.text || !then.text.includes(now.text))) continue;
      const place = (then && findPassage(main, then)) ?? (now ? null : findPassage(main, latest));
      if (!place) continue;
      if (now) unmarkPassage(main, groupId);
      markPassage(main, place, groupId);
      changed = true;
    }
    if (changed) {
      marks = markedPassages(main);
      repaint(editor);
    }
    for (const [groupId, passage] of marks) {
      if (!this.deleted.has(groupId)) this.remembered.set(groupId, passage);
    }
    this.marksAt.delete(epoch);
    if (marks.size > 0) this.marksAt.set(epoch, marks);
    const [oldest] = this.marksAt.keys();
    if (oldest !== undefined && this.marksAt.size > MOST_STATES) this.marksAt.delete(oldest);
    return changed;
  }
}
