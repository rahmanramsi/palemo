import type { Editor } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";
import type { Step } from "@tiptap/pm/transform";

import { keepWaitingPictures, remoteChange } from "@/features/knowledge/document/editor/remote";

const COMPOSITION_ENDS_MS = 40;

export class RemoteChanges {
  private later: readonly Step[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly editor: Editor) {
    editor.on("transaction", this.follow);
    editor.view.dom.addEventListener("compositionend", this.finishSoon);
  }

  private readonly follow = ({ transaction }: { transaction: Transaction }) => {
    if (this.later.length === 0 || !transaction.docChanged) return;
    this.later = this.later
      .map((step) => step.map(transaction.mapping))
      .filter((step) => step !== null);
  };

  private readonly finishSoon = () => {
    if (this.later.length === 0) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      if (this.editor.isDestroyed) return;
      if (this.editor.view.composing) return this.finishSoon();
      const tr = this.withLater();
      this.later = [];
      if (tr.docChanged) this.editor.view.dispatch(tr);
    }, COMPOSITION_ENDS_MS);
  };

  private withLater(): Transaction {
    const tr = this.editor.state.tr.setMeta("addToHistory", false).setMeta("preventUpdate", true);
    this.later.forEach((step) => tr.maybeStep(step));
    return tr;
  }

  apply(target: Node) {
    const { state, view } = this.editor;
    this.later = [];
    const { now, later } = remoteChange(state, target, view.composing);
    if (now) view.dispatch(keepWaitingPictures(state, now));
    this.later = later;
    if (!view.composing) this.finishSoon();
  }

  doc(): Node {
    return this.later.length === 0 ? this.editor.state.doc : this.withLater().doc;
  }

  stop() {
    clearTimeout(this.timer);
  }
}
