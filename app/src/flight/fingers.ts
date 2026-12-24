// Which finger holds which control. Browsers on phones sometimes keep the end of a touch to
// themselves (a gesture of the system, a second finger, a busy moment); a stick that waits for it
// would stay pushed for good. So there are several ways to notice that a finger is gone, and a
// new finger always wins over the one before. Plain logic, testable without a browser.

export interface Pointer {
  pointerId: number;
  pointerType: string;
  isPrimary: boolean;
}

/** What a control is to this file: something that knows which touches began on it. */
export interface Holdable {
  contains(other: unknown): boolean;
}

interface Held {
  touch: boolean;
  on: Holdable;
  gone: () => void;
}

interface TouchLike {
  touches: ArrayLike<{ target: unknown }>;
}

export class Fingers {
  private readonly held = new Map<number, Held>();

  /** A finger comes down on `on`; `gone` is called exactly once when it is over. */
  take(p: Pointer, on: Holdable, gone: () => void): void {
    const touch = p.pointerType === "touch";
    // The first finger on the glass: whatever was held before is gone.
    if (touch && p.isPrimary) this.dropWhere((h) => h.touch);
    this.dropWhere((h) => h.on === on);
    this.held.set(p.pointerId, { touch, on, gone });
  }

  holds(id: number, on: Holdable): boolean {
    return this.held.get(id)?.on === on;
  }

  drop(id: number): void {
    const h = this.held.get(id);
    this.held.delete(id);
    h?.gone();
  }

  dropWhere(which: (h: Held) => boolean = () => true): void {
    for (const [id, h] of [...this.held]) if (which(h)) this.drop(id);
  }

  /** The browser's own list of fingers on the glass, sent with every change of it. */
  compare(e: TouchLike): void {
    const left = Array.from(e.touches);
    this.dropWhere((h) => h.touch && !left.some((t) => h.on.contains(t.target)));
  }

  /** Listens to everything that can end a touch, before the page itself does. */
  watch(page: EventTarget, hidden: () => boolean): void {
    const first = { capture: true, passive: true } as const;
    for (const over of ["pointerup", "pointercancel"]) {
      page.addEventListener(over, (e) => this.drop((e as unknown as Pointer).pointerId), first);
    }
    for (const change of ["touchstart", "touchend", "touchcancel"]) {
      page.addEventListener(change, (e) => this.compare(e as unknown as TouchLike), first);
    }
    for (const away of ["blur", "pagehide"]) {
      page.addEventListener(away, (e) => {
        // Every element loses its focus now and then; only the page as a whole counts.
        if (e.target === page || away === "pagehide") this.dropWhere();
      }, first);
    }
    page.addEventListener("visibilitychange", () => {
      if (hidden()) this.dropWhere();
    }, first);
  }
}

export const fingers = new Fingers();
if (typeof window !== "undefined" && typeof document !== "undefined") {
  fingers.watch(window, () => document.visibilityState === "hidden");
}

/** So long is a long press, ms. */
export const LONG_PRESS = 450;

/** Calls `then` once a finger has rested that long; answers how to call it off. */
export function onceHeld(then: () => void): () => void {
  // When a picture has taken longer than that, the end of the touch may be waiting behind it.
  let timer = setTimeout(() => {
    timer = setTimeout(then, 40);
  }, LONG_PRESS);
  return () => clearTimeout(timer);
}
