import { afterEach, describe, expect, it, vi } from "vitest";
import { manageOverlayFocus } from "./overlayFocus.ts";

class FakeHTMLElement {
  public readonly tagName: string;
  public readonly id: string;
  public dataset: Record<string, string | undefined> = {};
  public isConnected = true;
  public disabled = false;
  public parent: FakeHTMLElement | null = null;
  public children: FakeHTMLElement[] = [];
  private _hidden = false;
  private readonly observers: Array<() => void> = [];

  constructor(tagName: string, id: string, hidden = false) {
    this.tagName = tagName.toLowerCase();
    this.id = id;
    this._hidden = hidden;
  }

  public get hidden(): boolean {
    return this._hidden;
  }

  public set hidden(value: boolean) {
    if (this._hidden === value) return;
    this._hidden = value;
    this.notifyObservers();
  }

  public appendChild(child: FakeHTMLElement): FakeHTMLElement {
    child.parent = this;
    this.children.push(child);
    return child;
  }

  public contains(other: FakeHTMLElement | null): boolean {
    let cur = other;
    while (cur) {
      if (cur === this) return true;
      cur = cur.parent;
    }
    return false;
  }

  public getClientRects(): Array<{ width: number; height: number }> {
    let cur: FakeHTMLElement | null = this;
    while (cur) {
      if (cur._hidden) return [];
      cur = cur.parent;
    }
    return [{ width: 100, height: 40 }];
  }

  public focus(): void {
    fakeDoc.activeElement = this;
  }

  public querySelectorAll(): FakeHTMLElement[] {
    const out: FakeHTMLElement[] = [];
    const walk = (node: FakeHTMLElement) => {
      for (const c of node.children) {
        if ((c.tagName === "button" || c.tagName === "input") && !c.disabled) {
          out.push(c);
        }
        walk(c);
      }
    };
    walk(this);
    return out;
  }

  public addObserver(cb: () => void): void {
    this.observers.push(cb);
  }

  public notifyObservers(): void {
    for (const cb of this.observers) cb();
  }
}

let keydownListeners: Array<(ev: { key: string; shiftKey?: boolean; preventDefault: () => void }) => void> = [];

const fakeDoc = {
  activeElement: null as FakeHTMLElement | null,
  addEventListener: (
    type: string,
    fn: (ev: { key: string; shiftKey?: boolean; preventDefault: () => void }) => void
  ) => {
    if (type === "keydown") keydownListeners.push(fn);
  }
};

function installDomMocks(): () => void {
  const prevDoc = (globalThis as Record<string, unknown>).document;
  const prevHTMLElement = (globalThis as Record<string, unknown>).HTMLElement;
  const prevMO = (globalThis as Record<string, unknown>).MutationObserver;

  keydownListeners = [];
  fakeDoc.activeElement = null;

  class FakeMutationObserver {
    private readonly cb: () => void;
    constructor(cb: () => void) {
      this.cb = cb;
    }
    observe(target: FakeHTMLElement): void {
      target.addObserver(this.cb);
    }
  }

  (globalThis as Record<string, unknown>).document = fakeDoc;
  (globalThis as Record<string, unknown>).HTMLElement = FakeHTMLElement;
  (globalThis as Record<string, unknown>).MutationObserver = FakeMutationObserver;

  return () => {
    keydownListeners = [];
    if (prevDoc === undefined) delete (globalThis as Record<string, unknown>).document;
    else (globalThis as Record<string, unknown>).document = prevDoc;
    if (prevHTMLElement === undefined) delete (globalThis as Record<string, unknown>).HTMLElement;
    else (globalThis as Record<string, unknown>).HTMLElement = prevHTMLElement;
    if (prevMO === undefined) delete (globalThis as Record<string, unknown>).MutationObserver;
    else (globalThis as Record<string, unknown>).MutationObserver = prevMO;
  };
}

let restoreDom: (() => void) | null = null;

afterEach(() => {
  restoreDom?.();
  restoreDom = null;
});

describe("manageOverlayFocus (stacked modals)", () => {
  it("preserves lower modal returnFocus across nested open A → open B → close B → close A", () => {
    restoreDom = installDomMocks();

    const triggerA = new FakeHTMLElement("button", "trigger-a");
    const modalA = new FakeHTMLElement("div", "modal-a", true);
    const btnInAFirst = new FakeHTMLElement("button", "btn-a-first");
    const btnOpenB = new FakeHTMLElement("button", "btn-open-b");
    modalA.appendChild(btnInAFirst);
    modalA.appendChild(btnOpenB);

    const modalB = new FakeHTMLElement("div", "modal-b", true);
    const btnInB = new FakeHTMLElement("button", "btn-in-b");
    modalB.appendChild(btnInB);

    const closeA = vi.fn(() => { modalA.hidden = true; });
    const closeB = vi.fn(() => { modalB.hidden = true; });

    manageOverlayFocus([
      { element: modalA as unknown as HTMLElement, close: closeA },
      { element: modalB as unknown as HTMLElement, close: closeB }
    ]);

    // Start focused on original trigger
    triggerA.focus();
    expect(fakeDoc.activeElement).toBe(triggerA);

    // Open A: focus moves inside A
    modalA.hidden = false;
    expect(fakeDoc.activeElement).toBe(btnInAFirst);

    // Move focus to the trigger inside A, then open B on top of A
    btnOpenB.focus();
    modalB.hidden = false;
    expect(fakeDoc.activeElement).toBe(btnInB);

    // Close B: focus must return to B's trigger inside A (NOT original triggerA!)
    modalB.hidden = true;
    expect(fakeDoc.activeElement).toBe(btnOpenB);

    // Close A: focus must return to original triggerA!
    modalA.hidden = true;
    expect(fakeDoc.activeElement).toBe(triggerA);
  });

  it("removes a closed lower modal cleanly without stealing focus from an open upper modal", () => {
    restoreDom = installDomMocks();

    const triggerA = new FakeHTMLElement("button", "trigger-a");
    const modalA = new FakeHTMLElement("div", "modal-a", true);
    const btnOpenB = new FakeHTMLElement("button", "btn-open-b");
    modalA.appendChild(btnOpenB);

    const modalB = new FakeHTMLElement("div", "modal-b", true);
    const btnInB = new FakeHTMLElement("button", "btn-in-b");
    modalB.appendChild(btnInB);

    manageOverlayFocus([
      { element: modalA as unknown as HTMLElement, close: () => { modalA.hidden = true; } },
      { element: modalB as unknown as HTMLElement, close: () => { modalB.hidden = true; } }
    ]);

    triggerA.focus();
    modalA.hidden = false;
    expect(fakeDoc.activeElement).toBe(btnOpenB);

    modalB.hidden = false;
    expect(fakeDoc.activeElement).toBe(btnInB);

    // Close lower modal A while upper modal B remains open: focus stays on B
    modalA.hidden = true;
    expect(fakeDoc.activeElement).toBe(btnInB);

    // Closing upper modal B now restores focus back to original triggerA (inherited from A)
    modalB.hidden = true;
    expect(fakeDoc.activeElement).toBe(triggerA);
  });

  it("closes the topmost stacked modal on Escape even when opened out of array order", () => {
    restoreDom = installDomMocks();

    const modalFirstInArray = new FakeHTMLElement("div", "modal-1", true);
    modalFirstInArray.appendChild(new FakeHTMLElement("button", "btn-1"));

    const modalSecondInArray = new FakeHTMLElement("div", "modal-2", true);
    modalSecondInArray.appendChild(new FakeHTMLElement("button", "btn-2"));

    const close1 = vi.fn(() => { modalFirstInArray.hidden = true; });
    const close2 = vi.fn(() => { modalSecondInArray.hidden = true; });

    manageOverlayFocus([
      { element: modalFirstInArray as unknown as HTMLElement, close: close1 },
      { element: modalSecondInArray as unknown as HTMLElement, close: close2 }
    ]);

    // Open modal2 first, then modal1 on top of it
    modalSecondInArray.hidden = false;
    modalFirstInArray.hidden = false;

    const dispatchEscape = () => {
      const preventDefault = vi.fn();
      for (const fn of keydownListeners) fn({ key: "Escape", preventDefault });
    };

    dispatchEscape();
    expect(close1).toHaveBeenCalledTimes(1);
    expect(close2).not.toHaveBeenCalled();

    dispatchEscape();
    expect(close2).toHaveBeenCalledTimes(1);
  });
});
